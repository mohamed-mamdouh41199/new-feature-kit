# Node.js Architecture Patterns

## Overview

This reference covers common architectural patterns across Node.js frameworks. Use this when investigating an unfamiliar codebase to quickly map its architecture.

---

## 1. Layered Architecture (Traditional)

The most common pattern. Layers have strict dependency direction: Controller → Service → Repository.

```
src/
├── controllers/       # HTTP handling, request/response
├── services/          # Business logic
├── repositories/      # Data access (DB queries)
├── models/            # Data models / schemas
├── middleware/        # Express middleware / NestJS guards
├── utils/             # Helpers, constants
└── config/            # Configuration
```

**Framework implementations:**
- **Express**: Manual layering, routes in controllers
- **NestJS**: Built-in modular layering with `@Module()`
- **Fastify**: Plugin-based, typically manual layering

---

## 2. Modular Monolith

Features/modules are self-contained with their own controllers, services, models, and tests.

```
src/
├── modules/
│   ├── users/
│   │   ├── users.controller.ts
│   │   ├── users.service.ts
│   │   ├── users.module.ts        # NestJS only
│   │   ├── user.model.ts
│   │   ├── dto/
│   │   └── tests/
│   ├── orders/
│   │   └── ...
│   └── products/
│       └── ...
├── shared/                        # Cross-cutting
│   ├── guards/
│   ├── filters/
│   ├── interceptors/
│   └── pipes/
└── config/
```

**Framework implementations:**
- **NestJS**: First-class support with `@Module()` decorator
- **Express**: Manual, organized by folder convention
- **Fastify**: Plugins as modules with `fastify-plugin`

---

## 3. Clean Architecture / Hexagonal

Business logic is framework-agnostic. Adapters handle I/O.

```
src/
├── domain/                  # Enterprise business rules
│   ├── entities/
│   ├── value-objects/
│   └── events/
├── application/             # Use cases / application services
│   ├── use-cases/
│   ├── ports/               # Interfaces (inbound/outbound)
│   └── dto/
├── infrastructure/          # Framework & external adapters
│   ├── database/
│   ├── http/
│   ├── messaging/
│   └── config/
└── presentation/            # Controllers, middleware
    └── controllers/
```

**Framework implementations:**
- **NestJS**: Common in large enterprise apps
- **Express/Fastify**: Increasingly adopted for testability

---

## 4. NestJS-Specific Patterns

### Module Structure
```typescript
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
```

### Provider Scopes
- **DEFAULT** (singleton) — One instance for the entire app
- **REQUEST** — New instance per incoming request
- **TRANSIENT** — New instance per injection

### Middleware → Guard → Interceptor → Pipe → Handler → Interceptor → Filter
```typescript
// Guard
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean { ... }
}

// Interceptor
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> { ... }
}

// Pipe
@Injectable()
export class ValidationPipe implements PipeTransform {
  transform(value: any, metadata: ArgumentMetadata) { ... }
}

// Exception Filter
@Injectable()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) { ... }
}
```

---

## 5. Express-Specific Patterns

### Route → Middleware → Controller
```typescript
const router = Router();

router.get(
  '/users/:id',
  authenticate,       // middleware
  validate(getUserSchema),  // validation middleware
  async (req, res, next) => {
    try {
      const user = await userService.findById(req.params.id);
      res.json({ data: user, meta: { requestId: req.id } });
    } catch (err) {
      next(err);  // forward to error middleware
    }
  }
);

// Error middleware
app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({
    error: { code: err.code, message: err.message },
    meta: { requestId: req.id },
  });
});
```

### Common Middleware Stack
- `helmet` — Security headers
- `cors` — CORS configuration
- `compression` — Response compression
- `morgan` — HTTP logging
- `express-rate-limit` — Rate limiting

---

## 6. Fastify-Specific Patterns

### Plugin Encapsulation
```typescript
import fp from 'fastify-plugin';

export default fp(async function userPlugin(fastify, opts) {
  fastify.decorate('userService', new UserService());

  fastify.get('/users/:id', {
    preHandler: [fastify.authenticate],
    schema: { params: getUserParamsSchema },
  }, async (request, reply) => {
    const user = await fastify.userService.findById(request.params.id);
    return { data: user };
  });
});
```

### Fastify Hooks (ordered)
- `onRequest` → `preParsing` → `preValidation` → `preHandler` → Handler → `onSend` → `onResponse`

### Schema Validation (built-in)
```typescript
const createUserSchema = {
  body: {
    type: 'object',
    required: ['email', 'name'],
    properties: {
      email: { type: 'string', format: 'email' },
      name: { type: 'string', minLength: 2 },
    },
  },
  response: {
    201: {
      type: 'object',
      properties: {
        data: { $ref: 'user#' },
        meta: { $ref: 'meta#' },
      },
    },
  },
};
```

---

## 7. hapi-Specific Patterns

### Server & Route Configuration
```typescript
import Hapi from '@hapi/hapi';

const server = Hapi.server({ port: 3000 });

server.route({
  method: 'GET',
  path: '/users/{id}',
  options: {
    auth: 'jwt',
    validate: {
      params: Joi.object({ id: Joi.string().uuid() }),
    },
    handler: async (request, h) => {
      const user = await userService.findById(request.params.id);
      return h.response({ data: user }).code(200);
    },
  },
});
```

### hapi Plugin System
```typescript
const plugin = {
  name: 'users',
  version: '1.0.0',
  register: async (server, options) => {
    server.route([...]);
    server.expose('service', userService);
  },
};
await server.register(plugin);
```

---

## Detection Guide

When investigating a codebase, look for these clues:

| Clue | Pattern |
|------|---------|
| `@Module()` decorators | NestJS modular |
| `router.get/post/...` files | Express |
| `fastify.get/post/...` | Fastify |
| `server.route({...})` | hapi |
| `@Injectable()` decorators | NestJS |
| `class-validator` + `class-transformer` | NestJS / TS express |
| `Joi.object(...)` | hapi / express with celebrate |
| `z.object(...)` | Zod (framework agnostic) |
| `TypeOrmModule.forFeature()` | NestJS + TypeORM |
| `@Entity()` decorators | TypeORM |
| `schema = new Schema(...)` | Mongoose |
| `model User { ... }` | Prisma |

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
