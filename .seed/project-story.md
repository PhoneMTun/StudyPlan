@@@ ps-01 @@@

> **Read this first.** The answers in this section are a **consistent, adaptable template**, not facts about you. Every detail below — the domain, the service names, the team size — is designed to hang together so that follow-up questions cannot catch you out. Replace the domain with your real one and keep the *structure*, because the structure is what makes a project story credible: one system, named services, one service you own deeply, and consistent technology choices you can defend.

**The 60–90 second answer.** Interviewers ask this first and are testing whether you can be concise. Do not dive into code.

> "I was a full-stack Java developer on the [order management] platform at [company]. It is a microservices system — around eight Spring Boot services behind a gateway, with an Angular front end — that handles [order intake, inventory and fulfilment] for about [X] internal and external users.
>
> I owned two services end to end: the **Order Service** and the **Notification Service**. Day to day that meant picking up stories from the sprint backlog, designing and building the REST endpoints, writing the JPA persistence layer, writing unit and integration tests, and building the Angular screens that consumed those APIs. I also took part in code review, in the on-call rotation, and worked with DevOps on the deployment configuration for my services.
>
> The part I am most proud of is [the redesign of the order placement flow from synchronous calls to an event-driven model, which cut the p95 response time from about two seconds to under 300 milliseconds and meant a notification outage could no longer fail an order]."

**Why this structure works:**

1. **Role and system in one sentence** — so they know where you sit.
2. **Scale** — number of services, users, team size. This calibrates their expectations.
3. **What you personally owned** — naming *your* services is the single most important move, because it gives you a deep area to be questioned on rather than vague familiarity with everything.
4. **The concrete responsibilities** — full stack, tests, review, on-call.
5. **One achievement with a number**, which invites the follow-up you most want.

**The mistakes to avoid:**

- **Starting with technology.** "I used Java 8, Spring Boot, Hibernate, Kafka..." is a list, not a story. Lead with what the system did.
- **Going too long.** Stop at 90 seconds and let them ask. If they want more, they will.
- **Saying "we" for everything.** Interviewers need to know what *you* did. Use "we" for team context and "I" for your contribution.
- **Claiming everything.** "I built the whole platform" invites disbelief. Owning two services deeply is far more credible and far easier to defend.

**Prepare these numbers in advance**, because you will be asked and hesitating looks bad: team size and composition, number of services, number of services you owned, sprint length, number of users or requests per day, and one or two performance figures.

@@@ ps-02 @@@

The number matters less than the shape of the answer. Give a total, then narrow immediately to what you personally owned.

> "The platform had about **eight microservices** in total. I worked directly on **three** of them, and I **owned two** end to end — the Order Service and the Notification Service. I contributed to the Employee Service as well, mostly bug fixes and a couple of new endpoints, but I would not claim the same depth there."

**Why this shape is right:**

**Give a total that is plausible.** Six to twelve is the sweet spot for a mid-size platform. Saying "fifty" invites questions about the organisation's size that you may not be able to answer. Saying "two" undercuts the microservices claim.

**Distinguish clearly between "worked on" and "owned."** This is what separates a credible answer from an over-claim. Interviewers are experienced enough to know that nobody owns eight services, and being precise about your depth actually increases trust.

**Then name them**, so you can immediately be asked about a specific one. Have a one-line purpose for each service in the system, even the ones you did not touch:

| Service | What it does |
| --- | --- |
| **Gateway** | Single entry point; JWT validation, routing, rate limiting |
| **Auth Service** | Login, token issuance and refresh, user and role management |
| **Order Service** | *Mine.* Order lifecycle, validation, order history |
| **Inventory Service** | Stock levels, reservations |
| **Payment Service** | Payment authorisation and refunds, third-party gateway integration |
| **Notification Service** | *Mine.* Email and SMS, templating, delivery history |
| **Reporting Service** | Aggregated read models for dashboards |
| **Employee Service** | Internal user and department data |

