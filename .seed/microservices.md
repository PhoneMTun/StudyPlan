@@@ ms-01 @@@

A **monolith** is one deployable unit containing all functionality, usually with one shared database. **Microservices** split the same functionality into small, independently deployable services, each owning its own data.

```mermaid
flowchart LR
  subgraph mono [Monolith]
    UI1["UI"] --> App["Single WAR/JAR: orders + payments + inventory + users"]
    App --> DB1[("One shared database")]
  end
  subgraph micro [Microservices]
    GW["API Gateway"] --> S1["Order Service"]
    GW --> S2["Payment Service"]
    GW --> S3["Inventory Service"]
    S1 --> D1[("Order DB")]
    S2 --> D2[("Payment DB")]
    S3 --> D3[("Inventory DB")]
  end
```

| | Monolith | Microservices |
| --- | --- | --- |
| Deployment | One unit, all or nothing | Independent per service |
| Database | Shared | One per service |
| Scaling | Scale the whole application | Scale only the service under load |
| Technology | One stack | Per-service choice |
| Team structure | One large team on one codebase | Small teams owning services |
| Communication | In-process method calls | Network: REST, gRPC, messaging |
| Transactions | Local ACID | Distributed: SAGA, eventual consistency |
| Failure impact | One bug can take down everything | Isolated, if you build in resilience |
| Testing | Simpler end to end | Unit is easy, integration is hard |
| Operational complexity | Low | **High** |

**Follow-up: advantages and disadvantages of each?**

**Monolith advantages:** simple to develop, test, debug and deploy at first; a single codebase with IDE-wide refactoring; local ACID transactions; no network latency between components; one thing to monitor. It is genuinely the right starting point for a small team or an unproven product.

**Monolith disadvantages:** the codebase grows until it is hard to reason about; a small change means redeploying and re-testing everything; you must scale the whole application even if only one feature is hot; you are locked into one technology stack and one framework version; a memory leak or infinite loop anywhere can take the whole process down; deployments become large, risky and infrequent; and large teams contend over the same code.

**Microservices advantages:** independent deployment enables real continuous delivery; targeted scaling saves money; fault isolation, so a failing recommendation service does not stop checkout; per-service technology choice; small autonomous teams with clear ownership; smaller, easier-to-understand codebases; and better alignment with the cloud, containers and Kubernetes.

**Microservices disadvantages:** substantial operational complexity — service discovery, gateways, config management, distributed tracing; **distributed transactions are hard**, so you trade ACID for SAGA and eventual consistency; network calls fail and add latency, so you need retries, timeouts and circuit breakers; debugging spans multiple services, which is why ELK and correlation ids stop being optional; data duplication and consistency management; integration testing is much harder; and higher infrastructure cost.

**The position I would state:** microservices trade *development* simplicity for *operational* complexity. They pay off at scale, with multiple teams and genuinely different scaling profiles. For a small team, a well-modularised monolith is usually the better engineering decision, and Martin Fowler's "monolith first" advice is sound — you cannot draw good service boundaries before you understand the domain, and a wrong boundary is far more expensive to fix in a distributed system.

@@@ ms-02 @@@

A cascading failure is when the failure of one service propagates through its callers until a large part of the system is down. The trigger is usually not a crash but **slowness**, which is more dangerous because health checks still pass.

**How it unfolds:**

```mermaid
flowchart LR
  Pay["Payment Service degrades: 200ms becomes 30s"] --> Ord["Order Service threads block waiting"]
  Ord --> Pool["Order thread pool exhausted"]
  Pool --> Unrelated["Order Service stops serving UNRELATED endpoints"]
  Unrelated --> GW["Gateway threads block on Order Service"]
  GW --> Down["Entire system unresponsive"]
```

The mechanism is **thread pool exhaustion**. Order Service has, say, 200 Tomcat threads. Payment calls now take 30 seconds instead of 200 ms, so each thread is tied up 150 times longer. Within seconds all 200 threads are parked waiting on payment, and Order Service can no longer answer requests that have nothing to do with payments. The gateway then fills up waiting on Order Service. One slow dependency has taken down the whole chain.

Retries make it worse: a failing service under load receives three times the traffic from retrying clients, which is a **retry storm** and can prevent recovery even after the root cause is fixed.

**How to prevent it:**

**1. Timeouts — the most important and most often missed.** A call with no timeout is an unbounded liability. Every network call must have a connect and read timeout set well below the caller's own SLA.

```java
@Bean
public RestTemplate restTemplate(RestTemplateBuilder builder) {
    return builder
            .setConnectTimeout(Duration.ofSeconds(2))
            .setReadTimeout(Duration.ofSeconds(3))
            .build();
}
```

**2. Circuit breaker** — stop calling a failing dependency and fail fast with a fallback.

```java
@CircuitBreaker(name = "payment", fallbackMethod = "paymentFallback")
@TimeLimiter(name = "payment")
public CompletableFuture<PaymentResult> charge(Order order) { }

private CompletableFuture<PaymentResult> paymentFallback(Order order, Throwable error) {
    return CompletableFuture.completedFuture(PaymentResult.queuedForRetry(order.id()));
}
```

**3. Bulkhead** — isolate resources per dependency, so exhausting the payment pool cannot starve inventory calls. This is the pattern that specifically breaks the thread-pool mechanism above.

```yaml
resilience4j:
  bulkhead:
    instances:
      payment:
        maxConcurrentCalls: 20      # payment can never consume more than 20
      inventory:
        maxConcurrentCalls: 20
```

**4. Retry with exponential backoff and jitter**, and a strict cap. Without jitter, all clients retry in synchronised waves.

```yaml
resilience4j:
  retry:
    instances:
      payment:
        maxAttempts: 3
        waitDuration: 500ms
        enableExponentialBackoff: true
        enableRandomizedWait: true
```

**5. Asynchronous messaging** — replacing a synchronous call with a RabbitMQ or Kafka message decouples the two services entirely. If payment is down, messages queue up and are processed on recovery; the order service never blocks. This is the strongest structural fix.

**6. Rate limiting and load shedding** at the gateway, so an overloaded system rejects excess traffic quickly rather than degrading for everyone.

**7. Graceful degradation** — serve cached or partial data. A product page without live stock numbers is better than no product page.

**8. Health checks and autoscaling** so unhealthy instances are replaced, plus proper readiness probes so traffic is not routed to a starting pod.

I would close with the observability point: you cannot fix what you cannot see, so distributed tracing and alerts on p99 latency (not just error rate) are what let you catch the slow-dependency case before it cascades.

@@@ ms-03 @@@

Fault tolerance is the ability to keep functioning, possibly in a degraded way, when a component fails. In a distributed system this is a requirement rather than a nice-to-have, because the network, dependencies and infrastructure will all fail eventually.

The mental model I use is that **every remote call is a potential failure**, so each one needs a defined behaviour when it fails.

**How to make a microservice fault tolerant:**

**1. Timeouts on every call.** Non-negotiable. An unbounded call turns a slow dependency into an outage.

**2. Retry with exponential backoff and jitter** — for *transient* failures only, and only for **idempotent** operations. Retrying a POST that charges a card is how you double-charge a customer.

```java
@Retry(name = "inventory")
@CircuitBreaker(name = "inventory", fallbackMethod = "fallback")
public StockLevel getStock(String sku) { }
```

**3. Circuit breaker** — fail fast when a dependency is clearly broken, and give it room to recover.

**4. Bulkhead** — isolate thread pools or semaphores per dependency so one cannot starve the others.

**5. Fallbacks and graceful degradation** — decide, per call, what "good enough" looks like: cached data, a default value, a queued retry, or a partial response.

```java
private StockLevel fallback(String sku, Throwable error) {
    return cache.get(sku).orElse(StockLevel.unknown(sku));   // stale beats nothing
}
```

**6. Asynchronous messaging** for anything that does not need an immediate answer. A durable queue absorbs downstream outages, and a **dead letter queue** captures messages that repeatedly fail so they are not lost.

**7. Idempotency** — design consumers so replaying a message or retrying a request is safe. Usually an idempotency key or a de-duplication table.

**8. Redundancy and health checks** — run multiple instances behind a load balancer across availability zones, with Actuator health endpoints driving the ELB or Kubernetes probes so unhealthy instances are removed automatically.

```yaml
management:
  endpoint:
    health:
      probes:
        enabled: true              # exposes /actuator/health/liveness and /readiness
```

**9. Rate limiting and load shedding** — protect yourself from traffic spikes and from misbehaving clients.

**10. Observability** — distributed tracing, structured logs with correlation ids, and alerts. You cannot make a system reliable that you cannot see into.

**11. Data resilience** — database replication with automated failover, backups, and multi-AZ deployment.

**The Resilience4j configuration I would show**, since it wires several of these together and is what we actually used after Hystrix went into maintenance:

```yaml
resilience4j:
  circuitbreaker:
    instances:
      inventory:
        slidingWindowSize: 20
        failureRateThreshold: 50
        waitDurationInOpenState: 30s
        slowCallDurationThreshold: 2s
  retry:
    instances:
      inventory:
        maxAttempts: 3
        enableExponentialBackoff: true
  bulkhead:
    instances:
      inventory:
        maxConcurrentCalls: 25
  timelimiter:
    instances:
      inventory:
        timeoutDuration: 3s
```

The annotation order matters and is worth mentioning: Retry wraps CircuitBreaker wraps RateLimiter wraps TimeLimiter wraps Bulkhead. So retries happen outside the breaker, which is what you want — the breaker counts the final outcome, not each attempt.

I would also mention **chaos engineering** as the way you verify any of this actually works: deliberately killing instances or injecting latency in a lower environment, because untested failure handling is usually broken failure handling.

@@@ ms-04 @@@

Two fundamental styles, and real systems use both.

```mermaid
flowchart LR
  subgraph sync [Synchronous]
    A["Order Service"] -->|"HTTP request, waits for response"| B["Payment Service"]
  end
  subgraph async [Asynchronous]
    C["Order Service"] -->|"publish event"| Broker["RabbitMQ / Kafka"]
    Broker --> D["Payment Service"]
    Broker --> E["Notification Service"]
    Broker --> F["Analytics Service"]
  end
```

**1. Synchronous — request/response.** The caller blocks until it gets an answer.

- **REST over HTTP** — the default. Simple, universal, debuggable with curl.
- **gRPC** — Protocol Buffers over HTTP/2. Much faster and strongly typed, good for internal high-volume service-to-service calls.
- **GraphQL** — one endpoint, client-specified queries; useful at the edge for aggregating.

```java
// REST via a declarative Feign client, with service discovery and a fallback
@FeignClient(name = "payment-service", fallback = PaymentClientFallback.class)
public interface PaymentClient {
    @PostMapping("/api/payments")
    PaymentResult charge(@RequestBody ChargeRequest request);
}
```

**2. Asynchronous — messaging.** The sender publishes and moves on.

- **Message queue (point-to-point)** — RabbitMQ, AWS SQS. One consumer processes each message; good for work distribution.
- **Publish/subscribe** — Kafka topics, RabbitMQ fanout exchanges, AWS SNS. Many consumers each get every event.
- **Event streaming** — Kafka, with retained, replayable logs.

```java
// Publish and continue; the caller does not wait
@Service
@RequiredArgsConstructor
public class OrderService {
    private final RabbitTemplate rabbitTemplate;

    public void place(Order order) {
        repository.save(order);
        rabbitTemplate.convertAndSend("order.exchange", "order.placed",
                new OrderPlacedEvent(order.getId(), order.getTotal()));
    }
}

@RabbitListener(queues = "payment.queue")
public void onOrderPlaced(OrderPlacedEvent event) {
    paymentService.charge(event.orderId(), event.total());
}
```

| | Synchronous | Asynchronous |
| --- | --- | --- |
| Coupling | Tighter — the callee must be up | **Loose** — the broker buffers |
| Latency | Caller waits, latencies add up | Immediate return |
| Failure handling | Needs circuit breakers and retries | Queue absorbs the outage |
| Consistency | Immediate | Eventual |
| Complexity | Simpler to reason about | Broker to operate, ordering and duplicates to handle |
| Debugging | Straightforward | Harder — needs tracing |
| Best for | Reads, and anything the user is waiting on | Writes, side effects, fan-out, long-running work |

**The other pieces that make either work**, worth naming:

- **Service discovery** — Eureka, Consul, or Kubernetes DNS, so services find each other by logical name instead of hard-coded hosts. This is what lets `http://payment-service/...` resolve to a healthy instance.
- **API Gateway** — the single entry point for external clients.
- **Service mesh** — Istio or Linkerd, moving retries, mTLS and tracing into a sidecar.

**How I would decide:** synchronous when the caller genuinely needs the answer to respond to a user — fetching an employee, validating a token. Asynchronous when the work is a side effect or can complete later — sending a confirmation email, updating analytics, decrementing inventory. In our project, checkout used a synchronous call for payment authorisation (the user is waiting on that answer) and published events for notifications, inventory and analytics, which meant a notification outage could never fail an order.

