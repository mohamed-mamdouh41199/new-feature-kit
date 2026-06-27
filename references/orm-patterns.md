# ORM Patterns

## Overview

Covers schema definition, relationships, queries, and migrations for Mongoose, Prisma, TypeORM, and Sequelize.

---

## 1. Mongoose (MongoDB)

### Schema Definition
```typescript
import { Schema, model, Document, Types } from 'mongoose';

interface IUser extends Document {
  email: string;
  name: string;
  role: 'admin' | 'user';
  profile?: { avatar?: string; bio?: string };
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
    profile: {
      avatar: { type: String },
      bio: { type: String, maxlength: 500 },
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Indexes
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ email: 1 }, { unique: true });

// Virtuals
userSchema.virtual('posts', {
  ref: 'Post',
  localField: '_id',
  foreignField: 'author',
});

// Pre hooks
userSchema.pre('save', async function (next) {
  if (this.isModified('email')) {
    this.email = this.email.toLowerCase();
  }
  next();
});

// Methods
userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

// Statics
userSchema.statics.findByEmail = function (email: string) {
  return this.findOne({ email: email.toLowerCase() });
};

export const User = model<IUser>('User', userSchema);
```

### Relationships
```typescript
// One-to-Many (embedded in child)
const postSchema = new Schema({
  title: String,
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  comments: [{ type: Schema.Types.ObjectId, ref: 'Comment' }],
});

// Many-to-Many
const courseSchema = new Schema({
  students: [{ type: Schema.Types.ObjectId, ref: 'User' }],
});

// Populate
await Post.find().populate('author', 'name email').populate('comments');
```

### Migration Pattern (no built-in — use migrate-mongo)
```typescript
// migrate-mongo
export const up = async (db) => {
  await db.collection('users').updateMany(
    {},
    { $set: { role: 'user', isActive: true } }
  );
};

export const down = async (db) => {
  await db.collection('users').updateMany(
    {},
    { $unset: { role: '', isActive: '' } }
  );
};
```

---

## 2. Prisma (PostgreSQL, MySQL, SQLite, MongoDB)

### Schema Definition
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String
  role      Role     @default(USER)
  profile   Profile?
  posts     Post[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([role, createdAt])
}

model Post {
  id        String    @id @default(uuid())
  title     String
  content   String?
  author    User      @relation(fields: [authorId], references: [id])
  authorId  String
  comments  Comment[]
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt

  @@index([authorId])
}

model Profile {
  id     String @id @default(uuid())
  bio    String?
  avatar String?
  user   User   @relation(fields: [userId], references: [id])
  userId String @unique
}

enum Role {
  ADMIN
  USER
}
```

### Queries
```typescript
// Create
const user = await prisma.user.create({
  data: { email: 'test@test.com', name: 'Test' },
});

// Read with relations
const user = await prisma.user.findUnique({
  where: { email: 'test@test.com' },
  include: { posts: { include: { comments: true } }, profile: true },
});

// Pagination
const users = await prisma.user.findMany({
  skip: (page - 1) * limit,
  take: limit,
  orderBy: { createdAt: 'desc' },
  where: { role: 'USER' },
});

// Transactions
const [user, post] = await prisma.$transaction([
  prisma.user.create({ data: { email, name } }),
  prisma.post.create({ data: { title, authorId: newUserId } }),
]);
```

### Migrations
```bash
npx prisma migrate dev --name add_user_role
npx prisma migrate deploy      # production
npx prisma db push             # prototyping only
```

---

## 3. TypeORM (TypeScript, Decorators)

### Entity Definition
```typescript
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, ManyToOne, OneToMany, OneToOne, JoinColumn,
  Index, Unique,
} from 'typeorm';

export enum UserRole {
  ADMIN = 'admin',
  USER = 'user',
}

@Entity('users')
@Unique(['email'])
@Index(['role', 'createdAt'])
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 255, unique: true })
  email: string;

  @Column({ length: 100 })
  name: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @OneToMany(() => Post, (post) => post.author)
  posts: Post[];

  @OneToOne(() => Profile, (profile) => profile.user, { cascade: true })
  profile: Profile;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Entity('posts')