**Be ready for the obvious follow-up: "how were the boundaries decided?"** The answer is by business capability and data ownership — each service owns the data for one bounded context, and no service reads another's tables. If they push further, admit where it was imperfect: "the boundary between Order and Inventory was the one we argued about most, because reservations arguably belong to either. We put them in Inventory because that is where the stock data lives." Being able to describe a boundary you *disagreed* about is a strong signal, because it means you were actually there.

@@@ ps-03 @@@

Pick the service you know best, and answer the three parts explicitly: what it does, who uses it, and why you are proud of it.

> "The **Order Service**. It owns the whole order lifecycle — accepting an order, validating it against business rules, persisting it, coordinating inventory reservation and payment, and exposing order history and status.
>
> It has **three kinds of user**. External customers hit it indirectly through the Angular storefront when they place an order or check status — that is the highest volume path. Internal customer-support agents use it through an admin UI to look up, amend or cancel orders on a customer's behalf. And other **services** are consumers too: the Reporting Service consumes the events it publishes, and the Notification Service reacts to order state changes.
>
> What I am proud of is the redesign of the placement flow. Originally, `POST /api/orders` made three synchronous calls in sequence — inventory, payment, notification — so the response time was the sum of all three, around two seconds at p95, and if the notification service was slow the whole order failed. I changed it so payment authorisation stayed synchronous, because the customer genuinely needs that answer, but inventory adjustment, notification and analytics became events published to RabbitMQ. p95 dropped to about 280 milliseconds, and a notification outage stopped being able to fail an order at all."

**Why this answer works:**

**"Who are the users" is a question about whether you understand the business**, not the code. Answering with three distinct user types — external, internal, and other services — shows you thought about the service in context. Most candidates say "the front end", which is a much thinner answer.

**The achievement has a before, an after, and a number.** "I improved performance" is worthless; "two seconds to 280 milliseconds at p95, by moving three of four downstream calls to events" is a story an interviewer can probe, and every probe leads somewhere you know well.

**It sets up the questions you want.** This answer naturally invites "why keep payment synchronous?", "how did you handle a payment failure after the order was saved?", "what if the event publish fails?" — all of which are questions with good answers (the customer is waiting on payment; a SAGA with compensating transactions; the transactional outbox pattern). You are steering the interview toward your strongest ground.

**Have the honest weakness ready too**, because a good interviewer will ask what you would do differently: "The service does slightly too much. Order history and reporting reads have a very different access pattern from order writes, and I would separate them with CQRS if I did it again — the read queries were what forced most of our index tuning."

@@@ ps-04 @@@

Answer in two layers: the endpoint table first, then one request traced end to end.

**The endpoints on my Order Service:**

| Method | Path | Purpose | Input | Output |
| --- | --- | --- | --- | --- |
| `POST` | `/api/orders` | Place an order | `CreateOrderRequest` JSON body | `201 Created`, `Location` header, `OrderDto` |
| `GET` | `/api/orders/{id}` | Fetch one order | Path variable | `200`, `OrderDto`, or `404` |
| `GET` | `/api/orders?status=&page=&size=` | Search and paginate | Query parameters | `200`, `Page<OrderSummaryDto>` |
| `PUT` | `/api/orders/{id}` | Full update (admin) | Path variable + body | `200`, `OrderDto` |
| `PATCH` | `/api/orders/{id}/status` | Change status only | Path variable + body | `200`, `OrderDto` |
| `DELETE` | `/api/orders/{id}` | Cancel | Path variable | `204 No Content` |

Points worth volunteering here, because they show REST maturity: `POST` returns `201` with a `Location` header rather than `200`; `PATCH` exists separately from `PUT` because a status change is a partial update and making it a full `PUT` forces clients to send the whole object; and `DELETE` is a soft cancel that sets status to `CANCELLED` rather than deleting the row, because orders are financial records you must retain.

**The end-to-end flow of `POST /api/orders`:**