@@@ ms-05 @@@

Swagger, now standardised as **OpenAPI**, is a specification and tooling ecosystem for describing REST APIs. The specification is a machine-readable JSON or YAML document listing every endpoint, its parameters, request and response schemas, and status codes.

In Spring Boot I use **springdoc-openapi**, which generates the spec from the code:

```xml
<dependency>
    <groupId>org.springdoc</groupId>
    <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
    <version>2.6.0</version>
</dependency>
```

That alone gives you `/v3/api-docs` (the JSON spec) and `/swagger-ui.html` (an interactive browser UI). Annotations add detail:

```java
@RestController
@RequestMapping("/api/employees")
@Tag(name = "Employees", description = "Employee management operations")
public class EmployeeController {

    @Operation(summary = "Get an employee by id",
               description = "Returns a single employee, or 404 if not found")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Found",
                     content = @Content(schema = @Schema(implementation = EmployeeDto.class))),
        @ApiResponse(responseCode = "404", description = "Not found"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid token")
    })
    @GetMapping("/{id}")
    public ResponseEntity<EmployeeDto> getById(
            @Parameter(description = "Employee id", example = "42")
            @PathVariable Long id) {
        return ResponseEntity.ok(service.findById(id));
    }
}
```

```java
@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI api() {
        return new OpenAPI()
                .info(new Info().title("Employee Service API").version("v1"))
                .addSecurityItem(new SecurityRequirement().addList("bearerAuth"))
                .components(new Components().addSecuritySchemes("bearerAuth",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP)
                                .scheme("bearer").bearerFormat("JWT")));
    }
}
```

**What it actually helps with**, which is the part of the answer that matters:

1. **Interactive documentation** that cannot drift out of date, because it is generated from the code rather than written separately.
2. **"Try it out" in the browser** — the Swagger UI sends real requests, which is how front-end developers and QA explore an API without Postman.
3. **Client code generation.** `openapi-generator` produces typed clients from the spec, so the Angular team generates TypeScript services rather than hand-writing HTTP calls and DTO interfaces.
4. **Contract-first development.** Write the spec, share it, and let front end and back end build in parallel against an agreed contract, optionally with a mock server.
5. **Onboarding and discovery** — in a system with a dozen services, a browsable index of every endpoint is genuinely valuable.
6. **Testing and validation** — tools can assert that responses match the declared schema, and the spec can be imported into Postman.

**Two practical notes I would add.** First, secure or disable the UI in production; exposing a complete map of your API surface is unnecessary attack surface:

```yaml
springdoc:
  swagger-ui:
    enabled: false     # in the prod profile
```

Second, the naming: Swagger 2.0 was donated to the OpenAPI Initiative and became OpenAPI 3.x, so "Swagger" now usually refers to the tooling (Swagger UI, Swagger Editor, Codegen) while "OpenAPI" refers to the specification. Worth saying, because it shows the distinction is understood.

@@@ ms-06 @@@

Monitoring in a distributed system has three pillars — **metrics, logs and traces** — plus alerting on top. Answering with all three, rather than naming one tool, is what makes this a strong answer.

```mermaid
flowchart LR
  App["Spring Boot service"] --> Actuator["Spring Boot Actuator + Micrometer"]
  Actuator --> Metrics["Metrics: Prometheus / CloudWatch / Datadog"]
  App --> Logs["Structured JSON logs"]
  Logs --> ELK["ELK / CloudWatch Logs"]
  App --> Traces["Traces: Micrometer Tracing / OpenTelemetry"]
  Traces --> Zipkin["Zipkin / Jaeger / X-Ray"]
  Metrics --> Graf["Grafana dashboards"]
  ELK --> Kibana
  Metrics --> Alerts["Alertmanager / PagerDuty"]
```

**1. Health checks and metrics — Spring Boot Actuator.** This is the foundation, and it is one dependency.

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
<dependency>
    <groupId>io.micrometer</groupId>
    <artifactId>micrometer-registry-prometheus</artifactId>
</dependency>
```

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,prometheus
  endpoint:
    health:
      show-details: when-authorized
      probes:
        enabled: true          # /actuator/health/liveness and /readiness for Kubernetes
  metrics:
    tags:
      application: ${spring.application.name}
```

The endpoints that matter: `/actuator/health` (used by the ELB target group and Kubernetes probes, and it reports database and broker connectivity), `/actuator/metrics`, and `/actuator/prometheus` for scraping.

Custom business metrics via Micrometer:

```java
@Service
@RequiredArgsConstructor
public class OrderService {
    private final MeterRegistry meterRegistry;

    public void place(Order order) {
        meterRegistry.counter("orders.placed", "channel", order.channel()).increment();
        meterRegistry.timer("orders.processing").record(() -> process(order));
    }
}
```

**2. Centralised logging — ELK.** With many instances, `ssh` and `tail` is not an option. Logs must be shipped, structured as JSON, and searchable, with a **correlation id** so one user request can be followed across every service it touched.

**3. Distributed tracing.** Micrometer Tracing (formerly Spring Cloud Sleuth) with Zipkin, Jaeger or AWS X-Ray. It shows a waterfall of one request across services, which is the only practical way to answer "why did this endpoint take four seconds?" — it points at the specific downstream call.

**4. APM / infrastructure monitoring.** Datadog, New Relic or Dynatrace for JVM internals: heap usage, GC pauses, thread states, connection pool saturation, slow database queries. On AWS, CloudWatch for infrastructure metrics.

**5. Dashboards and alerts.** Grafana dashboards per service, and alerts routed to PagerDuty or Slack. What I alert on:

- Error rate above a threshold (5xx per minute).
- **p95/p99 latency**, not average — averages hide the problem.
- Health check failures and instance restarts.
- Resource saturation: CPU, memory, heap after GC, connection pool exhaustion.
- Queue depth and consumer lag, which is the early warning for a stuck consumer.
- Circuit breaker state transitions.
- Business metrics — a sudden drop in orders per minute detects problems that infrastructure metrics miss entirely.

**6. Uptime and synthetic checks** from outside, so you learn about an outage before your users report it.

**What I would say we actually used:** Actuator health endpoints wired into the ELB target group and Kubernetes probes, Micrometer publishing to Prometheus with Grafana dashboards, ELK for centralised logs with correlation ids, CloudWatch for AWS infrastructure and Lambda logs, and PagerDuty for on-call alerting. The principle I would state is that a metric nobody looks at is not monitoring — the value is in the alert that fires before a customer notices.

@@@ ms-07 @@@

A gateway is a single entry point in front of all services. It exists to stop cross-cutting concerns being duplicated in every service and to hide the internal topology from clients.

**What it does:** routing, authentication, rate limiting, load balancing, SSL termination, request and response transformation, response aggregation, logging with correlation ids, and circuit breaking.

**Why we need one:**

**1. Clients would otherwise need to know every service.** Without a gateway, the Angular app must hold the address of eight services, and any topology change breaks it. With a gateway, there is one base URL.

**2. Cross-cutting logic would be duplicated eight times.** JWT validation, CORS, rate limiting and request logging implemented in every service means eight places to fix a security bug. At the gateway it is one.

**3. Fewer client round trips.** A dashboard needing data from four services makes one gateway call instead of four, which matters a great deal on mobile networks.

**4. Internal services stay off the public internet.** They sit in private subnets, and only the gateway is exposed. That is a significant security boundary.

