# Database Schema & Migration Strategies

## Overview

Patterns for schema evolution across Mongoose, Prisma, TypeORM, and Sequelize. Covers migration generation, zero-downtime strategies, seeding, and rollback.

---

## 1. Migration Tools by ORM

| ORM | Tool | Command |
|-----|------|---------|
| Mongoose | migrate-mongo | `migrate-mongo up` |
| Prisma | Prisma Migrate | `prisma migrate dev` / `prisma migrate deploy` |
| TypeORM | TypeORM Migrations | `typeorm migration:run` |
| Sequelize | Umzug | Custom scripts |

---

## 2. Migration Types

### Additive (safe, backwards-compatible)
- Adding new columns with defaults or nullable
- Adding new indexes
- Adding new tables
- Adding new enums

### Modifying (requires care)
- Changing column types
- Adding NOT NULL to existing columns
- Renaming columns
- Changing relationships

### Destructive (requires migration plan)
- Dropping columns
- Dropping tables
- Changing enum values

---

## 3. Mongoose (migrate-mongo)

### Setup
```bash
npm install migrate-mongo
npx migrate-mongo init
```

### config/migrate-mongo-config.js
```javascript
module.exports = {
  mongodb: { url: process.env.MONGODB_URL, databaseName: 'myapp' },
  migrationsDir: 'migrations',
  changelogCollectionName: 'migrations',
};
```

### Migration
```javascript
// migrations/20260627001-add-user-role.js
export const up = async (db) => {
  await db.collection('users').updateMany(
    {},
    { $set: { role: 'user', isActive: true, lastLoginAt: null } }
  );
  await db.collection('users').createIndex(
    { role: 1, createdAt: -1 },
    { name: 'idx_role_created' }
  );
};

export const down = async (db) => {
  await db.collection('users').updateMany(
    {},
    { $unset: { role: '', isActive: '', lastLoginAt: '' } }
  );
  await db.collection('users').dropIndex('idx_role_created');
};
```

---

## 4. Prisma Migrate

### Create Migration
```bash
npx prisma migrate dev --name add_user_role
```

### Migration File (auto-generated with customization)
```prisma
-- migration.sql
-- Add role column to users
ALTER TABLE "users" ADD COLUMN "role" "Role" NOT NULL DEFAULT 'USER';
CREATE INDEX "users_role_created_at_idx" ON "users" ("role", "created_at");
```

### Schema Changes
```prisma
model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String
  role      Role     @default(USER)           // NEW
  isActive  Boolean  @default(true)           // NEW
  lastLoginAt DateTime?                        // NEW
  posts     Post[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

enum Role { ADMIN USER }                       // NEW
```

### Zero-Downtime Pattern for Prisma
```prisma
// Step 1: Add column as nullable (deploy)
model User {
  phone String?  // nullable, existing rows OK
}

// Step 2: Backfill data (run script)
await prisma.user.updateMany({
  where: { phone: null },
  data: { phone: '' },
});

// Step 3: Make required (deploy)
model User {
  phone String  @default("")  // now required
}
```

---

## 5. TypeORM Migrations

### Generate Migration
```bash
npx typeorm migration:generate src/migrations/AddUserRole -d src/data-source.ts
```

### Generated Migration
```typescript
import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

export class AddUserRole implements MigrationInterface {
  name = 'AddUserRole1234567890';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('users', new TableColumn({
      name: 'role',
      type: 'enum',
      enum: ['admin', 'user'],
      default: `'user'`,
    }));

    await queryRunner.addColumn('users', new TableColumn({
      name: 'isActive',
      type: 'boolean',
      default: true,
    }));

    await queryRunner.createIndex('users', new TableIndex({
      name: 'IDX_USERS_ROLE_CREATED',
      columnNames: ['role', 'createdAt'],
    }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex('users', 'IDX_USERS_ROLE_CREATED');
    await queryRunner.dropColumn('users', 'isActive');
    await queryRunner.dropColumn('users', 'role');
  }
}
```

### Entity After Migration
```typescript
@Entity('users')
export class User {
  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Column({ default: true })
  isActive: boolean;
}
```

---

## 6. Sequelize (Umzug)

### Migration
```typescript
// migrations/20260627001-add-user-role.ts
import { QueryInterface, DataTypes } from 'sequelize';

export const up = async (queryInterface: QueryInterface) => {
  await queryInterface.addColumn('users', 'role', {
    type: DataTypes.ENUM('admin', 'user'),
    defaultValue: 'user',
  });

  await queryInterface.addColumn('users', 'isActive', {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  });

  await queryInterface.addIndex('users', ['role', 'created_at'], {
    name: 'users_role_created_at_idx',
  });
};

export const down = async (queryInterface: QueryInterface) => {
  await queryInterface.removeIndex('users', 'users_role_created_at_idx');
  await queryInterface.removeColumn('users', 'isActive');
  await queryInterface.removeColumn('users', 'role');
};
```

### Umzug Configuration
```typescript
import { Umzug, SequelizeStorage } from 'umzug';
import { sequelize } from '../database';

export const migrator = new Umzug({
  migrations: { glob: 'migrations/*.ts' },
  context: sequelize.getQueryInterface(),
  storage: new SequelizeStorage({ sequelize }),
  logger: console,
});
```

---

## 7. Seeding Patterns

### Prisma Seed
```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {},
    create: {
      email: 'admin@example.com',
      name: 'Admin',
      role: 'ADMIN',
    },
  });
  console.log('Seeded:', admin);
}

main().catch(console.error).finally(() => prisma.$disconnect());
```

### TypeORM Seed
```typescript
import { dataSource } from '../data-source';
import { User } from '../entity/User';

async function seed() {
  await dataSource.initialize();
  const repo = dataSource.getRepository(User);

  const existing = await repo.findOneBy({ email: 'admin@test.com' });
  if (!existing) {
    await repo.save(repo.create({ email: 'admin@test.com', name: 'Admin', role: 'admin' }));
  }

  await dataSource.destroy();
}

seed();
```

### Mongoose Seed
```typescript
import { User } from '../models/user';

async function seed() {
  const existing = await User.findOne({ email: 'admin@test.com' });
  if (!existing) {
    await User.create({ email: 'admin@test.com', name: 'Admin', role: 'admin' });
  }
  console.log('Seeded admin user');
}
```

---

## 8. Migration Strategy for New Features

### Recommended Approach

| Phase | Actions | Deployable? |
|-------|---------|-------------|
| 1. Prepare | Add new columns as nullable with defaults, new tables, new indexes | Yes — backwards compatible |
| 2. Backfill | Script to populate new columns for existing rows | Yes — no schema change |
| 3. Enforce | Add NOT NULL, remove defaults, drop old columns | Yes — after backfill verified |
| 4. Cleanup | Drop deprecated tables, remove unused indexes | Yes — after confirmed no rollback |

### Rollback Plan Template

```
## Rollback Plan

1. **Code rollback**: Revert to previous deployment
2. **Schema rollback**: Run `migration:revert` or equivalent
   - Sequence: [migration-name-3] → [migration-name-2] → [migration-name-1]
3. **Data rollback**: Run `scripts/rollback-{feature-name}.ts`
   - Restores data modified by backfill
4. **Verify**: Run smoke tests against rolled-back state
```

---

## 9. Feature Flag Integration

```typescript
// Use feature flags to gate new schema-dependent code
if (await featureFlags.isEnabled('new-feature')) {
  // New code path
} else {
  // Old code path
}
```

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