```mermaid
sequenceDiagram
  participant UI as Angular SPA
  participant ALB as AWS ALB
  participant GW as Gateway
  participant OS as Order Service
  participant Pay as Payment Service
  participant DB as MySQL
  participant MQ as RabbitMQ
  UI->>ALB: POST /api/orders + Bearer JWT
  ALB->>GW: TLS terminated, routed
  GW->>GW: validate JWT, rate limit, add X-Correlation-Id
  GW->>OS: forward (resolved via Eureka)
  OS->>OS: security filter re-validates the token
  OS->>OS: @Valid on CreateOrderRequest
  OS->>Pay: POST /api/payments (synchronous — customer is waiting)
  Pay-->>OS: authorised
  OS->>DB: INSERT order + INSERT outbox event (one transaction)
  DB-->>OS: committed
  OS->>MQ: publisher sends the outbox event
  MQ-->>OS: confirmed
  OS-->>UI: 201 Created + Location + OrderDto
  MQ->>MQ: Inventory, Notification, Analytics consume independently
```

**Walking through it:**

1. **The SPA** sends the request with the JWT attached by an HTTP interceptor.
2. **ALB** terminates TLS and routes to a healthy gateway instance.
3. **Gateway** validates the token signature and expiry, applies rate limiting, stamps a correlation id, and forwards to an Order Service instance resolved through Eureka.
4. **Security filter chain** in the service re-validates the token and populates the `SecurityContext` — defence in depth, since gateway-only validation fails open if a service is reachable directly.
5. **Bean validation** via `@Valid` on the request body; violations become a `400` with field-level messages through `@ControllerAdvice`.
6. **Payment is called synchronously** because the customer cannot be told "order placed" without knowing the card was authorised.
7. **The order and an outbox event are written in one local transaction.** This is the transactional outbox pattern, and it is the answer to "what if the database commits but the publish fails?"
8. **A publisher sends the event** from the outbox to RabbitMQ, where Inventory, Notification and Analytics consume it independently.
9. **`201 Created`** returns immediately with a `Location` header pointing at the new resource.

```java
@PostMapping
public ResponseEntity<OrderDto> place(@Valid @RequestBody CreateOrderRequest request,
                                      @AuthenticationPrincipal AppUser user) {
    OrderDto order = orderService.place(request, user.getId());
    return ResponseEntity
            .created(URI.create("/api/orders/" + order.id()))
            .body(order);
}
```

**Have the failure paths ready**, because that is the next question: a `400` for validation failure, `401` for a missing or expired token, `403` for a valid token without permission, `404` for an unknown order, `409` for a business conflict such as cancelling an already-shipped order, and a payment decline surfaced as a `402` or a domain error rather than a `500`. Every one of them logged with the correlation id.

@@@ ps-05 @@@

Answer with the two-phase story — authentication once, authorisation on every request — then be precise about the four sub-questions, because that is where candidates get caught.

```mermaid
sequenceDiagram
  participant U as Angular SPA
  participant GW as Gateway
  participant Auth as Auth Service
  participant DB as User DB
  participant Svc as Order Service
  participant R as Redis
  Note over U,DB: Phase 1 — authentication, once
  U->>Auth: POST /api/auth/login {username, password}
  Auth->>DB: load user by username
  Auth->>Auth: BCrypt.matches(raw, storedHash)
  Auth->>Auth: build JWT: sub, roles, exp; sign with RS256 private key
  Auth-->>U: 200 {accessToken (15 min), refreshToken (7 days)}
  Note over U,R: Phase 2 — authorisation, every request
  U->>GW: GET /api/orders/42, Authorization: Bearer <jwt>
  GW->>GW: verify signature with the public key, check exp
  GW->>R: is this jti revoked?
  R-->>GW: no
  GW->>Svc: forward with the token + correlation id
  Svc->>Svc: filter re-validates, populates SecurityContext
  Svc->>Svc: @PreAuthorize: role and ownership check
  Svc-->>U: 200, or 403
```