export class Post {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ type: 'text', nullable: true })
  content: string;

  @ManyToOne(() => User, (user) => user.posts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @Column()
  authorId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
```

### Queries
```typescript
// Repository pattern
const userRepo = dataSource.getRepository(User);

// Create
const user = userRepo.create({ email, name });
await userRepo.save(user);

// Find with relations
const user = await userRepo.findOne({
  where: { email },
  relations: { posts: { comments: true }, profile: true },
});

// QueryBuilder for complex queries
const users = await userRepo
  .createQueryBuilder('user')
  .leftJoinAndSelect('user.posts', 'post')
  .where('user.role = :role', { role: UserRole.USER })
  .orderBy('user.createdAt', 'DESC')
  .skip((page - 1) * limit)
  .take(limit)
  .getMany();

// Transactions
await dataSource.transaction(async (manager) => {
  await manager.save(User, { email, name });
  await manager.save(Post, { title, authorId: newId });
});
```

### Migrations
```bash
npx typeorm migration:generate src/migrations/AddUserRole -d src/data-source.ts
npx typeorm migration:run -d src/data-source.ts
```

---

## 4. Sequelize (JavaScript/TypeScript)

### Model Definition
```typescript
import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../database';

interface UserAttributes {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  createdAt: Date;
  updatedAt: Date;
}

interface UserCreationAttributes extends Optional<UserAttributes, 'id' | 'role'> {}

class User extends Model<UserAttributes, UserCreationAttributes> {
  declare id: string;
  declare email: string;
  declare name: string;
  declare role: 'admin' | 'user';
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;

  declare posts?: Post[];
  declare profile?: Profile;

  toSafeObject() {
    const { password, ...safe } = this.toJSON();
    return safe;
  }
}

User.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    email: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    role: { type: DataTypes.ENUM('admin', 'user'), defaultValue: 'user' },
  },
  {
    sequelize,
    tableName: 'users',
    timestamps: true,
    indexes: [{ fields: ['role', 'created_at'] }],
  }
);
```

### Relationships
```typescript
User.hasMany(Post, { foreignKey: 'authorId', as: 'posts' });
Post.belongsTo(User, { foreignKey: 'authorId', as: 'author' });

User.hasOne(Profile, { foreignKey: 'userId', as: 'profile' });
Profile.belongsTo(User, { foreignKey: 'userId' });
```

### Queries
```typescript
// Create
const user = await User.create({ email, name });

// Find with relations
const user = await User.findOne({
  where: { email },
  include: [
    { model: Post, as: 'posts', include: [{ model: Comment, as: 'comments' }] },
    { model: Profile, as: 'profile' },
  ],
});

// Pagination
const users = await User.findAndCountAll({
  where: { role: 'user' },
  order: [['createdAt', 'DESC']],
  offset: (page - 1) * limit,
  limit,
});

// Transactions
await sequelize.transaction(async (t) => {
  await User.create({ email, name }, { transaction: t });
  await Post.create({ title, authorId: newId }, { transaction: t });
});
```

### Migrations (umzug)
```typescript
// migrations/20260101-add-user-role.ts
export const up = async (queryInterface, Sequelize) => {
  await queryInterface.addColumn('users', 'role', {
    type: Sequelize.ENUM('admin', 'user'),
    defaultValue: 'user',
  });
  await queryInterface.addIndex('users', ['role', 'created_at']);
};

export const down = async (queryInterface) => {
  await queryInterface.removeColumn('users', 'role');
};
```

---

## ORM Detection Guide

| Clue | ORM |
|------|-----|
| `new Schema(...)` / `mongoose` | Mongoose |
| `model User { ... }` / `prisma-client-js` | Prisma |
| `@Entity()` / `@Column()` | TypeORM |
| `Model.init(...)` / `sequelize` | Sequelize |
| `TypeOrmModule.forRoot()` | NestJS + TypeORM |
| `PrismaModule` / `prisma.service` | NestJS + Prisma |
| `@InjectModel()` | NestJS + Mongoose |

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
