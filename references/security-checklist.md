# Security Checklist

## Overview

Security considerations for new features in Node.js applications. Cover OWASP Top 10, framework-specific hardening, and data protection.

---

## 1. Authentication & Authorization

### Must Verify
- [ ] Are all protected routes guarded by authentication middleware?
- [ ] Is JWT expiry checked? Are refresh tokens implemented?
- [ ] Is RBAC implemented for role-specific endpoints?
- [ ] Are permissions checked at the service layer, not just the route layer?
- [ ] Are there any hardcoded credentials or tokens in the codebase?

### Framework-Specific

**NestJS Guards**
```typescript
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles) return true;
    const { user } = context.switchToHttp().getRequest();
    return requiredRoles.some((role) => user.roles?.includes(role));
  }
}
```

**Express Middleware**
```typescript
export const authorize = (...roles: string[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.some(r => req.user.roles?.includes(r))) {
      throw new ForbiddenError();
    }
    next();
  };
```

---

## 2. Input Validation & Sanitization

### Must Verify
- [ ] Are all request bodies validated at the boundary?
- [ ] Are query parameters and path parameters validated?
- [ ] Is there protection against NoSQL injection (Mongoose)?
- [ ] Is there protection against SQL injection (TypeORM/Prisma/Sequelize)?
- [ ] Are file uploads validated (type, size, content)?

**NestJS Validation (class-validator)**
```typescript
import { IsEmail, IsString, MinLength, MaxLength, IsOptional, IsEnum } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsEnum(['admin', 'user'])
  role?: string;
}
```

**Express + Joi**
```typescript
const createUserSchema = Joi.object({
  email: Joi.string().email().required(),
  name: Joi.string().min(2).max(100).required(),
  role: Joi.string().valid('admin', 'user').optional(),
});
```

**Fastify (built-in JSON Schema)**
```typescript
const createUserSchema = {
  body: {
    type: 'object',
    required: ['email', 'name'],
    properties: {
      email: { type: 'string', format: 'email', maxLength: 255 },
      name: { type: 'string', minLength: 2, maxLength: 100 },
      role: { type: 'string', enum: ['admin', 'user'] },
    },
    additionalProperties: false,
  },
};
```

---

## 3. Database Security

### Must Verify
- [ ] Are raw queries avoided in favor of parameterized queries?
- [ ] Is the database user properly scoped (least privilege)?
- [ ] Are sensitive fields encrypted at rest? (passwords, tokens, PII)
- [ ] Is connection string managed via environment variable, not hardcoded?
- [ ] Are audit fields present? (createdBy, updatedBy)
- [ ] Is soft-delete used instead of hard delete for sensitive data?

**Mongoose — Prevent NoSQL Injection**
```typescript
// Vulnerable
const user = await User.findOne({ email: req.body.email }); // Allows $ne, $gt, etc.

// Safe
const user = await User.findOne({ email: { $eq: req.body.email } });

// Or sanitize
import mongoSanitize from 'express-mongo-sanitize';
app.use(mongoSanitize());
```

**TypeORM — Prevent SQL Injection**
```typescript
// Safe — parameterized
await userRepo.createQueryBuilder('user')
  .where('user.email = :email', { email })
  .getOne();

// Vulnerable — NEVER do this
await userRepo.createQueryBuilder('user')
  .where(`user.email = '${email}'`) // SQL injection!
  .getOne();
```

---

## 4. Rate Limiting & DoS Protection

### Must Verify
- [ ] Is rate limiting applied to all public endpoints?
- [ ] Are auth endpoints more strictly rate-limited?
- [ ] Is there a global rate limit as well as per-endpoint?

```typescript
// Express
import rateLimit from 'express-rate-limit';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 5, // 5 attempts per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } },
});

app.use('/api/v1/auth', authLimiter);
```

---

## 5. HTTP Security Headers

### Must Verify
- [ ] Is Helmet (or equivalent) configured?
- [ ] Is CORS properly scoped?
- [ ] Are cookies using Secure, HttpOnly, SameSite flags?

```typescript
// Express
import helmet from 'helmet';
import cors from 'cors';

app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || 'http://localhost:3000',
  credentials: true,
  maxAge: 86400,
}));
```

---

## 6. Sensitive Data Exposure

### Must Verify
- [ ] Are passwords hashed with bcrypt (cost >= 12)?
- [ ] Are API keys, secrets stored in environment variables?
- [ ] Are there any debug endpoints in production?
- [ ] Is the stack trace hidden in production error responses?
- [ ] Are PII fields excluded from response JSON?

```typescript
// Mongoose — exclude sensitive fields
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.tokens;
  return obj;
};

// TypeORM — exclude with @Exclude
import { Exclude } from 'class-transformer';

@Entity()
export class User {
  @Exclude()
  @Column()
  password: string;
}
```

---

## 7. Logging & Monitoring

### Must Verify
- [ ] Are security events logged? (login failures, access denied, role changes)
- [ ] Are logs structured (JSON) for SIEM ingestion?
- [ ] Is PII excluded from logs?
- [ ] Is there an audit trail for all mutations?

```typescript
// Structured security log
logger.warn({
  event: 'AUTH_FAILURE',
  userId: req.user?.id,
  ip: req.ip,
  userAgent: req.headers['user-agent'],
  reason: 'INVALID_PASSWORD',
  timestamp: new Date().toISOString(),
});
```

---

## 8. Dependency Security

### Must Verify
- [ ] Are there any vulnerable dependencies? (npm audit)
- [ ] Are only necessary packages installed?
- [ ] Are devDependencies separated from dependencies?
- [ ] Is the lockfile committed?

---

## 9. New Feature Security Checklist

When designing a new feature, verify all of:

```
[  ] Authentication — does the user need to be logged in?
[  ] Authorization — does the user need specific roles/permissions?
[  ] Input validation — are all inputs validated?
[  ] Injection prevention — NoSQL/SQL/mongoose injection?
[  ] Rate limiting — is this endpoint vulnerable to abuse?
[  ] Sensitive data — any PII that needs encryption/exclusion?
[  ] Audit trail — should mutations be logged?
[  ] File upload — type/size validation if applicable?
[  ] Third-party API — are external calls secured and retry-handled?
[  ] Error exposure — are internal details hidden in errors?
[  ] CSRF — is state-changing operation protected?
[  ] CORS — is the endpoint accessible from the right origins?
```

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