**Phase 1 — authentication.** The user posts credentials to the auth service. Spring Security's `AuthenticationManager` delegates to a `DaoAuthenticationProvider`, which loads the user through a custom `UserDetailsService` and compares the submitted password against the stored **BCrypt** hash. Passwords are never stored or comparable in plaintext — BCrypt is deliberately slow and salted per user, which is what makes offline brute-forcing impractical.

**Phase 2 — authorisation.** Every subsequent request carries the token. It is validated at the gateway *and* inside each service, and then the service applies fine-grained rules.

**Now the four specific sub-questions, precisely:**

**How is the token generated?** In the auth service after successful credential verification. It is a JWT with three parts — header, payload, signature — and the payload carries `sub` (the username), a `roles` claim, `jti` (a unique token id for revocation), `iat` and `exp`. It is signed with **RS256**, an asymmetric algorithm, so only the auth service holds the private key and every other service verifies with the public key.

```java
public String generateAccessToken(UserDetails user) {
    return Jwts.builder()
            .subject(user.getUsername())
            .id(UUID.randomUUID().toString())                       // jti, for revocation
            .claim("roles", user.getAuthorities().stream()
                    .map(GrantedAuthority::getAuthority).toList())
            .issuedAt(new Date())
            .expiration(new Date(System.currentTimeMillis() + 900_000))   // 15 minutes
            .signWith(privateKey, Jwts.SIG.RS256)
            .compact();
}
```

Say **why RS256 and not HS256**: with a shared HMAC secret, every service that can verify a token can also mint one, so a single compromised service could issue itself an admin token. With RS256 only the auth service can issue.

**Where is the token stored?** This is the question with a trap in it, and the honest answer is the strong one.

> "We stored the access token in browser memory in an Angular service, and the refresh token in an **HttpOnly, Secure, SameSite=Strict cookie**. I would specifically avoid `localStorage` for tokens, because any XSS vulnerability lets injected JavaScript read it. Memory is lost on refresh, which is why the refresh token in an HttpOnly cookie handles silent re-authentication — JavaScript cannot read it at all. The trade-off is that cookies introduce CSRF exposure, so the refresh endpoint needs a CSRF token or strict SameSite, which is why we used `SameSite=Strict`."

Server-side, **nothing** is stored — that is the point of a stateless token. The only exception is Redis holding a **blocklist of revoked `jti` values** until they would have expired anyway, so logout and forced revocation take effect immediately.

