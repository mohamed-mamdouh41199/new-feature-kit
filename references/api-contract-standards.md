# API Contract Standards

## Overview

Covers RESTful API design patterns including response envelopes, pagination, error responses, and versioning across Node.js frameworks.

---

## 1. Response Envelope

### Success Envelope
Every successful response MUST use a consistent envelope.

```json
{
  "data": { ... },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2026-06-27T10:00:00.000Z"
  }
}
```

For collection responses, `data` is an array:
```json
{
  "data": [ ... ],
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2026-06-27T10:00:00.000Z",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 150,
      "totalPages": 8,
      "hasNextPage": true,
      "hasPrevPage": false
    }
  }
}
```

### Error Envelope
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      { "field": "email", "message": "Invalid email format", "code": "INVALID_FORMAT" }
    ]
  },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2026-06-27T10:00:00.000Z"
  }
}
```

---

## 2. Pagination Patterns

### Page/Limit (most common)
```json
{
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```

**Request:** `GET /resource?page=1&limit=20`

### Cursor-based (for real-time feeds)
```json
{
  "pagination": {
    "cursor": "eyJpZCI6MTIzfQ==",
    "nextCursor": "eyJpZCI6MTQ0fQ==",
    "hasMore": true
  }
}
```

**Request:** `GET /resource?cursor=eyJpZCI6MTIzfQ==&limit=20`

### Offset-based (legacy)
```json
{
  "pagination": {
    "offset": 0,
    "limit": 20,
    "total": 150
  }
}
```

**Request:** `GET /resource?offset=0&limit=20`

---

## 3. Error Code Taxonomy

Use consistent error codes across the application. Group by HTTP status.

| HTTP Status | Code Pattern | Example |
|-------------|-------------|---------|
| 400 | `VALIDATION_ERROR` | `VALIDATION_ERROR` |
| 400 | `INVALID_INPUT` | `INVALID_EMAIL` |
| 401 | `UNAUTHORIZED` | `UNAUTHORIZED` |
| 401 | `TOKEN_EXPIRED` | `TOKEN_EXPIRED` |
| 403 | `FORBIDDEN` | `FORBIDDEN` |
| 404 | `NOT_FOUND` | `USER_NOT_FOUND` |
| 409 | `CONFLICT` | `DUPLICATE_EMAIL` |
| 409 | `CONFLICT` | `RESOURCE_LOCKED` |
| 422 | `UNPROCESSABLE_ENTITY` | `UNPROCESSABLE_ENTITY` |
| 429 | `RATE_LIMITED` | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` | `INTERNAL_SERVER_ERROR` |
| 503 | `SERVICE_UNAVAILABLE` | `SERVICE_UNAVAILABLE` |

---

## 4. Endpoint Naming Conventions

```
GET      /api/v1/users              # List users
POST     /api/v1/users              # Create user
GET      /api/v1/users/:id          # Get user by ID
PATCH    /api/v1/users/:id          # Update user (partial)
PUT      /api/v1/users/:id          # Replace user (full)
DELETE   /api/v1/users/:id          # Delete user
GET      /api/v1/users/:id/posts    # Get user's posts (sub-resource)
POST     /api/v1/users/:id/posts    # Create post for user
```

### Naming Rules
- Plural nouns for collections: `/users`, `/posts`
- Snake_case or camelCase for multi-word: `/user-roles` or `/userRoles` (must match codebase)
- Version prefix: `/api/v1/...`
- Sub-resources for nested: `/users/:userId/posts/:postId/comments`
- Actions as verbs only when RESTful CRUD doesn't fit: `/users/:userId/activate`

---

## 5. Request / Response Patterns

### Create (POST)
```typescript
// Request
POST /api/v1/users
Content-Type: application/json
{
  "email": "user@example.com",
  "name": "John Doe",
  "role": "user"
}

// Response 201
{
  "data": {
    "id": "uuid-123",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "user",
    "createdAt": "2026-06-27T10:00:00.000Z"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T10:00:00.000Z" }
}

// Error 409
{
  "error": {
    "code": "DUPLICATE_EMAIL",
    "message": "A user with this email already exists"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T10:00:00.000Z" }
}
```

### Read (GET)
```typescript
// Request
GET /api/v1/users/uuid-123

// Response 200
{
  "data": {
    "id": "uuid-123",
    "email": "user@example.com",
    "name": "John Doe",
    "createdAt": "2026-06-27T10:00:00.000Z"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T10:00:00.000Z" }
}

// Error 404
{
  "error": {
    "code": "USER_NOT_FOUND",
    "message": "User with id 'uuid-123' not found"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T10:00:00.000Z" }
}
```

### Update (PATCH)
```typescript
// Request
PATCH /api/v1/users/uuid-123
Content-Type: application/json
{
  "name": "Jane Doe"
}

// Response 200
{
  "data": {
    "id": "uuid-123",
    "email": "user@example.com",
    "name": "Jane Doe",
    "updatedAt": "2026-06-27T11:00:00.000Z"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T11:00:00.000Z" }
}
```

### Delete (DELETE)
```typescript
// Request
DELETE /api/v1/users/uuid-123

// Response 204 (no content)
// No body

// Or Response 200 (with soft-delete)
{
  "data": {
    "id": "uuid-123",
    "deletedAt": "2026-06-27T11:00:00.000Z"
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T11:00:00.000Z" }
}
```

### List (GET with filters)
```typescript
// Request
GET /api/v1/users?page=1&limit=20&role=admin&sort=createdAt:desc&search=jane

// Response 200
{
  "data": [
    {
      "id": "uuid-123",
      "email": "jane@example.com",
      "name": "Jane Doe",
      "role": "admin"
    }
  ],
  "meta": {
    "requestId": "req_abc",
    "timestamp": "2026-06-27T10:00:00.000Z",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
}
```

---

## 6. Validation Error Detail

When validation fails, provide field-level details:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "email", "message": "Invalid email format", "code": "INVALID_FORMAT" },
      { "field": "name", "message": "Name is required", "code": "REQUIRED" },
      { "field": "age", "message": "Must be at least 18", "code": "MIN_VALUE", "value": 15 }
    ]
  },
  "meta": { "requestId": "req_abc", "timestamp": "2026-06-27T10:00:00.000Z" }
}
```

---

## 7. API Versioning

| Strategy | Example | Pros | Cons |
|----------|---------|------|------|
| URL prefix | `/api/v1/users` | Explicit, cache-friendly | URL changes |
| Header | `Accept: application/vnd.api+json;version=1` | Clean URLs | Harder to test |
| Query param | `/api/users?version=1` | Simple | Cache pollution |

**Recommendation:** Use URL prefix versioning (`/api/v1/...`) — it is the most explicit and widely adopted.

---

## 8. Framework-Specific Implementation Patterns

### NestJS
```typescript
@Controller({ path: 'users', version: '1' })
export class UsersController {
  @Get()
  @ApiOperation({ summary: 'List users' })
  @ApiQuery({ name: 'page', type: Number, required: false })
  async findAll(@Query() query: PaginationDto) {
    const result = await this.usersService.findAll(query);
    return { data: result.items, meta: { pagination: result.pagination } };
  }
}
```

### Express
```typescript
router.get('/api/v1/users', async (req, res, next) => {
  try {
    const result = await userService.findAll(req.query);
    res.json({ data: result.items, meta: { pagination: result.pagination, requestId: req.id } });
  } catch (err) { next(err); }
});
```

### Fastify
```typescript
fastify.get('/api/v1/users', {
  schema: { querystring: paginationSchema },
  handler: async (request, reply) => {
    const result = await userService.findAll(request.query);
    return { data: result.items, meta: { pagination: result.pagination } };
  },
});
```

---

## Version

Referenced by `new-feature-kit` SKILL.md. Updated 2026-06-27.
