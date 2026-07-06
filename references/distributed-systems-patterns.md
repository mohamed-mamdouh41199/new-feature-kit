# Distributed Systems Patterns

## Overview

This reference supports **Phase 1.10 (Service Dependency & Distributed System Detection)** and **Phase 4.5 (Technical Validation)** of the new-feature-kit workflow. It provides the full detection checklist for identifying whether a codebase depends on other services, plus patterns for inter-service communication, distributed transactions, and diagramming cross-service flows.

---

## 1. Service Dependency Detection Checklist

Use this checklist during Phase 1.10. Do not wait for the user to mention other services — actively search for these smells.

| Smell | Where to look | What it indicates |
|-------|---------------|---------------------|
| Multiple services in one repo | `docker-compose.yml` with 2+ service blocks; monorepo `apps/` or `services/` folders | Microservice or modular monolith with service boundaries |
| Kubernetes manifests | `k8s/`, `*.yaml` with `kind: Deployment` / `kind: Service` / `kind: Ingress` | Deployed as part of a larger distributed system |
| Environment variables pointing to other services | `.env.example` with `*_SERVICE_URL`, `*_SERVICE_HOST`, `*_API_URL`, `*_GRPC_ADDR` | Direct dependency on another service's network address |
| Internal HTTP/gRPC calls | `axios`/`fetch`/`got`/`HttpService` calls targeting non-external hostnames; `.proto` files; gRPC client stubs | Synchronous inter-service communication |
| Message queues / event bus | `kafkajs`, `amqplib`, `@nestjs/microservices`, `ioredis` pub/sub, AWS SQS/SNS clients, NATS | Asynchronous, event-driven architecture |
| Service mesh / discovery | Istio/Linkerd sidecar annotations, Consul/Eureka client libraries, `service-registry` config | Service mesh managing inter-service traffic |
| Shared contracts | Shared `.proto` files, shared OpenAPI specs, shared npm packages (e.g., `@company/contracts`) | Explicit service boundary with a versioned contract |
| API Gateway config | Kong, NGINX, AWS API Gateway config referencing upstream services | This service is one of several behind a gateway |

**Escalation rule:** If any smell is found, stop and ask the user directly:

> "I found evidence this service depends on **[ServiceName]** via **[mechanism found, e.g., 'an HTTP call to `AUTH_SERVICE_URL`']**. Can you give me the local path or repository URL so I can investigate its API contract and schema too?"

Do not proceed to Phase 2 questions about this dependency until you have either the dependent service's source, or explicit confirmation from the user that you should proceed without it (and note this as a documented assumption/risk in the TDD).

---

## 2. Inter-Service Communication Patterns

### Synchronous — REST

REST is the most common inter-service communication pattern. Every REST call to a dependent service must have:
- A **timeout** (default to 3-5s if unsure)
- **Retry** with exponential backoff for transient failures
- **Circuit breaker** to prevent cascading failures (see Section 3)
- A **correlation ID** propagated through headers for distributed tracing

```typescript
// NestJS — calling another service via HttpService
@Injectable()
export class OrderService {
  constructor(private readonly httpService: HttpService) {}

  async getUserProfile(userId: string): Promise<UserProfile> {
    const response = await firstValueFrom(
      this.httpService.get(`${process.env.USER_SERVICE_URL}/api/v1/users/${userId}`, {
        timeout: 3000,
        headers: { 'x-request-id': this.requestId },
      }),
    );
    return response.data.data;
  }
}
```

```typescript
// Plain axios (any framework) — calling inventory service with retry
import axios, { AxiosError } from 'axios';
import pRetry from 'p-retry';

async function reserveInventory(orderId: string, items: CartItem[]): Promise<Reservation> {
  const run = async () => {
    const response = await axios.post(
      `${process.env.INVENTORY_SERVICE_URL}/api/v1/reservations`,
      { orderId, items },
      {
        timeout: 5000,
        headers: {
          'x-request-id': asyncLocalStorage.getStore()?.requestId,
          'x-idempotency-key': `reserve-${orderId}`,
        },
      },
    );
    return response.data;
  };

  return pRetry(run, {
    retries: 3,
    minTimeout: 200,
    maxTimeout: 2000,
    onFailedAttempt: (err) => console.warn(`Retry ${err.attemptNumber} — ${err.message}`),
  });
}
```

```typescript
// Plain fetch (vanilla Node.js / edge runtimes)
async function callUserService(userId: string): Promise<UserProfile> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetch(`${process.env.USER_SERVICE_URL}/api/v1/users/${userId}`, {
      headers: { 'x-request-id': crypto.randomUUID() },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`User service returned ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}