**How and where is the token used?** An Angular HTTP interceptor attaches it to every outbound API call:

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).accessToken;
  return next(token ? req.clone({
    setHeaders: { Authorization: `Bearer ${token}` }
  }) : req);
};
```

Server-side it is used in three places: the gateway validates it and applies coarse route-level rules; each service re-validates it and populates the `SecurityContextHolder`; and method-level `@PreAuthorize` uses the authorities from it for fine-grained checks.

```java
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    private final JwtService jwtService;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            if (jwtService.isValid(token)) {
                var auth = jwtService.toAuthentication(token);
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        }
        chain.doFilter(request, response);
    }
}
```

```java
@PreAuthorize("hasRole('ADMIN') or #userId == authentication.principal.id")
public List<OrderDto> getOrdersFor(Long userId) { }
```

**The follow-ups worth pre-empting:**

- **"Why JWT and not sessions?"** Because services are stateless and horizontally scaled. A session would need sticky routing or a shared session store; a self-contained token means any instance can serve any request.
- **"How do you revoke a JWT?"** You cannot invalidate a self-contained token directly, which is its main weakness. Mitigations: short expiry (15 minutes), refresh tokens, and a Redis blocklist keyed by `jti` for immediate revocation.
- **"What is in the token that should not be?"** Nothing sensitive — a JWT payload is base64-encoded, not encrypted, so anyone holding it can read the claims. No passwords, no PII.
- **"What if the refresh token is stolen?"** Refresh token rotation: each use issues a new one and invalidates the old, so a replayed token is detectable and triggers revocation of the whole family.

@@@ ps-06 @@@

Answer with the specific databases, then the *reason* per access pattern — because the real question is whether you chose deliberately or just used what was there.

> "We used **MySQL on RDS** for the transactional core — orders, payments, users, inventory. **MongoDB** for the notification service and for audit and event history. **Redis** on ElastiCache for caching and token blocklisting. And **DynamoDB** for one high-write, key-lookup workload."

**Why MySQL for the core:**

The order and payment data is **relational and transactional**. An order has line items, a customer, a shipping address — genuine foreign-key relationships where referential integrity matters. More importantly, financial data needs **ACID guarantees**: when a payment is recorded and an order status is updated, either both happen or neither does. And the queries are relational — "all orders for this customer in the last 30 days joined to their line items and payment status" is a natural SQL join and an awkward document query.

**Why MongoDB for notifications and audit:**

The access pattern is genuinely different, in four ways:

1. **Schema flexibility.** A notification document holds a rendered template, a channel, provider metadata and a delivery attempt history. The shape differs per channel — an email has a subject and HTML body, an SMS has a segment count, a push notification has device tokens. In MySQL that is either a sparse table with many nullable columns or several joined tables; in MongoDB it is one document per notification.
2. **No joins needed.** Everything about a notification is retrieved together, so the document model matches the read pattern exactly.
3. **Write-heavy, append-mostly.** Notifications and audit records are written constantly and rarely updated.
4. **Nested arrays are natural** — a delivery attempt history is an embedded array, not a child table.

**Why Redis:**

Not a primary store at all — a cache. Hot reads such as product and employee lookups, with a TTL, which took substantial read load off MySQL. Also the JWT revocation blocklist, because it needs sub-millisecond lookups on every request and automatic expiry, which Redis TTLs give for free.

**Why DynamoDB for one workload:**

Very high write volume with only key-based lookups and no joins — session-like event tracking. It scales writes essentially without limit and needs no capacity planning in on-demand mode. I would be clear that it is *not* suitable for our order data, because DynamoDB has no joins and its query patterns must be designed up front into the partition and sort keys.

**The honest framing to give**, because it is what a senior interviewer wants to hear:

> "The principle is **polyglot persistence** — pick the store that fits the access pattern, not one store for everything. But I would also say that using multiple database technologies has a real cost: more operational surface, more expertise needed on the team, and no cross-database transactions. So the bar for adding a second database should be a genuinely different access pattern, not novelty. If I could only have one, MySQL would handle almost all of it — MySQL's JSON columns cover a lot of what we used MongoDB for."

**Be ready for "how do you query across services?"** Since each service owns its own database and nothing reads another's tables, cross-service reads are handled two ways: **API composition**, where the gateway or a BFF calls two services and combines the results, for small cases; and **CQRS with a read model**, where the Reporting Service consumes events from every service and maintains a denormalised read database purpose-built for dashboard queries. That is the right answer for reports that would otherwise need a five-service join.

@@@ ps-07 @@@

This question is testing whether you understand *coupling*, not whether you can name a broker. Lead with the concrete problem you had.

> "The original placement flow made three synchronous calls in sequence — inventory, notification, analytics. That created two problems. First, the response time was the sum of all of them, about two seconds at p95. Second, and worse, **the order failed if any of them failed**. We had an incident where the email provider was slow, the notification call timed out, and customers could not place orders — because of email. That is an absurd coupling: sending a confirmation is not part of whether an order is valid.
>
> Moving those to events fixed both. The order is saved, one event is published, and the API returns. Inventory, Notification and Analytics consume independently. p95 went to about 280 milliseconds, and a notification outage now means emails are delayed, not that orders fail."

**The specific reasons, laid out:**

**1. Decoupling in time.** With a synchronous call the callee must be up *right now*. With a durable queue, if the consumer is down messages accumulate and are processed on recovery. Nothing is lost and the producer is unaffected. This is the biggest operational benefit and the one to lead with.

**2. Decoupling in knowledge.** The Order Service publishes `OrderPlaced` and does not know who consumes it. When we later added the Analytics Service, **we changed nothing in the Order Service** — it just subscribed. With direct API calls, every new consumer means a code change, a redeploy and a regression test of the producer.

**3. Response time.** The producer does not wait for downstream work. The customer gets a fast answer for the part they care about.

**4. Load levelling.** A traffic spike fills the queue instead of overwhelming consumers, which process at a sustainable rate. During a flash sale, this is the difference between a slow queue and a cascade of timeouts.

**5. Retries and dead-lettering come for free.** A failed message is retried automatically and eventually lands in a dead letter queue for inspection. With a synchronous call, a failure means either you implement retry logic yourself or the work is simply lost.

**6. Fan-out.** One event, four consumers. With direct calls that is four calls to make, four failure modes to handle, and four sets of latency.

**What we deliberately kept synchronous**, which is the detail that makes this answer credible rather than dogmatic:

> "Payment authorisation stayed a synchronous REST call, because the customer is waiting for that answer — we cannot say 'order placed' and find out ten seconds later the card declined. Reads stayed synchronous too. The rule we used was: **synchronous if a user is waiting on the answer, asynchronous if it is a side effect.**"

**The costs I would acknowledge**, unprompted:

- **Eventual consistency.** The order exists before inventory is decremented, so the UI shows a `PENDING` status rather than pretending it is complete.
- **Duplicates.** At-least-once delivery means consumers must be **idempotent** — ours checked whether the work had already been done before doing it.
- **Harder debugging.** There is no call stack across a broker, which is exactly why correlation ids in every event and distributed tracing became mandatory.
- **The dual-write problem.** Saving the order and publishing the event are two operations, and either can fail. We solved it with the **transactional outbox** — write the event to an outbox table in the same transaction as the order, and publish from there.
- **Another thing to operate.** RabbitMQ needed clustering, monitoring and queue-depth alerting.

**"Why RabbitMQ and not Kafka?"** Because our need was task distribution with flexible routing — a topic exchange letting each service subscribe to a slice of events — rather than high-volume replayable streams. RabbitMQ has richer routing, per-message acknowledgement and retry, and simpler operations. Kafka would be the choice if we needed replay, event sourcing, or millions of messages per second. Naming that trade-off honestly is better than claiming Kafka for prestige.

@@@ ps-08 @@@

Answer with a concrete investigation, not a description of the tooling — the question is really "walk me through debugging a production issue".

> "The workflow always starts from a **correlation id**. Every request gets one at the gateway, it is propagated in a header to every downstream service, and it is in the MDC so it appears in every log line. That is what makes ELK usable — without it you have a million disconnected lines from twenty containers."

**A real example I would walk through:**

**1. The alert.** Kibana was watching for an error-rate spike and posted to Slack: 5xx responses on the Order Service jumped from near zero to about 40 per minute.

**2. Find the pattern.** In Kibana, filter to the last 15 minutes:

```
service: "order-service" AND level: "ERROR"
```

The errors are all the same exception — a `FeignException` timing out calling the payment service. That already tells me the Order Service is probably not the culprit.

**3. Pick one failed request and pull its whole story.** Take the correlation id off one error line and search on it alone:

```
correlationId: "8f2c1a9e-..."
```

Now I get the complete trace across all services in timestamp order: the gateway received the request, Order Service accepted it, called Payment, Payment logged the inbound request and then logged a database connection timeout of its own, and Order Service logged the read timeout 3 seconds later.

**4. Confirm the root cause.** Search the payment service directly:

```
service: "payment-service" AND message: *connection*
```

`HikariPool-1 - Connection is not available, request timed out after 30000ms` — the connection pool is exhausted. So the payment service is not down; it cannot get database connections.

**5. Find why.** Filter on slow queries in the payment service and there is one query taking 20+ seconds, holding connections until the pool empties. Cross-checking the deployment timeline, a release two hours earlier added a query with no index on the filter column.

**6. Fix and verify.** Immediate mitigation was to add the index; the longer-term fix was a query rewrite plus a circuit breaker on the Order Service's payment call so the same failure degrades instead of cascading. After deploying, the same Kibana filter confirms the error rate back to baseline.

**The searches I actually use, worth listing:**

| Goal | Kibana query |
| --- | --- |
| One request end to end | `correlationId: "abc-123"` |
| Errors in a service | `service: "order-service" AND level: "ERROR"` |
| One user's activity | `userId: 4471 AND @timestamp: [now-1h TO now]` |
| Exception type frequency | `exception.class: "FeignException"` then a terms aggregation |
| Slow requests | `durationMs > 1000` |
| Correlate with a deploy | Filter by service and compare before and after the release timestamp |

**What makes this work — the setup side:**

- **Structured JSON logs**, not plain text, via `logstash-logback-encoder`, so fields are typed and aggregatable rather than parsed with fragile grok patterns.
- **Correlation id in the MDC**, cleared in a `finally` block because threads are pooled.
- **Meaningful fields** — userId, orderId, durationMs, outcome — logged as fields rather than embedded in a message string.
- **Never log secrets, tokens or PII**, with a Logstash filter stripping them as a backstop.
- **Kibana saved searches and dashboards** per service, so during an incident you are not composing queries from scratch.

**The limits of ELK, which I would state:** logs tell you *what* happened; they are less good at telling you *where* the time went. For that I go to **distributed tracing** — Zipkin or X-Ray — which shows the request as a waterfall of spans and points directly at the slow hop. In the example above, tracing would have identified the payment service in one click rather than three searches. The practical workflow is metrics to detect, tracing to localise, logs to diagnose.

@@@ ps-09 @@@

Interviewers ask this to gauge your seniority honestly and to see whether you inherited a codebase or created one. Either answer is fine — pretending you architected everything from scratch is what fails.

> "Both, in different parts. When I joined, the platform already existed — the microservices architecture, the gateway, the CI/CD pipeline and the ELK and monitoring stack were all in place, set up by the team over the previous two years. So I inherited established conventions rather than choosing them.
>
> What I built from the ground up was the **Notification Service**, which did not exist — notification logic was scattered across three services, each sending its own emails with duplicated templating code. I designed and built it as a new service: the domain model, the RabbitMQ consumers, the templating layer, the provider integration with a fallback provider, and the delivery-history persistence in MongoDB. Then I migrated the three existing services off their local email code.
>
> On the Order Service I worked within an existing codebase, which is a different skill — reading unfamiliar code, understanding the conventions, and making changes that fit rather than imposing my own style."

**Why this framing is strong:**

**It is honest and therefore credible.** Most developers on most teams inherit a codebase. Saying so and then pointing to the piece you *did* create is much more believable than claiming you designed the platform.

**It shows you can do both.** Greenfield work demonstrates design ability; brownfield work demonstrates something arguably harder — working inside constraints you did not choose, and reading code more than writing it.

**The migration detail is the strongest part.** Consolidating duplicated logic out of three services and migrating them across is real engineering with real risk. It invites good follow-ups: how did you migrate without downtime (run both paths in parallel behind a feature flag, compare outputs, then cut over), and how did you avoid losing notifications during the switch (the queue buffers, so the new consumer picks up from where the old path stopped).

**What to name as "pre-existing frameworks"**, since that is the literal question: Spring Boot with a shared parent POM and common starter modules for security, logging and error handling; the established package structure and layering conventions; the Jenkins pipeline and Dockerfile templates; the ELK, Prometheus and Grafana stack; and the code review and definition-of-done process. Being able to list the shared internal libraries specifically is a good detail, because every real team has them.

**If you are more junior**, this version is entirely respectable: "Everything was in place when I joined, so my first few months were about learning the conventions and delivering stories inside them. By the second quarter I was designing new endpoints and eventually a new module end to end." That describes a normal, healthy trajectory.

@@@ ps-10 @@@

Answer with the three layers — health, metrics, and logs and traces — plus what you actually alerted on, because "we used Grafana" is not an answer.

```mermaid
flowchart LR
  App["Spring Boot service"] --> Act["Actuator + Micrometer"]
  Act --> Prom["Prometheus scrapes /actuator/prometheus"]
  Prom --> Graf["Grafana dashboards"]
  Act --> ALB["ALB / ECS health checks on /actuator/health"]
  App --> FB["Filebeat"] --> ELK["ELK"]
  App --> Zip["Zipkin traces"]
  App --> CW["CloudWatch metrics and alarms"]
  Graf --> PD["PagerDuty / Slack"]
  CW --> PD
