# Error Handling Factory

## Overview

Consistent error handling patterns across Node.js frameworks. Every feature MUST use the project's error factory — never throw raw `Error` objects.

---

## 1. Custom Error Classes

### Base Application Error
```typescript
export abstract class AppError extends Error {
  abstract readonly statusCode: number;
  abstract readonly code: string;
  public readonly meta?: Record<string, any>;

  constructor(message: string, meta?: Record<string, any>) {
    super(message);
    this.name = this.constructor.name;
    this.meta = meta;
    Error.captureStackTrace(this, this.constructor);
  }

  abstract toJSON(): { code: string; message: string; details?: any[] };
}
```

### Framework-Specific Extensions

```typescript
// Generic / Framework-agnostic
export class NotFoundError extends AppError {
  statusCode = 404;
  code = 'NOT_FOUND';

  constructor(resource: string, id?: string) {
    super(id ? `${resource} with id '${id}' not found` : `${resource} not found`);
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}

export class ConflictError extends AppError {
  statusCode = 409;
  code = 'CONFLICT';

  constructor(message: string, public details?: any[]) {
    super(message);
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.details && { details: this.details }) };
  }
}

export class ValidationError extends AppError {
  statusCode = 400;
  code = 'VALIDATION_ERROR';

  constructor(public details: { field: string; message: string; code: string; value?: any }[]) {
    super('Validation failed');
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details };
  }
}

export class UnauthorizedError extends AppError {
  statusCode = 401;
  code = 'UNAUTHORIZED';

  constructor(message = 'Authentication required') {
    super(message);
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}

export class ForbiddenError extends AppError {
  statusCode = 403;
  code = 'FORBIDDEN';

  constructor(message = 'Insufficient permissions') {
    super(message);
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}
```

---

## 2. NestJS Exception Filters

### Global Exception Filter
```typescript
import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();

    let httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorResponse: any = { code: 'INTERNAL_ERROR', message: 'Internal server error' };

    if (exception instanceof AppError) {
      httpStatus = exception.statusCode;
      errorResponse = exception.toJSON();
    } else if (exception instanceof HttpException) {
      httpStatus = exception.getStatus();
      const exResponse = exception.getResponse();
      if (typeof exResponse === 'object' && exResponse !== null) {
        const resp = exResponse as any;
        errorResponse = {
          code: resp.error?.toUpperCase()?.replace(/\s+/g, '_') || 'HTTP_ERROR',
          message: typeof resp.message === 'string' ? resp.message : Array.isArray(resp.message) ? resp.message.join('; ') : exception.message,
          details: Array.isArray(resp.message) ? resp.message.map((m: string) => ({ message: m })) : undefined,
        };
      }
    } else if (exception instanceof Error) {
      console.error('Unhandled error:', exception);
    }

    const responseBody = {
      error: errorResponse,
      meta: {
        requestId: ctx.getRequest()?.requestId,
        timestamp: new Date().toISOString(),
      },
    };

    httpAdapter.reply(ctx.getResponse(), responseBody, httpStatus);
  }
}
```

### Validation Pipe (NestJS)
```typescript
import { ValidationPipe as NestValidationPipe, BadRequestException } from '@nestjs/common';

export class AppValidationPipe extends NestValidationPipe {
  constructor() {
    super({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const details = errors.map((err) => ({
          field: err.property,
          message: Object.values(err.constraints || {}).join('; '),
          code: 'VALIDATION_ERROR',
          value: err.value,
        }));
        return new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details,
        });
      },
    });
  }
}
```

---

## 3. Express Error Middleware

```typescript
import { Request, Response, NextFunction } from 'express';

// Async error wrapper
export const asyncHandler = (fn: Function) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

// Global error handler (must be last middleware)
export function globalErrorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  let statusCode = 500;
  let errorResponse: any = { code: 'INTERNAL_ERROR', message: 'Internal server error' };

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    errorResponse = err.toJSON();
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    errorResponse = {
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: Object.values(err.errors || {}).map((e: any) => ({
        field: e.path,
        message: e.message,
        code: 'INVALID_INPUT',
      })),
    };
  } else if (err.code === 11000) {
    // MongoDB duplicate key
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0];
    errorResponse = {
      code: 'DUPLICATE_ENTRY',
      message: field ? `Duplicate value for '${field}'` : 'Duplicate entry',
    };
  }

  console.error(`[${req.id || 'unknown'}] ${err.name || 'Error'}: ${err.message}`);

  res.status(statusCode).json({
    error: errorResponse,
    meta: { requestId: req.id, timestamp: new Date().toISOString() },
  });
}
```