```

```javascript
// Plain JS (CommonJS) — calling a dependent service with retry
const { default: pRetry } = require('p-retry');

async function callNotificationService(orderId, userId) {
  const url = process.env.NOTIFICATION_SERVICE_URL + '/api/v1/notifications';

  const body = JSON.stringify({ orderId, userId, type: 'order_confirmed' });

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-request-id': require('crypto').randomUUID(),
    },
    body,
    signal: AbortSignal.timeout(3000),
  });

  if (!res.ok) {
    throw new Error(`Notification service returned ${res.status}`);
  }

  return res.json();
}

// Wrap with retry
module.exports.sendNotification = async (orderId, userId) => {
  return pRetry(() => callNotificationService(orderId, userId), {
    retries: 2,
    minTimeout: 500,
  });
};
```

**Failure handling required:** timeouts, retries with backoff, circuit breaker (see below). Never call a dependent service without a timeout.

### Synchronous — gRPC

```typescript
// NestJS gRPC client
@Injectable()
export class UserGrpcClient implements OnModuleInit {
  private userService: UserServiceClient;

  constructor(@Inject('USER_PACKAGE') private client: ClientGrpc) {}

  onModuleInit() {
    this.userService = this.client.getService<UserServiceClient>('UserService');
  }

  getUser(id: string) {
    return this.userService.getUser({ id });
  }
}
```

### REST API Contract Versioning

When two services communicate via REST, their API contract must be versioned to allow independent deployment.

| Strategy | How it works | When to use |
|----------|-------------|-------------|
| **URL prefix** | `/api/v1/orders`, `/api/v2/orders` | Simple, easy to understand; but clutters URL namespace |
| **Header** | `Accept: application/vnd.company.v1+json` | Clean URLs; harder to test in browser |
| **Query param** | `/api/orders?version=1` | Easy to test; but easy to forget in every call |

**Best practice for inter-service REST:**
- Prefer **URL prefix** versioning (`/api/v1/...`) for internal service-to-service calls — it's the most visible and hardest to accidentally misconfigure.
- Never remove a field or endpoint that a consumer depends on. Deprecate first (return `Sunset` header), then remove after a documented migration window.
- When a breaking change is unavoidable, bump the version and run both versions in parallel until all consumers migrate.
- Use **consumer-driven contracts** — before changing a REST response, check which consumers actually use each field.

**Detection during Phase 1.10:** If you find OpenAPI specs, shared Postman collections, or `@company/api-client` npm packages in `package.json`, this is a strong signal of formalized REST contracts between services.

### Service Discovery for REST Endpoints

Microservices need a way to resolve each other's network addresses at runtime. The detection during Phase 1.10 should identify which approach is in use:

| Approach | How it works | What to look for |
|----------|-------------|------------------|
| **Environment variables** | `USER_SERVICE_URL=http://user-service:3001` in `.env` | `*_SERVICE_URL`, `*_HOST`, `*_API_URL` in config files |
| **DNS-based** | Kubernetes Service DNS: `http://user-service.namespace.svc.cluster.local` | K8s manifests, `*.svc.cluster.local` strings |
| **Service registry** | Consul, Eureka, etcd — services register on startup, clients query by name | `consul`, `eureka-js-client`, `node-etcd` dependencies |
| **Service mesh** | Istio/Linkerd intercept traffic; services call by name, mesh handles routing | Istio `VirtualService`, `DestinationRule` CRDs; Linkerd annotations |
| **API Gateway** | Single entry point routes to internal services by path prefix | Kong/NGINX/AWS API Gateway configs; apollo gateway |

**Key questions for Phase 2/Phase 4.5 when REST dependencies are found:**
- What happens when the dependent REST service is unavailable? (timeout + retry? immediate failure? degraded response?)
- Is there a local development setup (docker-compose) that runs all dependent services?
- Do dependent services have a mock/stub available for integration testing?

---

### Asynchronous — Event-Driven

```typescript
// Publishing an event (producer side)
await this.eventBus.publish('order.created', {
  orderId: order.id,
  userId: order.userId,
  timestamp: new Date().toISOString(),
});

// Consuming an event (consumer side, e.g., in Notification service)
@EventPattern('order.created')
async handleOrderCreated(data: OrderCreatedEvent) {
  await this.notificationService.sendOrderConfirmation(data.userId, data.orderId);
}
```

**When to prefer async over sync:** when the calling service doesn't need an immediate response, when the dependent service might be temporarily unavailable, or when you need to fan out to multiple consumers.

---

## 3. Circuit Breaker Pattern

Prevent cascading failures when a dependent service is down.