```

**1. Health — Spring Boot Actuator.** This is the foundation and it is one dependency. `/actuator/health` reports not just "the process is up" but whether its dependencies are reachable, because Actuator aggregates health indicators for the datasource, RabbitMQ, Redis and disk space automatically.

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,prometheus,loggers
  endpoint:
    health:
      show-details: when-authorized
      probes:
        enabled: true          # /health/liveness and /health/readiness
```

The important part is that this endpoint is **wired into the infrastructure**: the ALB target group health check and the ECS container health check both hit it, so an unhealthy instance is pulled out of rotation and replaced automatically. A health endpoint nobody polls is decoration.

The distinction between the two probes is worth stating: **liveness** answers "should this container be restarted?", **readiness** answers "should traffic be routed here?" A service that is starting up or has lost its database is not ready but should not be killed.

**2. Metrics — Micrometer to Prometheus to Grafana.** Actuator with the Prometheus registry exposes JVM and HTTP metrics automatically: request rate, latency percentiles, error counts by status, heap usage, GC pauses, thread states and HikariCP pool saturation.

We added **business metrics** too, which is the part that distinguishes real monitoring:

```java
@Service
@RequiredArgsConstructor
public class OrderService {
    private final MeterRegistry meterRegistry;

    public OrderDto place(CreateOrderRequest request, Long userId) {
        return meterRegistry.timer("orders.place").record(() -> {
            OrderDto order = doPlace(request, userId);
            meterRegistry.counter("orders.placed", "channel", request.channel()).increment();
            return order;
        });
    }
}
```