---

## 4. Fastify Error Handler

```typescript
import fastify, { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

app.setErrorHandler((error: FastifyError | AppError, request: FastifyRequest, reply: FastifyReply) => {
  let statusCode = 500;
  let errorResponse: any = { code: 'INTERNAL_ERROR', message: 'Internal server error' };

  if (error instanceof AppError) {
    statusCode = error.statusCode;
    errorResponse = error.toJSON();
  } else if (error.validation) {
    statusCode = 400;
    errorResponse = {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: error.validation.map((v) => ({
        field: v.instancePath || v.params?.missingProperty,
        message: v.message,
        code: 'INVALID_INPUT',
      })),
    };
  }

  request.log.error(error, `[${request.id}]`);

  reply.status(statusCode).send({
    error: errorResponse,
    meta: { requestId: request.id, timestamp: new Date().toISOString() },
  });
});
```

---

## 5. hapi Error Patterns

```typescript
import Hapi from '@hapi/hapi';
import Boom from '@hapi/boom';

server.ext('onPreResponse', (request, h) => {
  const response = request.response;

  if (response instanceof Boom.Boom) {
    const error = response;
    const statusCode = error.output.statusCode;

    const errorResponse = {
      code: error.output.payload.error?.toUpperCase().replace(/\s+/g, '_') || 'ERROR',
      message: error.message,
      ...(error.data?.details && { details: error.data.details }),
    };

    return h.response({
      error: errorResponse,
      meta: { requestId: request.info.id, timestamp: new Date().toISOString() },
    }).code(statusCode);
  }

  return h.continue;
});
```

---

## 6. Service Layer Error Handling Pattern

```typescript
@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundError('User', id);
    }
    return user;
  }

  async create(dto: CreateUserDto): Promise<User> {
    try {
      const user = await this.userModel.create(dto);
      return user.toSafeObject();
    } catch (error: any) {
      if (error.code === 11000) {
        const field = Object.keys(error.keyValue)[0];
        throw new ConflictError(`A user with this ${field} already exists`);
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.userModel.findByIdAndUpdate(id, dto, { new: true, runValidators: true });
    if (!user) {
      throw new NotFoundError('User', id);
    }
    return user;
  }
}
```

---

## 7. Error Code Registry Pattern

For larger applications, maintain a registry:

```typescript
export const ErrorCodes = {
  // Auth (401)
  UNAUTHORIZED: { status: 401, message: 'Authentication required' },
  TOKEN_EXPIRED: { status: 401, message: 'Token has expired' },
  INVALID_TOKEN: { status: 401, message: 'Invalid token' },

  // Forbidden (403)
  FORBIDDEN: { status: 403, message: 'Insufficient permissions' },
  INSUFFICIENT_ROLE: { status: 403, message: 'Role does not have required permissions' },

  // Not Found (404)
  USER_NOT_FOUND: { status: 404, message: 'User not found' },
  RESOURCE_NOT_FOUND: { status: 404, message: 'Resource not found' },

  // Conflict (409)
  DUPLICATE_EMAIL: { status: 409, message: 'A user with this email already exists' },
  RESOURCE_LOCKED: { status: 409, message: 'Resource is locked' },

  // Validation (400)
  VALIDATION_ERROR: { status: 400, message: 'Validation failed' },
  INVALID_INPUT: { status: 400, message: 'Invalid input' },
};

export class ErrorFactory {
  static create(code: keyof typeof ErrorCodes, meta?: any): AppError {
    const config = ErrorCodes[code];
    return new (class extends AppError {
      statusCode = config.status;
      code = code;
      constructor() { super(config.message, meta); }
      toJSON() { return { code: this.code, message: this.message, ...(this.meta && { meta: this.meta }) }; }
    })();
  }
}
```

---

## Key Principles

1. NEVER throw `new Error()` — always use the project's error classes
2. NEVER expose internal error messages to clients
3. ALWAYS include `requestId` and `timestamp` in error responses
4. ALWAYS log errors server-side with full context
5. Use the error code registry for consistency
6. Validation errors MUST include field-level details

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