```typescript
import CircuitBreaker from 'opossum';

const options = {
  timeout: 3000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
};

const breaker = new CircuitBreaker(callUserService, options);

breaker.fallback(() => ({ id: null, name: 'Unknown User', degraded: true }));

breaker.on('open', () => logger.warn('Circuit breaker OPEN for user-service'));
breaker.on('halfOpen', () => logger.info('Circuit breaker HALF-OPEN for user-service'));
```

---

## 4. Saga Pattern for Distributed Transactions

When a feature spans multiple services and needs transactional consistency without a shared database, use the saga pattern instead of a distributed transaction.

### Choreography-based Saga (event-driven, no central coordinator)

```
OrderService: creates order (status: PENDING)
   --> publishes "order.created"
PaymentService: consumes "order.created", charges card
   --> publishes "payment.succeeded" OR "payment.failed"
OrderService: consumes "payment.succeeded" --> order.status = CONFIRMED
           OR consumes "payment.failed"    --> order.status = CANCELLED, publishes "order.cancelled"
InventoryService: consumes "order.cancelled" --> releases reserved stock
```

### Orchestration-based Saga (central coordinator)

```typescript
class OrderSagaOrchestrator {
  async execute(orderData: CreateOrderDto) {
    const order = await this.orderService.create(orderData);
    try {
      await this.paymentService.charge(order.id, order.total);
      await this.inventoryService.reserve(order.items);
      await this.orderService.confirm(order.id);
    } catch (error) {
      await this.compensate(order);
      throw error;
    }
  }

  private async compensate(order: Order) {
    await this.inventoryService.release(order.items).catch(() => {});
    await this.paymentService.refund(order.id).catch(() => {});
    await this.orderService.cancel(order.id);
  }
}
```

**Compensating actions must be idempotent** — a saga step may be retried, and its compensation must not double-refund or double-release.

---

## 5. Data Consistency Models

| Model | When to use | Tradeoff |
|-------|-------------|----------|
| Strong consistency (single DB transaction) | Single service, single database | Simple, but doesn't scale across services |
| Eventual consistency (event-driven) | Cross-service workflows, high availability needs | Requires handling temporary inconsistency windows in UX |
| Read-your-writes | User-facing flows where the user expects to see their own change immediately | Requires routing reads to the primary or using a session-consistency mechanism |

---

## 6. Diagramming Distributed Flows

When a feature involves dependent services, the TDD's diagram section should represent cross-service flows clearly. Mermaid does not have a native UML "use case" diagram — use the **journey diagram** type as the closest equivalent for representing user-centric flows across systems.

### Sequence Diagram — Cross-Service Call

```mermaid
sequenceDiagram
  actor User
  participant API as Order API
  participant Order as OrderService
  participant Payment as PaymentService (external)
  participant Inventory as InventoryService (external)

  User->>API: POST /orders
  API->>Order: createOrder(dto)
  Order->>Payment: charge(orderId, amount)
  Payment-->>Order: paymentConfirmation
  Order->>Inventory: reserve(items)
  Inventory-->>Order: reservationConfirmation
  Order-->>API: order created
  API-->>User: 201 Created
```

### Journey Diagram — Use Case Equivalent

```mermaid
journey
  title Place an Order Across Services
  section Browse & Checkout
    View cart: 5: User
    Submit order: 4: User, API
  section Payment
    Charge card: 3: PaymentService
    Confirm payment: 4: PaymentService, OrderService
  section Fulfillment
    Reserve inventory: 4: InventoryService
    Confirm order: 5: OrderService, User
```

### Flowchart — Saga Compensation Path

```mermaid
flowchart TD
  A[Create Order] --> B{Charge Payment}
  B -->|Success| C[Reserve Inventory]
  B -->|Failure| E[Cancel Order]
  C -->|Success| D[Confirm Order]
  C -->|Failure| F[Refund Payment]
  F --> E
```

---

## 7. Common Distributed System Pitfalls

- **No timeout on inter-service calls** — a hung dependent service can exhaust the caller's connection pool
- **No idempotency key on retried requests** — retries can cause duplicate side effects (double charges, duplicate emails)
- **Tight coupling via shared database** — two "microservices" sharing one database is a distributed monolith, not a microservice architecture
- **No correlation ID propagation** — makes cross-service debugging nearly impossible; always propagate a request/trace ID through headers
- **Assuming synchronous consistency** — if Service B depends on data from Service A published via an event, there is a window where B's view is stale; the TDD must document this window and its UX impact
- **No dead-letter queue** — failed event processing without a DLQ silently drops data

---

## Version

Referenced by `new-feature-kit` SKILL.md, Phase 1.10 and Phase 4.5. Updated 2026-06-27.