**Custom health indicators** for things Actuator cannot know about:

```java
@Component
@RequiredArgsConstructor
public class PaymentGatewayHealthIndicator implements HealthIndicator {
    private final PaymentClient client;

    @Override
    public Health health() {
        try {
            return client.ping()
                    ? Health.up().build()
                    : Health.down().withDetail("reason", "ping returned false").build();
        } catch (Exception e) {
            return Health.down(e).build();
        }
    }
}
```

**3. Logs and traces.** ELK for centralised structured logs with correlation ids, and Zipkin for distributed tracing so a slow request can be broken down span by span. On the AWS side, CloudWatch for infrastructure metrics, Lambda logs and ECS task events.

**What we alerted on** — this is the answer that separates monitoring from dashboards:

- **Error rate** — 5xx per minute above a threshold.
- **p95 and p99 latency**, never the average. An average of 200ms can hide 5% of users waiting eight seconds.
- **Health check failures and task restarts**, which catch crash loops.
- **Resource saturation** — CPU, memory, heap after GC, and **connection pool exhaustion**, which was the leading indicator for several of our incidents.
- **Queue depth and consumer lag**, the early warning for a stuck consumer, plus **dead letter queue depth**, because a DLQ nobody watches is where data goes to be forgotten.
- **Circuit breaker state transitions** — a breaker opening tells you exactly which dependency is unhealthy.
- **Business metrics** — a sudden drop in orders per minute. This is the one that catches problems infrastructure metrics miss entirely: everything green, but nobody can check out.

**The principle to close on:** monitoring exists so you find out before your customers do. The measure of whether it works is not how many dashboards you have but whether the last few incidents were detected by an alert or by a user complaint. And one Actuator endpoint worth knowing about for incidents: `/actuator/loggers` lets you raise a package's log level to DEBUG at runtime, without a redeploy, which is invaluable when you need more detail from production right now.
