# Testing Strategies

## Overview

Testing patterns for Node.js applications across different frameworks and ORMs. Follow TDD principles: write tests before implementation.

---

## 1. Test Pyramid for Node.js

```
    /\
   / e2e \        Few — full system, critical paths
  /--------\
 /  integra  \    Some — service + DB, API contracts
/-------------\
/  unit tests   \ Many — pure logic, isolated
-----------------
```

---

## 2. Unit Testing Patterns

### Pure Service Test (NestJS)
```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { getModelToken } from '@nestjs/mongoose';

describe('UsersService', () => {
  let service: UsersService;
  let userModel: any;

  const mockUserModel = {
    create: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getModelToken('User'), useValue: mockUserModel },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    userModel = module.get(getModelToken('User'));
  });

  describe('create', () => {
    it('should create a user and return the safe object', async () => {
      const dto = { email: 'test@test.com', name: 'Test' };
      mockUserModel.create.mockResolvedValue({ id: '1', ...dto, toSafeObject: () => ({ id: '1', ...dto }) });

      const result = await service.create(dto);

      expect(result).toEqual({ id: '1', email: 'test@test.com', name: 'Test' });
      expect(mockUserModel.create).toHaveBeenCalledWith(dto);
    });

    it('should throw on duplicate email', async () => {
      mockUserModel.create.mockRejectedValue({ code: 11000 });
      await expect(service.create({ email: 'dup@test.com', name: 'Dup' })).rejects.toThrow();
    });
  });
});
```

### Express Service Test
```typescript
describe('UserService', () => {
  let userService: UserService;
  let mockDb: jest.Mocked<Database>;

  beforeEach(() => {
    mockDb = { users: { findUnique: jest.fn(), create: jest.fn() } } as any;
    userService = new UserService(mockDb);
  });

  it('should return user by id', async () => {
    mockDb.users.findUnique.mockResolvedValue({ id: '1', email: 'test@test.com' });
    const user = await userService.findById('1');
    expect(user).toEqual({ id: '1', email: 'test@test.com' });
  });
});
```

---

## 3. Integration Testing Patterns

### API Contract Test (NestJS + supertest)
```typescript
import * as request from 'supertest';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';

describe('Users API (integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  describe('POST /api/v1/users', () => {
    it('should return 201 with user data', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .send({ email: 'new@test.com', name: 'New' })
        .expect(201);

      expect(res.body).toHaveProperty('data');
      expect(res.body.data).toMatchObject({ email: 'new@test.com', name: 'New' });
      expect(res.body.meta).toHaveProperty('requestId');
    });

    it('should return 409 for duplicate email', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/users')
        .send({ email: 'dup@test.com', name: 'First' })
        .expect(201);

      await request(app.getHttpServer())
        .post('/api/v1/users')
        .send({ email: 'dup@test.com', name: 'Second' })
        .expect(409);
    });

    it('should return 400 for invalid email', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .send({ email: 'not-an-email', name: 'Test' })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].field).toBe('email');
    });
  });

  describe('GET /api/v1/users', () => {
    it('should return paginated users', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/users?page=1&limit=10')
        .expect(200);

      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.meta.pagination).toMatchObject({
        page: 1, limit: 10, total: expect.any(Number),
      });
    });
  });
});
```

### Express Integration Test
```typescript
import * as request from 'supertest';
import { createApp } from '../src/app';

describe('Users API', () => {
  let app: Express.Application;

  beforeAll(async () => {
    app = await createApp();
  });

  it('GET /api/v1/users returns paginated response', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .query({ page: 1, limit: 20 })
      .expect(200);

    expect(res.body.data).toBeInstanceOf(Array);
    expect(res.body.meta.pagination).toBeDefined();
  });
});
```

---

## 4. Repository / DAO Testing (with real DB)

### Using testcontainers (recommended for CI)
```typescript
import { GenericContainer, StartedTestContainer } from 'testcontainers';

describe('UserRepository (integration)', () => {
  let container: StartedTestContainer;
  let repository: UserRepository;
  let dataSource: DataSource;

  beforeAll(async () => {
    container = await new GenericContainer('postgres:16')
      .withEnvironment({ POSTGRES_PASSWORD: 'test', POSTGRES_DB: 'test' })
      .withExposedPorts(5432)
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      host: container.getHost(),
      port: container.getMappedPort(5432),
      username: 'postgres',
      password: 'test',
      database: 'test',
      entities: [User],
      synchronize: true,
    });
    await dataSource.initialize();
    repository = new UserRepository(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
    await container.stop();
  });

  it('should persist and retrieve user', async () => {
    const user = await repository.create({ email: 'test@test.com', name: 'Test' });
    const found = await repository.findById(user.id);
    expect(found.email).toBe('test@test.com');
  });
});
```

### Using in-memory SQLite (for Prisma)
```typescript
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasources: { db: { url: 'file:./test.db' } },
});

describe('Prisma User Repository', () => {
  beforeAll(async () => {
    await prisma.$executeRawUnsafe('PRAGMA journal_mode=WAL;');
  });

  afterEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should create and find user', async () => {
    const user = await prisma.user.create({
      data: { email: 'test@test.com', name: 'Test' },
    });
    const found = await prisma.user.findUnique({ where: { id: user.id } });
    expect(found.email).toBe('test@test.com');
  });
});
```

---

## 5. E2E Testing

### NestJS + supertest
```typescript
describe('Full API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('should complete full user lifecycle', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .send({ email: 'lifecycle@test.com', name: 'Cycle' })
      .expect(201);

    const userId = createRes.body.data.id;

    await request(app.getHttpServer())
      .get(`/api/v1/users/${userId}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${userId}`)
      .send({ name: 'Updated' })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/users/${userId}`)
      .expect(204);
  });
});
```

---

## 6. Test Configuration by Framework

### Jest
```javascript
// jest.config.ts
export default {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  collectCoverageFrom: ['src/**/*.(t|j)s'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  moduleNameMapper: { '^src/(.*)$': '<rootDir>/src/$1' },
};
```

### Vitest
```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,js}'],
    coverage: { provider: 'v8', reporter: ['text', 'lcov'] },
  },
});
```

---

## 7. Test Data Factories

```typescript
// Using factories for clean test data
export function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: uuid(),
    email: `user-${random()}@test.com`,
    name: 'Test User',
    role: 'user',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

// Using test fixtures
export const userFixtures = {
  admin: buildUser({ role: 'admin', email: 'admin@test.com' }),
  regular: buildUser({ role: 'user', email: 'user@test.com' }),
  inactive: buildUser({ role: 'user', email: 'inactive@test.com', deletedAt: new Date() }),
};
```

---

## 8. Mocking Patterns

```typescript
// Manual mock
const mockUserService = {
  create: jest.fn().mockResolvedValue(buildUser()),
  findById: jest.fn().mockImplementation((id: string) =>
    id === 'exists' ? Promise.resolve(buildUser({ id })) : Promise.reject(new NotFoundError('User'))
  ),
};

// Auto-mock (NestJS)
const module = await Test.createTestingModule({
  providers: [
    UsersController,
    { provide: UsersService, useValue: mockUserService },
  ],
}).compile();
```

---

## 9. Coverage Targets

| Layer | Target |
|-------|--------|
| Services / Use Cases | 100% |
| Controllers / Routes | 100% |
| Guards / Middleware | 100% |
| Custom Pipes / Validators | 100% |
| Exception Filters | 90% |
| Repositories / DAOs | 80% (integration) |
| E2E critical paths | 100% coverage of happy path |

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