**5. Client-specific responses.** The Backend-for-Frontend pattern lets web and mobile get differently shaped payloads without changing the services.

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: employee-service
          uri: lb://employee-service          # lb: resolved via the service registry
          predicates:
            - Path=/api/employees/**
          filters:
            - name: CircuitBreaker
              args:
                name: employeeCb
                fallbackUri: forward:/fallback/employees
            - name: RequestRateLimiter
              args:
                redis-rate-limiter.replenishRate: 100
                redis-rate-limiter.burstCapacity: 200
      default-filters:
        - AddRequestHeader=X-Correlation-Id, ${random.uuid}
```

**Follow-up: is a gateway necessary?**

**No, not always** — and saying so is what makes the answer credible.

**You do not need one when:** you have two or three services; there is a single client type; the services are already behind a load balancer that handles TLS; or you are early in a project and the cost of another component to deploy, monitor and scale outweighs the benefit.

**You do need one when:** you have many services; multiple client types; auth and rate limiting must be consistent; internal services should not be publicly routable; or clients would otherwise make many round trips.

**The trade-offs to acknowledge:**

- It is **another network hop**, so it adds latency.
- It is a **potential single point of failure**, so it must run as multiple replicas behind a load balancer across availability zones.
- It can become a **deployment bottleneck** if every route change requires a gateway release.
- Business logic tends to creep into it, which turns it into a new monolith. I would keep it to routing and cross-cutting concerns only.

**Alternatives worth naming:** an ALB with path-based routing covers simple cases without a dedicated gateway; AWS API Gateway is the managed option; a **service mesh** like Istio handles service-to-service concerns (mTLS, retries, tracing) via sidecars, which is complementary — a mesh handles east-west traffic, a gateway handles north-south.

@@@ ms-08 @@@

The standard progression is four: **dev → test/QA → staging/UAT → production**. The exact set varies by organisation, and some add more.

| Environment | Purpose | Who uses it | Data |
| --- | --- | --- | --- |
| **Local** | A developer's machine | The developer | H2 or a Docker Compose stack |
| **Dev** | Integrated feature work; first deployed environment | Developers | Synthetic |
| **Test / QA / SIT** | Functional and integration testing | QA team | Synthetic, larger volume |
| **UAT / Staging / Pre-prod** | Business sign-off, performance testing; mirrors production | Business users, QA | Production-like, masked |
| **Prod** | Live traffic | Real users | Real |

Some organisations also have a **performance/load** environment and a **DR** environment in a second region.

**How it works with the pipeline**, which is the point of the question:

```mermaid
flowchart LR
  Local["Local: feature branch"] --> PR["Pull request + peer review"]
  PR --> Dev["Dev: auto-deploy on merge to develop"]
  Dev --> Test["Test/QA: automated regression suite"]
  Test --> UAT["UAT: business sign-off, manual approval gate"]
  UAT --> Prod["Prod: manual approval, blue-green deploy"]
```

The promotion rule I would state clearly: **the same artifact is promoted through every environment.** We build the Docker image once, tag it with the commit SHA, and push that identical image to dev, test, UAT and prod. Only the configuration differs, injected per environment. Rebuilding per environment means what you tested is not what you shipped.

Configuration is handled with Spring profiles plus externalised secrets:

```yaml
spring:
  profiles:
    active: ${SPRING_PROFILES_ACTIVE:dev}   # set by the ECS task definition or K8s deployment
```

```
application.yml            # shared defaults
application-dev.yml
application-test.yml
application-uat.yml
application-prod.yml       # ddl-auto: validate, logging WARN, real endpoints
```

Secrets never live in these files. They come from AWS Secrets Manager or Parameter Store, resolved at startup using the task's IAM role.

**The differences between lower environments and production** worth mentioning: production has multi-AZ redundancy and autoscaling, stricter access control (developers typically have read-only or no direct access), real monitoring and alerting, masked or synthetic data in lower environments for compliance, and a manual approval gate before deployment. Lower environments are usually smaller and cheaper, and may be shut down outside working hours to save cost.

**What I would say about our setup:** four environments, dev deployed automatically on merge, test and UAT gated by the automated regression suite and business sign-off respectively, and production deployed with blue-green so we always had an instant rollback path.

@@@ ms-09 @@@

The pipeline, end to end:

```mermaid
flowchart LR
  IDE["IntelliJ: feature branch"] --> Git["GitHub: push, PR, peer review"]
  Git -->|"merge triggers webhook"| CI["Jenkins / GitHub Actions"]
  CI --> Build["mvn clean package: compile, unit tests, JaCoCo, SonarQube"]
  Build --> Image["docker build, tag with commit SHA"]
  Image --> Registry["Docker Hub / AWS ECR"]
  Registry --> Deploy["kubectl apply / ECS update-service"]
  Deploy --> K8s["Kubernetes / EKS / ECS on EC2"]
  K8s --> Health["Readiness probe on /actuator/health"]
  Health --> Live["Traffic shifted; old version drained"]
```

**Walking through it:**

**1. Develop locally** in IntelliJ on a feature branch, running unit tests and a local Docker Compose stack (the service plus MySQL and RabbitMQ).

**2. Push and open a pull request** on GitHub. The PR runs the build and tests, and needs one or two peer approvals before it can merge.

**3. Merge triggers the pipeline** via a webhook. Merging to `develop` deploys to dev; merging to `main` starts the path to production.

**4. Build and test.** `mvn clean package` compiles, runs unit and integration tests, produces the JAR, generates the JaCoCo coverage report and runs the SonarQube quality gate. A failed gate fails the build.

**5. Containerise.** A multi-stage Dockerfile keeps the runtime image small:

```dockerfile
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn dependency:go-offline           # cached layer
COPY src ./src
RUN mvn clean package -DskipTests

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]
```

**6. Push the image** to Docker Hub or, for us on AWS, **ECR**, tagged with the commit SHA rather than `latest` so every deployment is traceable and reproducible.

**7. Deploy.** For Kubernetes, `kubectl set image` or a Helm upgrade; the Deployment performs a rolling update. For ECS, `aws ecs update-service` with a new task definition revision.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: employee-service
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0            # zero downtime
  template:
    spec:
      containers:
        - name: employee-service
          image: 123456789.dkr.ecr.us-east-1.amazonaws.com/employee-service:a1b2c3d
          env:
            - name: SPRING_PROFILES_ACTIVE
              value: prod
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
          resources:
            requests: { memory: "512Mi", cpu: "250m" }
            limits:   { memory: "1Gi",   cpu: "500m" }
```

**8. Verify.** The readiness probe must pass before traffic is routed, so a broken build never receives requests. Smoke tests run against the deployed environment, and we watch the Grafana dashboard and error rate for the first few minutes.

**9. Promote** the same image through test and UAT, with a manual approval gate before production.

**The details worth volunteering**, because they are what a senior interviewer listens for: one image built once and promoted (never rebuilt per environment), tagged by commit SHA, configuration injected via environment variables and secrets from Secrets Manager, `maxUnavailable: 0` for zero-downtime rolling updates, and an instant rollback path — `kubectl rollout undo` or redeploying the previous task definition — which is the first thing you do when production breaks.

@@@ ms-10 @@@

Jenkins is an open-source automation server used to build the CI/CD pipeline. It watches the repository, builds and tests on every change, and automates deployment.

**Why Jenkins specifically:** it is self-hosted, so it can reach internal resources; it has an enormous plugin ecosystem (Git, Maven, Docker, Kubernetes, SonarQube, Slack, AWS); pipelines are defined as code in a `Jenkinsfile` committed alongside the application; and it supports distributed builds across agents.

**Key concepts:** a **job/pipeline** is an automated process; **stages** and **steps** structure it; **agents/nodes** execute it; **triggers** start it; **credentials** are managed centrally rather than in scripts; and **Blue Ocean** is the modern pipeline UI.

A representative declarative `Jenkinsfile`:

```groovy
pipeline {
    agent { label 'docker' }

    environment {
        AWS_REGION = 'us-east-1'
        ECR_REPO   = '123456789.dkr.ecr.us-east-1.amazonaws.com/employee-service'
        IMAGE_TAG  = "${env.GIT_COMMIT.take(7)}"
    }

    triggers {
        githubPush()                       // webhook on push/merge
    }

    stages {
        stage('Checkout') {
            steps { checkout scm }
        }

        stage('Build & Unit Test') {
            steps { sh 'mvn -B clean package' }
            post {
                always {
                    junit 'target/surefire-reports/*.xml'
                    jacoco execPattern: 'target/jacoco.exec'
                }
            }
        }

        stage('Code Quality') {
            steps {
                withSonarQubeEnv('sonarqube') { sh 'mvn sonar:sonar' }
                timeout(time: 10, unit: 'MINUTES') {
                    waitForQualityGate abortPipeline: true    // fail the build on a gate breach
                }
            }
        }

        stage('Docker Build & Push') {
            steps {
                sh """
                    aws ecr get-login-password --region ${AWS_REGION} \
                      | docker login --username AWS --password-stdin ${ECR_REPO}
                    docker build -t ${ECR_REPO}:${IMAGE_TAG} .
                    docker push ${ECR_REPO}:${IMAGE_TAG}
                """
            }
        }

        stage('Deploy to Dev') {
            when { branch 'develop' }
            steps { sh "kubectl set image deployment/employee-service app=${ECR_REPO}:${IMAGE_TAG} -n dev" }
        }

        stage('Deploy to Prod') {
            when { branch 'main' }
            steps {
                input message: 'Deploy to production?', ok: 'Deploy'   // manual approval gate
                sh "kubectl set image deployment/employee-service app=${ECR_REPO}:${IMAGE_TAG} -n prod"
                sh "kubectl rollout status deployment/employee-service -n prod --timeout=5m"
            }
        }
    }

    post {
        success { slackSend color: 'good',   message: "Deployed ${IMAGE_TAG} to production" }
        failure { slackSend color: 'danger', message: "Build failed: ${env.BUILD_URL}" }
    }
}
```

**The points I would emphasise:**

- **Pipeline as code.** The `Jenkinsfile` lives in the repository, so the pipeline is versioned, reviewed and changed through pull requests like any other code.
- **Credentials** come from Jenkins' credential store or an IAM role on the agent, never hard-coded.
- **Quality gates fail the build**, so coverage regressions and new code smells block the merge rather than being reported and ignored.
- **A manual approval gate** before production, which is what most regulated environments require.
- **`kubectl rollout status`** so the pipeline actually waits and fails if the deployment does not become healthy.

**Jenkins versus the alternatives**, worth a sentence because it shows awareness: GitHub Actions and GitLab CI are cloud-native, need no server to maintain, and are what I would choose for a greenfield project; Jenkins wins when you need self-hosting, internal network access, or have heavily customised plugins. Many teams — including ones I have worked with — run both, with Actions for PR validation and Jenkins for deployment.

@@@ ms-11 @@@

Candidates get asked to **draw** this, so the answer needs to be a diagram plus a walkthrough. This is my reference architecture.

```mermaid
flowchart TD
  Client["Angular / React SPA · Mobile"] --> CF["CloudFront CDN"]
  CF --> ALB["AWS ALB · TLS termination"]
  ALB --> GW["API Gateway · Spring Cloud Gateway"]

  GW --> Auth["Auth Service · JWT issue and validate"]
  GW --> Emp["Employee Service"]
  GW --> Ord["Order Service"]
  GW --> Pay["Payment Service"]
  GW --> Notif["Notification Service"]

  Auth --> AuthDB[("PostgreSQL · users and roles")]
  Emp --> EmpDB[("MySQL · employees")]
  Ord --> OrdDB[("MySQL · orders")]
  Pay --> PayDB[("PostgreSQL · payments")]
  Notif --> Mongo[("MongoDB · templates and history")]

  Ord -->|"publish OrderPlaced"| MQ["RabbitMQ / Kafka"]
  MQ --> Pay
  MQ --> Notif
  MQ --> Analytics["Analytics Service"]
  MQ --> DLQ["Dead Letter Queue"]

  Registry["Eureka · Service Registry"] --- GW
  Registry --- Emp
  Registry --- Ord
  Registry --- Pay

  Config["Config Server / AWS Secrets Manager"] --- Emp
  Config --- Ord
  Config --- Pay

  Redis[("Redis · cache and token blocklist")] --- Emp
  Redis --- Auth

  Emp --> Logs["Filebeat"]
  Ord --> Logs
  Logs --> ELK["Logstash · Elasticsearch · Kibana"]

  Emp --> Metrics["Actuator / Micrometer"]
  Metrics --> Prom["Prometheus · Grafana"]
  Emp --> Trace["Zipkin · distributed tracing"]
```

**How I would talk through it, layer by layer:**

**Edge.** The SPA is served from S3 through CloudFront. API traffic hits an ALB that terminates TLS and forwards to the gateway.

**Gateway.** Spring Cloud Gateway is the single entry point. It validates the JWT once, applies rate limiting, adds a correlation id to every request, and routes by path to the right service using the registry for load-balanced discovery. It also holds circuit breakers with fallback routes.

**Business services.** Each is an independently deployable Spring Boot application in a Docker container, owning its own database — **no service reads another service's tables**, which is the rule that makes independent deployment possible. Each runs multiple replicas across availability zones.

**Data.** Polyglot persistence: MySQL and PostgreSQL for transactional data, MongoDB for document-shaped data, Redis for caching and the token blocklist.

**Messaging.** Synchronous REST for anything the user waits on; RabbitMQ or Kafka events for side effects. Order Service publishes `OrderPlaced`, and Payment, Notification and Analytics consume it independently. A dead letter queue captures repeatedly failing messages.

**Cross-cutting infrastructure.** Eureka for service discovery, Config Server plus Secrets Manager for configuration, ELK for centralised logging, Prometheus and Grafana for metrics, Zipkin for tracing.

**The design decisions I would call out**, since they are what an interviewer probes:

- **Database per service** — the defining constraint. It is what forces SAGA instead of distributed ACID transactions, and it is the trade-off you accept for autonomy.
- **JWT validated at the gateway**, so downstream services trust the propagated identity and do not each re-implement auth.
- **Events for anything not on the critical path**, so a notification outage cannot fail an order.
- **Correlation id from the gateway inward**, which is what makes ELK usable for debugging.
- **Stateless services**, so any instance can serve any request and scaling is horizontal.

If asked to simplify, the minimum viable version is: client → gateway → services, each with its own database, plus a message broker, a registry and centralised logging. Those six pieces are the ones worth drawing first.

@@@ ms-12 @@@

Debugging a distributed system is different from debugging a monolith, because a single user request touches several services and there is no one stack trace. The workflow I follow:

**1. Start from the symptom and the correlation id.** Every request gets a correlation id at the gateway, propagated in a header to every downstream call and included in every log line. With that id I can retrieve the complete story of one request across all services in Kibana:

```
correlationId: "a1b2c3d4" AND level: ERROR
```

Without correlation ids this step is essentially impossible, which is why they are the first thing I would set up.

```java
@Component
public class CorrelationIdFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String id = Optional.ofNullable(request.getHeader("X-Correlation-Id"))
                            .orElse(UUID.randomUUID().toString());
        MDC.put("correlationId", id);      // appears in every log line via the log pattern
        try {
            response.setHeader("X-Correlation-Id", id);
            chain.doFilter(request, response);
        } finally {
            MDC.remove();                   // essential: threads are pooled
        }
    }
}
```

**2. Use distributed tracing to find *where*.** Zipkin, Jaeger or X-Ray shows a waterfall of the request across services with timings per span. This immediately answers "which service is slow" and "which call failed", which log searching alone does not.

**3. Check health and metrics.** `/actuator/health` for each service, then Grafana for error rate, p99 latency, JVM heap, GC pauses, thread pool and connection pool saturation, and queue depth. A pattern here usually identifies the failing component in seconds.

**4. Narrow down what changed.** Most incidents follow a change. I check recent deployments, configuration changes, and feature flags. If a deployment correlates with the onset, rolling back is the fastest mitigation, and diagnosis can continue afterwards.

**5. Check the usual suspects, in order:**

- **The dependency, not the service.** A slow database query, an exhausted HikariCP pool, or a downstream service degrading.
- **Circuit breaker state** — `/actuator/metrics/resilience4j.circuitbreaker.state`. An open breaker tells you which dependency is unhealthy.
- **Message queue** — depth and consumer lag. A growing queue means a stuck or crashed consumer; check the DLQ for the poison message.
- **Configuration drift** between environments, which is the classic "works in test, fails in prod".
- **Resource limits** — container OOM kills, CPU throttling.

**6. Reproduce in a lower environment.** With the correlation id I have the exact request payload from the logs, so I can replay it against dev, where I can attach a debugger and add logging freely.

**7. Isolate the service.** Because services are independently deployable, I can run just the failing one locally against mocked or stubbed dependencies (WireMock for HTTP), or use Testcontainers to reproduce the data conditions.

**8. Increase log level temporarily** — Actuator's `/actuator/loggers` endpoint changes a logger's level at runtime without a redeploy, which is invaluable in production:

```bash
curl -X POST http://service/actuator/loggers/com.example.payment \
     -H 'Content-Type: application/json' -d '{"configuredLevel":"DEBUG"}'
```

**9. Remote debugging** as a last resort, and only in a lower environment — never production, since a breakpoint pauses a thread serving real users:

```bash
java -agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005 -jar app.jar
```

**10. For the deeper JVM problems:** a thread dump (`jstack`) to find deadlocks or blocked threads, a heap dump (`jmap`) analysed in Eclipse MAT for memory leaks, and GC logs for pause problems.

**The principle I would state:** in a distributed system, observability is a design requirement, not an afterthought. Correlation ids, structured JSON logs, tracing and metrics have to be built in from the start — if you wait until an incident to add them, you are debugging blind. The order I work in is always logs and traces first to localise the failure, then metrics to understand the scope, then reproduction in a lower environment to fix it.

@@@ ms-13 @@@

Several mechanisms, at different levels.

**1. `@Async` for fire-and-forget work within a service.** The simplest option, backed by a thread pool.

```java
@Configuration
@EnableAsync
public class AsyncConfig {

    @Bean("taskExecutor")
    public Executor taskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(4);
        executor.setMaxPoolSize(16);
        executor.setQueueCapacity(100);                    // bounded: backpressure, not OOM
        executor.setThreadNamePrefix("async-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        return executor;
    }
}

@Service
public class NotificationService {

    @Async("taskExecutor")
    public void sendWelcomeEmail(String address) {         // returns immediately
        emailClient.send(address, template);
    }

    @Async("taskExecutor")
    public CompletableFuture<Report> buildReport(Long id) {  // when you need the result later
        return CompletableFuture.completedFuture(generate(id));
    }
}
```

Two caveats that are worth stating because they trip people up: `@Async` is proxy-based, so **calling an `@Async` method from within the same class does nothing**; and the return type must be `void`, `Future` or `CompletableFuture`.

**2. `CompletableFuture` to parallelise calls the user is waiting on.** This is how you stop latencies adding up when an endpoint aggregates several services:

```java
public DashboardDto build(Long userId) {
    var employee  = CompletableFuture.supplyAsync(() -> employeeClient.get(userId), executor);
    var orders    = CompletableFuture.supplyAsync(() -> orderClient.recent(userId), executor);
    var inventory = CompletableFuture.supplyAsync(() -> inventoryClient.summary(), executor);

    return CompletableFuture.allOf(employee, orders, inventory)
            .thenApply(ignored -> new DashboardDto(employee.join(), orders.join(), inventory.join()))
            .orTimeout(3, TimeUnit.SECONDS)
            .exceptionally(error -> DashboardDto.partial())
            .join();
}
```

Three sequential 300 ms calls take 900 ms; in parallel they take 300 ms.

**3. Message queues — the right answer for cross-service async.** This is what "async in a web application" usually means in a microservices context. The producer publishes and returns; the consumer processes independently.

```java
@Service
@RequiredArgsConstructor
public class OrderService {
    private final RabbitTemplate rabbitTemplate;

    @Transactional
    public OrderDto place(CreateOrderRequest request) {
        Order order = repository.save(Order.from(request));
        rabbitTemplate.convertAndSend("order.exchange", "order.placed",
                new OrderPlacedEvent(order.getId()));
        return OrderDto.from(order);            // responds immediately; email, invoice and
    }                                            // analytics happen asynchronously
}

@RabbitListener(queues = "notification.queue")
public void onOrderPlaced(OrderPlacedEvent event) {
    notificationService.sendConfirmation(event.orderId());
}
```

The advantages over `@Async`: the work survives a restart because the queue is durable, it is retried automatically, failures land in a dead letter queue, and consumers scale independently of producers.

**4. Async HTTP handling at the servlet layer** — returning `Callable`, `DeferredResult` or `CompletableFuture` from a controller releases the container thread while the work proceeds:

```java
@GetMapping("/{id}")
public CompletableFuture<EmployeeDto> get(@PathVariable Long id) {
    return CompletableFuture.supplyAsync(() -> service.findById(id));
}
```

**5. Spring WebFlux** for a fully reactive, non-blocking stack — appropriate for high-concurrency I/O-bound services, though it requires the whole chain including the database driver to be reactive.

**6. The long-running-job pattern** for work that cannot complete inside a request. Accept the request, return `202 Accepted` with a status URL, process in the background, and let the client poll or receive a webhook:

```java
@PostMapping("/reports")
public ResponseEntity<Void> requestReport(@RequestBody ReportRequest request) {
    String jobId = jobService.enqueue(request);
    return ResponseEntity.accepted()
            .location(URI.create("/api/reports/status/" + jobId))
            .build();
}
```

**7. Scheduled work** with `@Scheduled`, or AWS Lambda on a CloudWatch cron for anything that should not occupy an application instance.

**How I choose:** `CompletableFuture` to parallelise calls inside one request; `@Async` for a lightweight in-process side effect where losing it on restart is acceptable; a **message queue** whenever the work must not be lost, needs retries, or crosses a service boundary — which in practice is most of the time.

@@@ ms-14 @@@

RabbitMQ is an open-source **message broker** implementing AMQP. It sits between services, accepting messages from producers and routing them to queues where consumers pick them up.

**What it helps achieve:**

**1. Decoupling.** The producer does not know who consumes, or how many consumers there are. Order Service publishes `OrderPlaced`; Payment, Notification and Analytics each consume it. Adding a fourth consumer requires no change to Order Service.

**2. Asynchronous processing and better response times.** The API responds as soon as the message is published, instead of waiting for email delivery and invoice generation.

**3. Resilience through buffering.** If the notification service is down, messages accumulate in a durable queue and are processed on recovery. Nothing is lost, and the producer is unaffected — this is the single biggest operational benefit.

**4. Load levelling.** A traffic spike fills the queue rather than overwhelming consumers, which process at their own sustainable rate.

**5. Work distribution.** Multiple consumers on one queue share the load in a competing-consumers pattern, with round-robin delivery and prefetch control.

**6. Guaranteed delivery.** Durable queues, persistent messages, publisher confirms and consumer acknowledgements together mean a message is not lost if the broker or a consumer restarts.

**7. Retries and dead lettering.** Failed messages can be retried with a delay and eventually routed to a dead letter queue for inspection instead of being dropped or blocking the queue.

A working Spring AMQP example:

```java
@Configuration
public class RabbitConfig {

    @Bean TopicExchange orderExchange() { return new TopicExchange("order.exchange"); }

    @Bean
    Queue notificationQueue() {
        return QueueBuilder.durable("notification.queue")           // survives a broker restart
                .withArgument("x-dead-letter-exchange", "dlx.exchange")
                .withArgument("x-dead-letter-routing-key", "notification.failed")
                .build();
    }

    @Bean
    Binding notificationBinding(Queue notificationQueue, TopicExchange orderExchange) {
        return BindingBuilder.bind(notificationQueue).to(orderExchange).with("order.placed");
    }

    @Bean
    Jackson2JsonMessageConverter converter() { return new Jackson2JsonMessageConverter(); }
}
```

```java
// Producer
rabbitTemplate.convertAndSend("order.exchange", "order.placed", new OrderPlacedEvent(orderId));

// Consumer
@RabbitListener(queues = "notification.queue")
public void handle(OrderPlacedEvent event) {
    notificationService.sendConfirmation(event.orderId());   // an exception here triggers
}                                                            // retry, then dead lettering
```

**RabbitMQ versus Kafka**, since it is the inevitable follow-up:

| | RabbitMQ | Kafka |
| --- | --- | --- |
| Model | Message broker, smart routing | Distributed log, dumb pipe |
| Message retention | Deleted after acknowledgement | **Retained** for a configured period; replayable |
| Routing | Rich: direct, topic, fanout, headers | By topic and partition only |
| Throughput | High (tens of thousands/sec) | **Very high** (millions/sec) |
| Ordering | Per queue | Per partition |
| Best for | Task queues, complex routing, request/reply, per-message retry | Event streaming, analytics, event sourcing, replay |

The short version: RabbitMQ when you need flexible routing and per-message handling of discrete tasks; Kafka when you need high-volume streams and the ability to replay history.

@@@ ms-15 @@@

```mermaid
flowchart LR
  P["Producer"] -->|"publish with a routing key"| E["Exchange"]
  E -->|"binding: order.placed"| Q1["Queue: payment.queue"]
  E -->|"binding: order.*"| Q2["Queue: notification.queue"]
  E -->|"binding: #"| Q3["Queue: analytics.queue"]
  Q1 --> C1["Consumer: Payment Service"]
  Q2 --> C2["Consumer: Notification Service"]
  Q3 --> C3["Consumer: Analytics Service"]
  E -.->|"no matching binding"| Drop["message dropped, or to the alternate exchange"]
```

| Component | Role |
| --- | --- |
| **Producer** | The application that publishes a message. It publishes to an *exchange*, never directly to a queue |
| **Exchange** | Receives messages and routes them to queues based on the routing key and the exchange type. Holds nothing |
| **Queue** | A durable, ordered buffer that stores messages until a consumer acknowledges them. This is where messages actually live |
| **Binding** | The rule connecting an exchange to a queue, with a routing key or pattern. Without a binding, messages are discarded |
| **Routing key** | A label on the message that the exchange matches against bindings, e.g. `order.placed` |
| **Consumer** | The application that receives and acknowledges messages |
| **Connection** | A TCP connection between an application and the broker |
| **Channel** | A lightweight virtual connection multiplexed over one TCP connection. Publishing and consuming happen on channels, so you do not open a TCP connection per thread |
| **Virtual host (vhost)** | A logical namespace isolating exchanges, queues and permissions — used to separate environments or tenants on one broker |
| **Broker** | The RabbitMQ server itself; multiple brokers form a cluster |
| **Acknowledgement (ack/nack)** | The consumer's confirmation. Until acked, the message stays in the queue and is redelivered if the consumer dies |
| **Prefetch (QoS)** | How many unacknowledged messages one consumer may hold — the main lever for fair load distribution |
| **Dead Letter Exchange** | Where rejected, expired or over-retried messages are routed |

**The detail that matters most conceptually:** a producer **never publishes to a queue**, it publishes to an exchange. The exchange plus bindings decide the destination. That indirection is what allows one published event to reach three services, or none, without the producer knowing anything about them.

**The details that matter most operationally:**

**Acknowledgement mode.** With `autoAck` the broker deletes the message on delivery, so a consumer crash mid-processing loses it. With manual ack, the message is only removed after successful processing:

```java
@RabbitListener(queues = "payment.queue", ackMode = "MANUAL")
public void handle(OrderPlacedEvent event, Channel channel,
                   @Header(AmqpHeaders.DELIVERY_TAG) long tag) throws IOException {
    try {
        paymentService.charge(event);
        channel.basicAck(tag, false);
    } catch (TransientException e) {
        channel.basicNack(tag, false, true);    // requeue and retry
    } catch (PermanentException e) {
        channel.basicNack(tag, false, false);   // do not requeue: goes to the DLX
    }
}
```

**Prefetch.** The default of unlimited means one fast consumer grabs the whole queue while others idle. Setting `prefetch: 1` gives genuine round-robin distribution:

```yaml
spring:
  rabbitmq:
    listener:
      simple:
        prefetch: 10
        acknowledge-mode: manual
        retry:
          enabled: true
          max-attempts: 3
```

**Durability has three independent parts**, and all three are needed to survive a broker restart: the queue must be declared `durable`, the message must be published as `persistent`, and the publisher should use **publisher confirms** to know the broker accepted it.

@@@ ms-16 @@@

There are four exchange types, and the choice determines the routing behaviour.

```mermaid
flowchart TD
  subgraph direct [Direct: exact routing key match]
    DE["Exchange"] -->|"key = error"| DQ1["error.queue"]
    DE -->|"key = info"| DQ2["info.queue"]
  end
  subgraph topic [Topic: pattern match]
    TE["Exchange"] -->|"order.*"| TQ1["order.queue"]
    TE -->|"*.critical"| TQ2["alert.queue"]
    TE -->|"#"| TQ3["audit.queue"]
  end
  subgraph fanout [Fanout: routing key ignored]
    FE["Exchange"] --> FQ1["queue A"]
    FE --> FQ2["queue B"]
    FE --> FQ3["queue C"]
  end
  subgraph headers [Headers: match on header attributes]
    HE["Exchange"] -->|"format=pdf, type=report"| HQ1["pdf.queue"]
  end
```

**1. Direct exchange** — delivers to queues whose binding key **exactly equals** the message's routing key. Use it for point-to-point routing by a known key.

```java
@Bean DirectExchange direct() { return new DirectExchange("log.direct"); }

@Bean
Binding errorBinding(Queue errorQueue, DirectExchange direct) {
    return BindingBuilder.bind(errorQueue).to(direct).with("error");   // only "error"
}
```

The default exchange (`""`) is a direct exchange with an implicit binding to every queue by its name, which is why `convertAndSend("my.queue", payload)` appears to publish straight to a queue.

**2. Topic exchange** — matches the routing key against a **pattern**, using dot-separated words with two wildcards:

- `*` matches **exactly one** word.
- `#` matches **zero or more** words.

```
Routing key: order.us.placed

Binding order.*.placed   -> matches
Binding order.#          -> matches
Binding order.*          -> does NOT match (needs exactly one word after "order")
Binding #                -> matches everything
```

This is the most flexible type and the one I use most, because it lets a consumer subscribe to a slice of an event stream — `order.#` for everything about orders, `*.*.failed` for all failures.

**3. Fanout exchange** — **ignores the routing key entirely** and broadcasts to every bound queue. This is publish/subscribe: use it when several services all need the same event.

```java
@Bean FanoutExchange fanout() { return new FanoutExchange("order.fanout"); }
// Payment, Notification and Analytics queues all bind; each gets a copy of every message
```

It is also the fastest, since there is no routing to evaluate.

**4. Headers exchange** — routes on **message header attributes** instead of the routing key, with `x-match` set to `all` (every header must match) or `any` (one is enough).

```java
@Bean
Binding headerBinding(Queue pdfQueue, HeadersExchange exchange) {
    return BindingBuilder.bind(pdfQueue).to(exchange)
            .whereAll(Map.of("format", "pdf", "type", "report")).match();
}
```

It is rarely used, because a topic exchange covers most cases more simply. It is worth reaching for when routing depends on several independent attributes that do not compose naturally into one hierarchical key.

| Type | Routes by | Use for |
| --- | --- | --- |
| **Direct** | Exact key match | Point-to-point by a known key |
| **Topic** | Wildcard pattern | Selective subscription to an event hierarchy — the general workhorse |
| **Fanout** | Nothing; broadcasts | Publish/subscribe where everyone needs everything |
| **Headers** | Header attributes | Multi-attribute routing |

Two extras worth mentioning: a **dead letter exchange** is not a fifth type — it is an ordinary exchange designated to receive failed messages. And if a message matches no binding it is silently dropped, unless you configure an **alternate exchange** to catch unroutable messages, which is a useful safety net in production.

@@@ ms-17 @@@

A **dead letter exchange** is an ordinary exchange nominated to receive messages that a queue could not deliver successfully. Messages routed there land in a **dead letter queue (DLQ)** for inspection, alerting or replay.

**A message is dead lettered when:**

1. It is **rejected** with `basicNack` or `basicReject` and `requeue=false`.
2. Its **TTL expires** (`x-message-ttl` on the queue, or per message).
3. The queue **exceeds its length limit** (`x-max-length`), which drops the oldest messages.
4. It exceeds the delivery limit on a quorum queue.

```mermaid
flowchart LR
  P["Producer"] --> E["order.exchange"]
  E --> Q["payment.queue<br/>x-dead-letter-exchange: dlx.exchange"]
  Q --> C["Consumer"]
  C -->|"success: basicAck"| Done["message removed"]
  C -->|"nack requeue=false, TTL expiry, or queue full"| DLX["dlx.exchange"]
  DLX --> DLQ["payment.dlq"]
  DLQ --> Ops["Alert, inspect, fix, replay"]
```

```java
@Configuration
public class DlqConfig {

    @Bean DirectExchange dlx() { return new DirectExchange("dlx.exchange"); }

    @Bean Queue paymentDlq() { return QueueBuilder.durable("payment.dlq").build(); }

    @Bean
    Binding dlqBinding() {
        return BindingBuilder.bind(paymentDlq()).to(dlx()).with("payment.failed");
    }

    @Bean
    Queue paymentQueue() {
        return QueueBuilder.durable("payment.queue")
                .withArgument("x-dead-letter-exchange", "dlx.exchange")
                .withArgument("x-dead-letter-routing-key", "payment.failed")
                .withArgument("x-message-ttl", 60_000)          // optional
                .build();
    }
}
```

**The problem it solves — the poison message.** Suppose a message has a malformed payload that always throws. Without a DLX, the consumer nacks with `requeue=true`, the broker redelivers it, it fails again, and you have an infinite loop that burns CPU and, worse, **blocks the queue** so valid messages behind it are never processed. A single bad message takes down the consumer.

With a DLX, the message is retried a bounded number of times, then set aside so the queue keeps flowing:

```java
@RabbitListener(queues = "payment.queue", ackMode = "MANUAL")
public void handle(OrderPlacedEvent event, Channel channel,
                   @Header(AmqpHeaders.DELIVERY_TAG) long tag,
                   @Header(name = "x-death", required = false) List<Map<String, ?>> deaths)
        throws IOException {
    long attempts = deaths == null ? 0 : (Long) deaths.get(0).get("count");
    try {
        paymentService.charge(event);
        channel.basicAck(tag, false);
    } catch (TransientException e) {
        if (attempts < 3) {
            channel.basicNack(tag, false, true);     // retry
        } else {
            log.error("giving up on {} after {} attempts", event, attempts, e);
            channel.basicNack(tag, false, false);    // to the DLX
        }
    } catch (ValidationException e) {
        channel.basicNack(tag, false, false);        // never retryable: straight to the DLX
    }
}
```

Note the `x-death` header, which RabbitMQ adds when dead lettering. It records the reason, the original exchange and queue, and a count — which is how you implement retry limits and diagnose why a message failed.

**Retry with delay** is a related idiom worth mentioning: a common pattern is a retry queue with a TTL that dead letters *back* to the original exchange, giving exponential backoff without holding the consumer.

**Operationally**, the two things I would insist on: **alert on DLQ depth**, because a DLQ nobody watches is just a place where data goes to be forgotten; and have a **replay mechanism** — the Shovel plugin or a small admin endpoint — so once the bug is fixed the parked messages can be reprocessed rather than lost.

The concept is not RabbitMQ-specific: SQS has redrive policies to a dead letter queue, and Kafka is usually given a dedicated dead letter topic by the consumer framework.

@@@ ms-18 @@@

The layered answer, from the edge inward.

**1. Authenticate at the gateway with a JWT.** The gateway validates the signature and expiry once, so every downstream service can trust the request.

```java
.authorizeHttpRequests(auth -> auth
    .requestMatchers("/api/auth/**", "/actuator/health").permitAll()
    .requestMatchers("/api/admin/**").hasRole("ADMIN")
    .anyRequest().authenticated())
.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
```

**2. Do not expose internal services publicly at all.** This is the structural control that matters more than any code. Services sit in **private subnets** with no route from the internet; only the ALB and gateway are in public subnets. Security groups restrict traffic so a service accepts connections only from the gateway's security group. Even if authentication were bypassed, there is no network path.

**3. Service-to-service authentication.** Two common approaches:

- **Propagate the caller's JWT** downstream, so each service can still evaluate authorisation for the original user.
- **mTLS** — mutual TLS, where both sides present certificates. This is what a service mesh like Istio provides automatically, and it is the strongest option because it authenticates the *service*, not just the user.

```java
// Propagating the token through a Feign client
@Component
public class JwtRelayInterceptor implements RequestInterceptor {
    @Override
    public void apply(RequestTemplate template) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth instanceof JwtAuthenticationToken jwt) {
            template.header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt.getToken().getTokenValue());
        }
    }
}
```

**4. Validate the JWT in each service too, not only at the gateway.** Defence in depth: if an attacker reaches a service directly — through a misconfigured security group or a compromised pod — gateway-only validation leaves it wide open. This is the zero-trust principle: never trust the network.

**5. Authorise at the method level** for anything finer than a URL pattern, including ownership rules:

```java
@PreAuthorize("hasRole('ADMIN') or #employeeId == authentication.principal.id")
public EmployeeDto get(Long employeeId) { }
```

**6. HTTPS everywhere**, including internally. TLS terminates at the ALB for external traffic, and mTLS or TLS covers service-to-service, so tokens are never on the wire in plaintext.

**7. Rate limiting and throttling** at the gateway, per API key or per user, so a valid token cannot be used to hammer the system.

**8. Validate all input.** `@Valid` on request bodies, parameterised queries against SQL injection, and size limits on payloads.

**9. Manage secrets properly** — AWS Secrets Manager or Parameter Store, retrieved with the task's IAM role. No credentials in code, config files or environment variables committed to Git.

**10. CORS configured narrowly** — specific origins, not `*`, for browser clients.

**11. Audit and monitor.** Log authentication failures and authorisation denials with correlation ids, and alert on unusual patterns. AWS WAF in front of the ALB for common attack signatures, and GuardDuty for account-level anomalies.

**So how do you check a single HTTP call is valid?** Concretely: TLS terminates at the ALB; the gateway extracts the `Authorization: Bearer` header, verifies the signature against the auth service's public key (RS256, so only the auth service can mint tokens), checks `exp`, `iss` and `aud`, and consults a Redis blocklist for revoked token ids; it then forwards the request with the token and a correlation id; the receiving service re-validates the token and applies its own role and ownership checks before touching the database. Anything unauthenticated gets a 401, anything unauthorised a 403, and both are logged.

@@@ ms-19 @@@

Externally, never in the deployed artifact. There are several layers, and in practice we used more than one.

**1. Spring Cloud Config Server** — a central service that serves configuration to all the others, backed by a Git repository.

```mermaid
flowchart LR
  Git["Git repo: config-repo"] --> CS["Config Server"]
  CS --> S1["Employee Service"]
  CS --> S2["Order Service"]
  CS --> S3["Payment Service"]
  Bus["Spring Cloud Bus / RabbitMQ"] -.->|"/actuator/refresh broadcast"| S1
  Bus -.-> S2
```

```
config-repo/
├── application.yml               # shared by every service
├── employee-service.yml          # per service
├── employee-service-dev.yml      # per service, per profile
└── employee-service-prod.yml
```

```yaml
# In each client service
spring:
  application:
    name: employee-service         # determines which file it fetches
  config:
    import: optional:configserver:http://config-server:8888
```

The benefits: one place to change a setting across all services, Git gives version history and audit for free, and `@RefreshScope` with Spring Cloud Bus lets you push changes without a redeploy.

**2. AWS Secrets Manager and Parameter Store — for secrets specifically.** This is where credentials belong. The application authenticates with its IAM role, so no key material is stored anywhere in the deployment.

```yaml
spring:
  config:
    import: aws-secretsmanager:/prod/employee-service
  datasource:
    password: ${db-password}      # resolved from the secret at startup
```

Secrets Manager gives automatic rotation and CloudTrail auditing; Parameter Store is cheaper for non-rotating configuration.

**3. Environment variables and the container platform.** Kubernetes ConfigMaps and Secrets, or ECS task definition environment variables, injected at runtime. Note that Kubernetes Secrets are only base64-encoded by default, so they need encryption at rest or an external secrets operator to be genuinely secret.

```yaml
env:
  - name: SPRING_PROFILES_ACTIVE
    value: prod
  - name: DB_PASSWORD
    valueFrom:
      secretKeyRef: { name: db-credentials, key: password }
```

**4. Profile-specific files in the artifact** — `application-dev.yml`, `application-prod.yml` — for **non-sensitive** settings that legitimately belong with the code: timeouts, pool sizes, feature defaults, log levels.

**5. HashiCorp Vault** if you need to be cloud-agnostic or want dynamic, short-lived database credentials.

**The layering I would describe as our actual approach:** non-sensitive defaults in profile files inside the artifact, shared cross-service settings in the Config Server backed by Git, and all secrets in AWS Secrets Manager accessed by IAM role. The environment is selected by `SPRING_PROFILES_ACTIVE` from the task definition, which is what lets **one immutable image** be promoted from dev through to prod without a rebuild.

**The principles behind it**, which is what the question is really testing:

- **Never commit secrets.** Add a pre-commit hook or a scanner like git-secrets, because someone will try.
- **Externalise anything that varies by environment**, following the twelve-factor config principle.
- **One artifact, many configurations** — configuration is injected, never baked in.
- **Version and audit config changes.** A bad config change causes as many incidents as a bad code change, so it deserves the same review.
- **Fail fast at startup** if required configuration is missing, rather than at the first request.
- **Config Server needs high availability**, since every service depends on it at boot. Multiple replicas, and clients configured to cache or tolerate its absence.

@@@ ms-20 @@@

Authentication happens once; **authorisation is enforced at every layer**. The mechanism is roles and permissions carried in the JWT.

```mermaid
sequenceDiagram
  participant C as Client
  participant GW as API Gateway
  participant Auth as Auth Service
  participant Svc as Employee Service
  C->>Auth: POST /api/auth/login
  Auth->>Auth: verify credentials, load roles from the DB
  Auth-->>C: JWT containing roles: [ROLE_MANAGER]
  C->>GW: GET /api/employees/42, Bearer token
  GW->>GW: verify signature and expiry; coarse route-level role check
  GW->>Svc: forward with the token and correlation id
  Svc->>Svc: re-validate the token, extract authorities
  Svc->>Svc: @PreAuthorize: role AND ownership check
  Svc-->>C: 200, or 403 Forbidden
```

**1. Roles are claims in the token.** The auth service loads the user's roles at login and embeds them:

```java
public String generateToken(UserDetails user) {
    return Jwts.builder()
            .subject(user.getUsername())
            .claim("roles", user.getAuthorities().stream()
                    .map(GrantedAuthority::getAuthority).toList())   // [ROLE_MANAGER]
            .claim("departmentId", ((AppUser) user).getDepartmentId())
            .issuedAt(now).expiration(expiry)
            .signWith(privateKey, Jwts.SIG.RS256)                     // RS256, not HS256
            .compact();
}
```

RS256 matters here: services verify with the **public** key, so only the auth service can issue tokens. With a shared HMAC secret, any service holding it could mint a token granting itself admin.

**2. Coarse authorisation at the gateway** — route-level rules, so an obviously unauthorised request never reaches a service:

```yaml
- id: admin-routes
  uri: lb://admin-service
  predicates:
    - Path=/api/admin/**
  filters:
    - name: RoleCheck
      args: { requiredRole: ROLE_ADMIN }
```

**3. Fine-grained authorisation inside each service.** The service re-validates the token and converts the roles claim into Spring Security authorities, then applies method security. This is where ownership rules live, because only the service knows the domain:

```java
@Configuration
@EnableMethodSecurity
public class SecurityConfig { }

@Service
public class EmployeeService {

    @PreAuthorize("hasRole('ADMIN')")
    public void delete(Long id) { }

    // A manager may see their own department; an employee only themselves
    @PreAuthorize("hasRole('ADMIN') or " +
                  "(hasRole('MANAGER') and #departmentId == authentication.principal.departmentId) or " +
                  "#employeeId == authentication.principal.id")
    public EmployeeDto get(Long employeeId, Long departmentId) { }

    @PostAuthorize("returnObject.departmentId == authentication.principal.departmentId")
    public EmployeeDto find(Long id) { }
}
```

**4. Propagate identity on service-to-service calls**, so authorisation still reflects the original user two hops down:

```java
template.header(HttpHeaders.AUTHORIZATION, "Bearer " + currentToken());
```

**The design decisions worth explaining:**

**Why authorise in the service and not only at the gateway.** The gateway can only see the URL and method. It cannot know whether employee 42 belongs to the manager making the request — that requires domain data. So the gateway does coarse checks and the service does fine-grained ones. It is also defence in depth: gateway-only checks fail completely if a service is reachable directly.

**Roles versus permissions.** Roles alone (`ROLE_ADMIN`) get coarse quickly. For anything richer I would put **permissions** in the token (`employee:read`, `employee:delete`) and map roles to permissions in the auth service, so authorisation rules do not need redeploying when a role's meaning changes.

**Revocation.** Because a JWT is self-contained, a role change does not take effect until the token expires. Short-lived access tokens (15 minutes) plus refresh tokens keep that window small, and a Redis blocklist of token ids handles immediate revocation when it genuinely matters.

**The alternative I would mention:** OAuth2 with an external identity provider — Cognito, Okta, Keycloak or Auth0 — where the provider issues tokens and each service acts as a resource server. For anything security-critical I would prefer that to a hand-rolled auth service, because the hard parts (rotation, MFA, key management, token introspection) are already solved and audited.

@@@ ms-21 @@@

**Vertical scaling (scaling up)** means giving one instance more resources — CPU, memory, faster disk. **Horizontal scaling (scaling out)** means adding more instances and distributing load across them.

```mermaid
flowchart LR
  subgraph vertical [Vertical: scale up]
    V1["t3.medium: 2 vCPU, 4 GB"] --> V2["t3.2xlarge: 8 vCPU, 32 GB"]
  end
  subgraph horizontal [Horizontal: scale out]
    LB["Load Balancer"] --> H1["instance 1"]
    LB --> H2["instance 2"]
    LB --> H3["instance 3"]
    LB --> H4["instance 4"]
  end
```

| | Vertical | Horizontal |
| --- | --- | --- |
| Method | Bigger machine | More machines |
| Ceiling | **Hard limit** — the largest instance available | Effectively unlimited |
| Downtime to scale | Usually requires a restart | **None** — add instances live |
| Cost curve | Non-linear; large instances are disproportionately expensive | Roughly linear |
| Fault tolerance | **None** — single point of failure | Built in — lose one, the rest serve |
| Application changes | None | Must be **stateless** |
| Complexity | Simple | Load balancer, service discovery, distributed state |
| Best for | Databases, legacy monoliths | Stateless services, web tiers |

**How it applies to our application:**

**Application tier — horizontal.** This is the default for microservices, and it is why statelessness matters so much. Because JWT authentication means no server-side session, any instance can serve any request, so we can go from three replicas to twenty with no sticky sessions and no session replication.

On Kubernetes, that is a Horizontal Pod Autoscaler:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: employee-service
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: employee-service
  minReplicas: 3
  maxReplicas: 20
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 70 }
```

On AWS, an Auto Scaling Group for EC2 or ECS service autoscaling, driven by CloudWatch alarms on CPU, request count per target, or a custom metric such as queue depth.

**Per-service scaling is the microservices advantage worth highlighting.** In a monolith you scale everything to relieve one hot component. With microservices, if the payment service is the bottleneck we scale that alone from 3 to 15 replicas and leave the others at 3 — which is a direct cost saving.

**Database tier — mostly vertical, plus read replicas.** Databases are stateful, so horizontal scaling is harder. What we did:

- **Scale up** the RDS instance class for more write throughput.
- **Read replicas** to scale reads horizontally, with reporting and read-only queries routed to a replica (`@Transactional(readOnly = true)` makes that routing possible).
- **Caching** with Redis to remove read load entirely, which is often cheaper than either.
- **Sharding** as a last resort, since it adds significant application complexity.

**Message consumers — horizontal.** Add consumers to a queue and RabbitMQ distributes messages between them; for Kafka, consumer count is bounded by partition count, which is why partitioning strategy matters.

**What horizontal scaling requires from the application**, which is the part that shows real understanding:

1. **Stateless services** — no in-memory session, no local state a subsequent request depends on.
2. **Externalised state** — sessions and caches in Redis, files in S3 rather than on local disk.
3. **Idempotent operations**, since retries and rebalances cause duplicate processing.
4. **Health checks** so the load balancer only routes to ready instances.
5. **No local file dependencies** — an instance can be destroyed at any time.
6. **Connection pool sizing awareness.** This one bites people: twenty instances with a pool of ten each is two hundred database connections, which can exhaust the database's limit. Scaling the application tier can therefore break the data tier if pools are not sized accordingly.

**The summary I would give:** horizontal for the stateless application tier because it gives elasticity and fault tolerance, vertical plus read replicas and caching for the data tier because it is stateful. The practical rule is to scale out first and up only where you must.

@@@ ms-22 @@@

I would answer this with specifics rather than a service list, because the interviewer is checking whether I have actually used it.

**AWS** is where I have the most experience, and this is what we used it for:

**Compute and deployment.** Our Spring Boot services were dockerised and deployed to **ECS** with Fargate, fronted by an **Application Load Balancer** doing TLS termination and path-based routing. Images were stored in **ECR**, tagged by commit SHA. The ALB target group used the Actuator health endpoint for health checks, and ECS service autoscaling responded to CloudWatch alarms on CPU and request count.

**Storage and databases.** **RDS** for MySQL and PostgreSQL — the transactional core — deployed multi-AZ with automated backups and a read replica for reporting. **DynamoDB** for high-write, key-access data. **S3** for file uploads, static assets and the SPA build, with lifecycle policies moving older objects to Infrequent Access and Glacier. **ElastiCache** for Redis, used as a cache and for token blocklisting.

**Serverless.** **Lambda** for scheduled jobs triggered by CloudWatch Events cron expressions, and for event handling triggered by S3 uploads — file processing that did not justify a running server. **Step Functions** to orchestrate multi-step workflows.

**Messaging.** **SQS** and **SNS** for decoupling, alongside RabbitMQ for the richer routing cases.

**Security and configuration.** **IAM** roles for everything — least privilege, no long-lived access keys in applications. **Secrets Manager** for database credentials and JWT signing keys, retrieved at startup via the task role. **Cognito** where we needed managed user pools.

**Networking.** **VPC** with public subnets for the ALB and private subnets for services and databases, security groups restricting service-to-service traffic, **Route 53** for DNS, **CloudFront** as CDN in front of S3, and **ACM** for certificates.

**Monitoring.** **CloudWatch** for logs, metrics and alarms; **X-Ray** for tracing; **CloudTrail** for API audit.

**Infrastructure as code.** **CloudFormation** templates, so environments were reproducible and reviewable rather than hand-clicked in the console.

**GCP and Azure** — I would be honest about the depth here rather than overclaim. I understand the equivalents and have done small amounts of work with them:

| Concern | AWS | GCP | Azure |
| --- | --- | --- | --- |
| VMs | EC2 | Compute Engine | Virtual Machines |
| Containers | ECS / EKS | Cloud Run / GKE | Container Apps / AKS |
| Serverless | Lambda | Cloud Functions | Azure Functions |
| Object storage | S3 | Cloud Storage | Blob Storage |
| Managed SQL | RDS / Aurora | Cloud SQL | Azure SQL |
| NoSQL | DynamoDB | Firestore / Bigtable | Cosmos DB |
| Messaging | SQS / SNS / MSK | Pub/Sub | Service Bus / Event Hubs |
| Monitoring | CloudWatch | Cloud Monitoring | Azure Monitor |
| IAM | IAM | Cloud IAM | Entra ID / RBAC |

I would add that the concepts transfer directly — load balancing, autoscaling, managed databases, object storage, IAM and infrastructure as code are the same problems with different names — so picking up another provider is mostly a matter of learning the specific services and their limits.

**One thing I would volunteer** to show cost awareness, since it is a common follow-up: we reduced spend by right-sizing instances, using autoscaling so we were not paying for peak capacity all day, reserved instances for the steady baseline, spot capacity for batch work, and S3 lifecycle policies. Cost is a real engineering constraint, not just a finance concern.

@@@ ms-23 @@@

**Kafka** is a distributed event streaming platform. Unlike a traditional broker, it is fundamentally a **distributed, append-only, replayable log**: messages are written to disk, retained for a configured period, and consumers track their own position rather than the broker deleting on delivery.

That single design decision explains most of its properties: very high throughput, ordering within a partition, the ability to replay history, and support for many independent consumer groups reading the same data.

```mermaid
flowchart LR
  P1["Producer"] --> T["Topic: orders"]
  subgraph T
    Part0["Partition 0: offsets 0,1,2,3..."]
    Part1["Partition 1: offsets 0,1,2..."]
    Part2["Partition 2: offsets 0,1..."]
  end
  Part0 --> CG1A["Group A: consumer 1"]
  Part1 --> CG1B["Group A: consumer 2"]
  Part2 --> CG1B
  Part0 --> CG2["Group B: consumer 1 — independent offsets"]
  Part1 --> CG2
  Part2 --> CG2
```

**Follow-up: what are the components of Kafka?**

| Component | Role |
| --- | --- |
| **Producer** | Publishes records to a topic; chooses the partition by key, or round-robin |
| **Consumer** | Reads records and commits its offset |
| **Consumer Group** | A set of consumers sharing work; each partition is assigned to exactly one consumer in the group |
| **Topic** | A named stream of records |
| **Partition** | The unit of parallelism and ordering; an ordered, immutable sequence |
| **Offset** | A record's position within a partition; consumers track it |
| **Broker** | A Kafka server holding partitions; several form a cluster |
| **Replica** | A copy of a partition on another broker, with one **leader** and several **followers**, for fault tolerance |
| **ZooKeeper / KRaft** | Cluster metadata and coordination. ZooKeeper historically; **KRaft** replaces it in modern versions |
| **Schema Registry** | Manages Avro/Protobuf schemas so producers and consumers evolve compatibly |
| **Kafka Connect** | Pre-built connectors to move data in and out of external systems |

**Follow-up: what is the purpose of a partition, and can multiple consumers listen to one partition?**

**The purpose of partitions** is threefold:

1. **Parallelism.** A topic's partitions can be spread across brokers and consumed concurrently, so throughput scales with partition count.
2. **Ordering guarantee.** Kafka guarantees order **within a partition**, not across a topic. Records with the same key always go to the same partition, so all events for one order or one customer stay in order.
3. **Scalability of storage**, since a topic's data is divided across brokers rather than limited to one machine.

**Can multiple consumers listen to one partition?**

The precise answer is: **within a single consumer group, no** — each partition is assigned to exactly **one** consumer. That is what guarantees ordered, non-duplicated processing within the group. It also means **consumer count beyond partition count is wasted**: with 3 partitions and 5 consumers in a group, 2 sit idle.

**Across different consumer groups, yes.** Each group maintains its own offsets and reads the whole topic independently. So a Payment group, a Notification group and an Analytics group can all consume every record from the same partition.

```java
@KafkaListener(topics = "orders", groupId = "payment-service")     // its own offsets
public void handlePayment(OrderPlacedEvent event) { }

@KafkaListener(topics = "orders", groupId = "notification-service") // independent offsets
public void handleNotification(OrderPlacedEvent event) { }
```

That is the key design implication: **partition count sets the maximum parallelism per consumer group**, so it must be chosen with future scale in mind — increasing it later breaks key-to-partition affinity and therefore ordering.

**What is Kafka Streams?**

A client library for building stream processing applications on top of Kafka — filtering, transforming, aggregating and joining streams — without a separate cluster like Spark or Flink. It runs as an ordinary Java application, which makes it a natural fit for a Spring Boot microservice.

```java
@Bean
public KStream<String, OrderPlacedEvent> process(StreamsBuilder builder) {
    KStream<String, OrderPlacedEvent> orders = builder.stream("orders");

    orders.filter((key, order) -> order.total().compareTo(THRESHOLD) > 0)
          .groupBy((key, order) -> order.customerId())
          .windowedBy(TimeWindows.ofSizeWithNoGrace(Duration.ofMinutes(5)))
          .count()
          .toStream()
          .to("high-value-customers");

    return orders;
}
```

Its concepts: a **KStream** is a record-by-record stream, a **KTable** is a changelog interpreted as the latest value per key, plus windowing, joins and stateful aggregation backed by local state stores with changelog topics for recovery.

**Producer and consumer configuration** worth knowing, because it is where correctness lives:

```yaml
spring:
  kafka:
    producer:
      acks: all                          # wait for all in-sync replicas: no data loss
      retries: 3
      enable-idempotence: true            # prevents duplicates on retry
    consumer:
      group-id: payment-service
      auto-offset-reset: earliest
      enable-auto-commit: false           # commit manually after successful processing
      isolation-level: read_committed
```

`acks: all` plus `enable-idempotence` is the durability setting; manual offset commits are what give at-least-once processing rather than losing a record when a consumer crashes mid-handling.

@@@ ms-24 @@@

**ELK** is the Elastic Stack: **Elasticsearch, Logstash and Kibana**, usually with **Beats** as the shipper — in which case it is sometimes called ELK-B or the Elastic Stack.

Its purpose is **centralised logging**. With twenty container instances that are created and destroyed constantly, you cannot SSH in and `tail` a file. Logs have to be shipped somewhere central, indexed, and made searchable.

```mermaid
flowchart LR
  S1["Service 1 · JSON logs"] --> FB["Filebeat sidecar"]
  S2["Service 2 · JSON logs"] --> FB2["Filebeat sidecar"]
  FB --> LS["Logstash: parse, enrich, filter"]
  FB2 --> LS
  LS --> ES["Elasticsearch: index and store"]
  ES --> KB["Kibana: search, dashboards, alerts"]
```

| Component | Role |
| --- | --- |
| **Elasticsearch** | Distributed search and analytics engine. Stores and indexes the logs; this is what makes full-text search across millions of lines fast |
| **Logstash** | Ingestion pipeline. Parses unstructured lines, enriches, filters and transforms before indexing |
| **Kibana** | The UI. Search, visualisations, dashboards and alerting |
| **Beats** (Filebeat) | Lightweight shipper installed alongside the application; tails log files and forwards them. Much lighter than running Logstash everywhere |

**How I set the application side up** — the important part, because ELK is only as useful as the logs you feed it.

**1. Log structured JSON, not plain text.** Parsing free-form text with grok patterns is fragile; JSON is indexed directly with typed fields.

```xml
<dependency>
    <groupId>net.logstash.logback</groupId>
    <artifactId>logstash-logback-encoder</artifactId>
</dependency>
```

```xml
<appender name="JSON" class="ch.qos.logback.core.ConsoleAppender">
    <encoder class="net.logstash.logback.encoder.LogstashEncoder">
        <includeMdcKeyName>correlationId</includeMdcKeyName>
        <customFields>{"service":"employee-service","env":"${ENVIRONMENT}"}</customFields>
    </encoder>
</appender>
```

**2. Put a correlation id in the MDC** so it appears on every line and one request can be followed across services:

```java
MDC.put("correlationId", correlationId);
try {
    chain.doFilter(request, response);
} finally {
    MDC.remove();                 // essential: threads are pooled
}
```

**3. Log meaningful context** — user id, order id, duration, outcome — as fields rather than embedded in a message string, so they can be filtered and aggregated.

**A Logstash pipeline:**

```ruby
input { beats { port => 5044 } }

filter {
  json { source => "message" }
  date { match => ["@timestamp", "ISO8601"] }
  mutate { remove_field => ["password", "token"] }     # never index secrets
}

output {
  elasticsearch {
    hosts => ["elasticsearch:9200"]
    index => "logs-%{[service]}-%{+YYYY.MM.dd}"        # daily indices for easy retention
  }
}
```

**What we actually used it for**, which is the answer to "how do you use ELK":

- **Debugging across services.** Search `correlationId: "abc-123"` and get every log line from every service for one user request, in order. This is the single biggest reason ELK exists in a microservices architecture.
- **Error investigation.** Filter `level: ERROR AND service: payment-service` over the last hour, spot the pattern, find the stack trace.
- **Dashboards** for error rates per service, slowest endpoints, and traffic patterns.
- **Alerting** on error-rate spikes, routed to Slack and PagerDuty.
- **Audit trails**, since logs are retained and searchable.

**Practical points worth raising:** daily indices with ILM policies so old logs roll to cheaper storage and are eventually deleted (log volume grows fast and Elasticsearch storage is not cheap); never log secrets, tokens or PII; and use asynchronous appenders so logging cannot become a latency bottleneck.

**The alternatives**, since the interviewer may use different tooling: on AWS, **CloudWatch Logs** with Logs Insights covers much of this with no cluster to run; **Splunk** is the enterprise incumbent; and **Grafana Loki** is a lighter, cheaper option that indexes labels rather than full text. **OpenSearch** is the AWS-managed fork of Elasticsearch, which is what a managed "ELK" on AWS usually means today.

@@@ ms-25 @@@

The problem: with a database per service, a business operation spanning several services cannot use a local ACID transaction. There are two families of solution.

**Two-Phase Commit (2PC)** — a coordinator drives an atomic commit across all participants.

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant A as Order DB
  participant B as Payment DB
  participant D as Inventory DB
  Note over C,D: Phase 1 — PREPARE
  C->>A: prepare
  A-->>C: ready (locks held)
  C->>B: prepare
  B-->>C: ready (locks held)
  C->>D: prepare
  D-->>C: ready (locks held)
  Note over C,D: Phase 2 — COMMIT
  C->>A: commit
  C->>B: commit
  C->>D: commit
```

**Phase 1 (prepare):** the coordinator asks every participant whether it can commit. Each does the work, holds locks, writes to its log, and votes yes or no.
**Phase 2 (commit/abort):** if all voted yes, the coordinator tells everyone to commit; if any voted no, everyone aborts.

The guarantee is genuine atomicity and strong consistency. The problems are severe in a microservices context:

- **Locks are held across the whole protocol**, including network round trips, which destroys throughput.
- **The coordinator is a single point of failure.** If it dies between phases, participants are left blocked holding locks — the classic blocking problem.
- It requires **XA-capable resources**, which many modern databases and message brokers do not support well.
- It **does not scale** and couples all services to a shared transaction lifecycle, which is the opposite of service autonomy.

That is why 2PC is essentially not used in microservices, though it is still found inside enterprise Java (JTA) and in single-vendor distributed databases.

**SAGA** — a sequence of **local** transactions, each with a **compensating** transaction to undo it. There is no global lock and no coordinator holding locks; consistency is **eventual**.

```mermaid
flowchart LR
  T1["T1: create order"] --> T2["T2: reserve inventory"]
  T2 --> T3["T3: charge payment"]
  T3 --> T4["T4: schedule shipping"]
  T3 -.->|"payment fails"| C2["C2: release inventory"]
  C2 -.-> C1["C1: cancel order"]
```

Each step commits locally and publishes an event. If a later step fails, the compensating transactions run in reverse to bring the system back to a consistent state.

| | 2PC | SAGA |
| --- | --- | --- |
| Consistency | **Strong**, atomic | **Eventual** |
| Locks | Held across services | Local only, released immediately |
| Coordinator | Required, single point of failure | Optional (orchestration) or none (choreography) |
| Isolation | Provided | **Not provided** — intermediate states are visible |
| Failure handling | Automatic rollback | **Explicit compensating transactions you must write** |
| Scalability | Poor | Good |
| Suitability for microservices | Rarely appropriate | **The standard approach** |

**The trade-off worth naming explicitly:** SAGA gives up isolation. Between "order created" and "payment charged", other transactions can observe a half-finished business operation. You handle that with semantic locks (an order in `PENDING` status), commutative updates, or by designing the UI to reflect the pending state — the "empty room" problem in the SAGA literature.

**Related patterns I would mention**, because they are what make SAGA reliable in practice:

- **Transactional Outbox** — write the event to an outbox table *in the same local transaction* as the business data, then publish it separately. This solves the dual-write problem: without it, saving the order and publishing the event are two operations and either can fail independently.
- **Idempotent consumers** — because at-least-once delivery means duplicates.
- **Event sourcing** — store the sequence of events as the source of truth.
- **CQRS** — separate read and write models, which pairs naturally with eventual consistency.

**My conclusion:** 2PC gives strong consistency at a cost in availability and scalability that a microservices architecture cannot usually pay, so SAGA with compensating transactions and eventual consistency is the standard. The honest caveat is that SAGA is significantly more work — you must design and test every compensating path — which is one more reason not to split a system into services before you need to.

@@@ ms-26 @@@

Event-driven development is an architectural style where services communicate by producing and consuming **events** — immutable facts about something that has happened — rather than by calling each other directly.

The distinction that matters: a **command** tells a specific service to do something ("charge this card"); an **event** announces that something happened ("order was placed") without knowing or caring who reacts.

```mermaid
flowchart LR
  subgraph req [Request-driven]
    O1["Order Service"] -->|"call charge()"| P1["Payment"]
    O1 -->|"call reserve()"| I1["Inventory"]
    O1 -->|"call send()"| N1["Notification"]
  end
  subgraph evt [Event-driven]
    O2["Order Service"] -->|"publish OrderPlaced"| B["Broker"]
    B --> P2["Payment reacts"]
    B --> I2["Inventory reacts"]
    B --> N2["Notification reacts"]
    B --> A2["Analytics reacts"]
  end
```

In the request-driven version, Order Service knows about three other services, waits for all of them, and fails if any is down. In the event-driven version it publishes one fact and is finished — and adding an Analytics consumer requires no change to Order Service at all.

```java
// Producer: states a fact, in the past tense, and does not know the consumers
public record OrderPlacedEvent(String orderId, String customerId,
                               BigDecimal total, Instant occurredAt) { }

@Transactional
public OrderDto place(CreateOrderRequest request) {
    Order order = repository.save(Order.from(request));
    publisher.publish("order.placed", new OrderPlacedEvent(
            order.getId(), order.getCustomerId(), order.getTotal(), Instant.now()));
    return OrderDto.from(order);
}

// Consumers react independently
@KafkaListener(topics = "order.placed", groupId = "payment-service")
public void charge(OrderPlacedEvent event) { }

@KafkaListener(topics = "order.placed", groupId = "notification-service")
public void notifyCustomer(OrderPlacedEvent event) { }
```

**Benefits:**

1. **Loose coupling** — the producer has no knowledge of consumers. This is the main architectural gain.
2. **Extensibility** — add a consumer without touching the producer, which is genuinely powerful as a system grows.
3. **Resilience** — a consumer being down does not affect the producer; messages queue and are processed on recovery.
4. **Responsiveness** — the producer returns immediately rather than accumulating downstream latency.
5. **Independent scalability** per consumer.
6. **Auditability and replay** — with Kafka's retained log, you can replay history to rebuild state or backfill a new service.

**Trade-offs I would state honestly:**

1. **Eventual consistency.** Data is not immediately consistent everywhere, and the UI and business processes must tolerate that.
2. **Harder to trace and debug.** There is no call stack across services, which is exactly why correlation ids and distributed tracing become mandatory.
3. **At-least-once delivery means duplicates**, so consumers must be **idempotent**.
4. **Ordering** is only guaranteed within a partition or queue, so cross-entity ordering assumptions break.
5. **Schema evolution** is a real operational problem — a producer changing an event shape can break consumers, which is why a Schema Registry with compatibility rules matters.
6. **The dual-write problem.** Saving to the database and publishing an event are two operations; either can fail. The fix is the **Transactional Outbox** pattern — write the event to an outbox table in the same transaction, then publish from there:

```java
@Transactional
public void place(CreateOrderRequest request) {
    Order order = orderRepository.save(Order.from(request));
    outboxRepository.save(new OutboxEvent("order.placed", toJson(order)));  // same transaction
}
// A separate poller or Debezium CDC publishes from the outbox
```

**Related patterns:** **Event Sourcing** (store the event sequence as the source of truth and derive state by replaying), **CQRS** (separate read and write models), and **SAGA** (long-running transactions coordinated by events with compensating actions).

**Where I would use it**, which is how I would close: events for side effects and fan-out — notifications, analytics, inventory adjustments, audit — and synchronous calls for anything a user is waiting on, such as authentication or fetching a record. Mixing both deliberately is normal and correct; going fully event-driven for reads makes simple things hard.

@@@ ms-27 @@@

SAGA manages a transaction spanning several services by breaking it into **local transactions**, each with a **compensating transaction** that semantically undoes it.

There are two coordination styles.

**Choreography — event-driven, no central coordinator.** Each service listens for events and publishes its own.

```mermaid
flowchart LR
  O["Order Service: create order PENDING"] -->|"OrderCreated"| I["Inventory: reserve items"]
  I -->|"InventoryReserved"| P["Payment: charge card"]
  P -->|"PaymentCompleted"| S["Shipping: schedule"]
  S -->|"ShipmentScheduled"| O2["Order: mark CONFIRMED"]
  P -.->|"PaymentFailed"| IC["Inventory: release reservation"]
  IC -.->|"InventoryReleased"| OC["Order: mark CANCELLED"]
```

```java
// Step 1
@Transactional
public void createOrder(CreateOrderRequest request) {
    Order order = repository.save(Order.pending(request));
    publisher.publish("order.created", new OrderCreatedEvent(order.getId(), order.items()));
}

// Step 2
@KafkaListener(topics = "order.created", groupId = "inventory-service")
@Transactional
public void reserve(OrderCreatedEvent event) {
    try {
        inventoryService.reserve(event.orderId(), event.items());
        publisher.publish("inventory.reserved", new InventoryReservedEvent(event.orderId()));
    } catch (InsufficientStockException e) {
        publisher.publish("inventory.failed", new InventoryFailedEvent(event.orderId(), e.getMessage()));
    }
}

// Compensation
@KafkaListener(topics = "payment.failed", groupId = "inventory-service")
@Transactional
public void release(PaymentFailedEvent event) {
    inventoryService.release(event.orderId());        // undo step 2
    publisher.publish("inventory.released", new InventoryReleasedEvent(event.orderId()));
}
```

**Orchestration — a central orchestrator drives the flow** and issues commands.

```java
@Service
public class OrderSagaOrchestrator {

    public void execute(OrderSagaState state) {
        try {
            state.setOrderId(orderService.create(state.request()));
            state.markStep(ORDER_CREATED);

            inventoryClient.reserve(state.orderId(), state.items());
            state.markStep(INVENTORY_RESERVED);

            paymentClient.charge(state.orderId(), state.total());
            state.markStep(PAYMENT_COMPLETED);

            shippingClient.schedule(state.orderId());
            orderService.confirm(state.orderId());

        } catch (Exception e) {
            compensate(state);        // unwind whatever completed, in reverse
            throw new SagaFailedException(state.orderId(), e);
        }
    }

    private void compensate(OrderSagaState state) {
        // Reverse order, and each compensation must be idempotent and retryable
        if (state.completed(PAYMENT_COMPLETED))    paymentClient.refund(state.orderId());
        if (state.completed(INVENTORY_RESERVED))   inventoryClient.release(state.orderId());
        if (state.completed(ORDER_CREATED))        orderService.cancel(state.orderId());
    }
}
```

| | Choreography | Orchestration |
| --- | --- | --- |
| Coordination | Distributed, via events | Central orchestrator |
| Coupling | Loosest | Orchestrator knows every participant |
| Visibility of the flow | **Poor** — logic is spread across services | **Good** — one place to read it |
| Single point of failure | None | The orchestrator |
| Best for | Simple flows, 2-4 steps | Complex flows with branching |
| Risk | Cyclic dependencies, hard to follow | Orchestrator becomes a god service |

**How I would choose:** choreography for short, simple flows because it keeps services autonomous; orchestration once the flow has more than about four steps or conditional branching, because a saga you cannot read is a saga you cannot debug. On AWS, **Step Functions** is a managed orchestrator, and Camunda or Temporal are the self-hosted equivalents.

**The implementation requirements that make it actually work** — these are what distinguish a real answer from a textbook one:

**1. Compensating transactions are semantic, not rollbacks.** You cannot un-charge a card; you issue a refund. You cannot un-send an email; you send a correction. The compensation is a new business fact.

**2. Every step and compensation must be idempotent**, because retries and duplicate messages are guaranteed:

```java
@Transactional
public void release(String orderId) {
    reservationRepository.findByOrderId(orderId)
            .filter(r -> r.status() == RESERVED)      // already released? do nothing
            .ifPresent(this::doRelease);
}
```

**3. Persist the saga state.** If the orchestrator crashes mid-saga, it must resume or compensate on restart. State in memory means orphaned reservations.

**4. Use the Transactional Outbox** so the local transaction and the event publication cannot diverge.

**5. Some steps are not compensable**, so order them last. Sending a physical shipment or an email cannot be undone — put those after everything that can fail.

**6. Handle timeouts.** A step that never responds must eventually trigger compensation, or the saga hangs forever holding semantic locks.

**7. Make intermediate state visible in the domain.** The order sits in `PENDING`, not `CONFIRMED`, so nothing downstream treats a half-completed saga as done. This is how you cope with SAGA's lack of isolation.

**8. Monitor and alert** on failed and stuck sagas, with a manual intervention path — because in production some sagas will get stuck and need an operator.

@@@ ms-28 @@@

This is the "trace one request end to end" question, and interviewers want the full path with the reasoning at each hop. I would walk through `GET /api/employees/42`.

```mermaid
sequenceDiagram
  participant U as Browser / SPA
  participant CF as CloudFront
  participant ALB as AWS ALB
  participant GW as API Gateway
  participant SD as Eureka
  participant S as Employee Service
  participant R as Redis
  participant DB as MySQL
  U->>CF: GET /api/employees/42 + Bearer token
  CF->>ALB: forward (API paths not cached)
  ALB->>ALB: TLS termination, pick a healthy target
  ALB->>GW: HTTP
  GW->>GW: validate JWT signature and expiry
  GW->>GW: rate limit check, add X-Correlation-Id
  GW->>SD: resolve "employee-service"
  SD-->>GW: healthy instance list
  GW->>S: GET /api/employees/42 (load balanced)
  S->>S: JwtAuthenticationFilter re-validates, sets SecurityContext
  S->>S: Controller: @PathVariable binding
  S->>S: Service: @PreAuthorize ownership check
  S->>R: cache lookup employee:42
  R-->>S: miss
  S->>DB: SELECT ... WHERE id = 42 (via Hibernate, pooled connection)
  DB-->>S: row
  S->>S: map entity to DTO
  S->>R: cache the DTO with a TTL
  S-->>GW: 200 JSON
  GW-->>ALB: 200
  ALB-->>CF: 200
  CF-->>U: 200 JSON
  Note over U,DB: Every hop logs with the same correlationId; spans go to Zipkin
```

**The outbound path, step by step:**

**1. Client.** The Angular app calls the API with `Authorization: Bearer <jwt>`. An HTTP interceptor attaches the token so every call carries identity.

**2. DNS and CDN.** Route 53 resolves the domain; CloudFront serves static assets from cache and forwards `/api/**` to the origin.

**3. Load balancer.** The ALB terminates TLS, checks its target group for healthy targets (health checks hit `/actuator/health`), and forwards to a gateway instance.

**4. API Gateway.** Validates the JWT signature and expiry, applies rate limiting, stamps an `X-Correlation-Id`, resolves `employee-service` through Eureka, and forwards to a healthy instance via client-side load balancing. Its circuit breaker will short-circuit to a fallback if the service is unhealthy.

**5. Into the service — the filter chain.** Spring Security's filters run before any controller code: CORS, then the custom `JwtAuthenticationFilter` which re-validates the token (defence in depth) and populates the `SecurityContextHolder`, then the authorisation filter checks the endpoint rule.

**6. DispatcherServlet.** `HandlerMapping` finds the controller method, `HandlerAdapter` binds `@PathVariable Long id`, and `@Valid` would run here for a request body.

**7. Controller → Service.** The controller delegates immediately; `@PreAuthorize` on the service method applies the ownership rule (an employee may read themselves, a manager their department).

**8. Cache.** Redis is checked first. On a hit, we return without touching the database — which is why cache hit rate is one of the metrics worth watching.

**9. Repository → database.** On a miss, Spring Data JPA issues the query. Hibernate takes a pooled connection from HikariCP, runs the SELECT, and maps the row to the entity. `@Transactional(readOnly = true)` lets Hibernate skip dirty checking and can route to a read replica.

**10. Map to a DTO** inside the transaction, so no lazy association is touched after the session closes — this is what prevents `LazyInitializationException`.

**The return path:** the DTO is cached with a TTL, Jackson serialises it to JSON via an `HttpMessageConverter`, and `ResponseEntity` sets the status and headers. The response travels back through the gateway (which logs the outcome and latency), the ALB, and CloudFront to the browser. Throughout, every service logs with the same correlation id and emits a tracing span to Zipkin, so the whole request appears as one waterfall.

**A write path differs in three ways**, which is worth adding because it shows the architecture rather than just the plumbing:

For `POST /api/orders`, after validation the service saves the order **and writes an event to an outbox table in the same transaction**. A separate publisher sends the event to Kafka or RabbitMQ. Payment, Notification and Analytics consume it independently. The API returns `201 Created` immediately without waiting for any of them — so the user gets a fast response, and a notification outage cannot fail an order. Consistency across services is eventual, coordinated by a SAGA with compensating transactions if payment fails.

**If it fails**, the behaviour is defined at each layer: a 404 from a `ResourceNotFoundException` translated by `@ControllerAdvice`; a 401 or 403 from the security filters; a circuit breaker fallback if the service is unhealthy; a 502 or 504 from the gateway if the service does not respond; and errors logged with the correlation id so the whole failed request can be reconstructed in Kibana.

@@@ ms-29 @@@

I would group the components by concern rather than listing them flat.

```mermaid
flowchart TD
  subgraph edge [Edge]
    CDN["CDN"] --> LB["Load Balancer"] --> GW["API Gateway / BFF"]
  end
  subgraph services [Business services]
    S1["Service A + own DB"]
    S2["Service B + own DB"]
    S3["Service C + own DB"]
  end
  subgraph comms [Communication]
    Sync["REST / gRPC"]
    Async["Message broker: Kafka / RabbitMQ"]
  end
  subgraph platform [Platform]
    Reg["Service Registry"]
    Cfg["Config + Secrets"]
    Auth["Identity / Auth"]
  end
  subgraph obs [Observability]
    Logs["Centralised logging"]
    Met["Metrics + dashboards"]
    Trace["Distributed tracing"]
    Alert["Alerting"]
  end
  subgraph infra [Infrastructure]
    Cont["Containers + orchestration"]
    CI["CI/CD pipeline"]
    IaC["Infrastructure as code"]
  end
  GW --> services
  services --> comms
  services --> platform
  services --> obs
  services --> infra
```

**1. Edge and routing**
- **API Gateway** — single entry point; routing, auth, rate limiting, aggregation.
- **Load balancer** — TLS termination, health-based distribution.
- **CDN** — static assets close to users.

**2. The services themselves**
- Independently deployable, each owning **its own database** — the defining constraint, and what makes autonomy possible.
- Bounded contexts drawn from the domain, not from technical layers.
- **Stateless**, so they scale horizontally.
- Health endpoints for the orchestrator and load balancer.

**3. Communication**
- **Synchronous** REST or gRPC for anything a caller must wait on.
- **Asynchronous** messaging (Kafka, RabbitMQ, SQS/SNS) for events and side effects, with dead letter queues.
- A defined approach to **distributed transactions** — SAGA with compensating transactions.
- Schema management for event contracts.

**4. Service discovery and configuration**
- **Service registry** — Eureka, Consul, or Kubernetes DNS.
- **Centralised configuration** — Config Server, ConfigMaps.
- **Secrets management** — Secrets Manager, Vault. Never in the artifact.

**5. Security**
- **Identity provider** issuing tokens (Cognito, Keycloak, Okta, or an auth service).
- JWT or OAuth2, validated at the gateway **and** in each service.
- Network isolation: private subnets, security groups, ideally mTLS.

**6. Resilience**
- Circuit breakers, retries with backoff, timeouts, bulkheads (Resilience4j).
- Rate limiting and load shedding.
- Multiple replicas across availability zones.

**7. Observability — the non-negotiable one**
- **Centralised logging** with correlation ids (ELK, CloudWatch).
- **Metrics** (Actuator/Micrometer → Prometheus → Grafana).
- **Distributed tracing** (Zipkin, Jaeger, X-Ray).
- **Alerting** to PagerDuty or Slack.

**8. Data**
- Database per service, polyglot where it fits the access pattern.
- **Caching** (Redis) to protect the data tier.
- Read replicas, and a strategy for cross-service queries — usually CQRS with a read model, or API composition.

**9. Deployment and infrastructure**
- **Containers** and an orchestrator (Kubernetes/EKS, or ECS).
- **CI/CD pipeline** with automated tests and quality gates.
- **Container registry** (ECR, Docker Hub).
- **Infrastructure as code** (CloudFormation, Terraform).
- **Autoscaling** and a deployment strategy with a rollback path.

**10. Documentation and contracts**
- OpenAPI/Swagger per service.
- Consumer-driven contract tests, so a producer change cannot silently break a consumer.

**The prioritisation I would add**, because listing ten categories is less impressive than knowing which matter first: if I were starting, the non-negotiables from day one are **database per service** (retrofitting it is enormously painful), **centralised logging with correlation ids** (without it you cannot debug anything), **CI/CD** (manual deployment does not scale past a couple of services), and **health checks**. A gateway, service mesh and distributed tracing can be added as the number of services grows — but observability and data ownership have to be there from the start.
