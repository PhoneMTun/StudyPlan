The same three-layer answer as the monitoring question, and worth keeping consistent: health, metrics, then logs and traces, with a clear statement of what you alert on.

**1. Health checks — the automated layer.** Every service exposes Spring Boot Actuator's `/actuator/health`, which reports not only whether the process is alive but whether its dependencies — datasource, RabbitMQ, Redis, disk — are reachable.

```yaml
management:
  endpoint:
    health:
      probes:
        enabled: true       # /health/liveness and /health/readiness
      show-details: when-authorized
```

The important part is that this is wired into the infrastructure: the **ALB target group health check** and the **ECS container health check** both poll it, so an unhealthy task is removed from the load balancer and replaced automatically. Nobody watches it; it acts.

The two probes differ in consequence: failing **liveness** restarts the container, failing **readiness** just stops routing traffic. A service that has lost its database connection should stop taking traffic but should not be killed in a loop.

**2. Metrics and dashboards.** Micrometer publishes to Prometheus, with Grafana dashboards per service showing request rate, latency percentiles, error rate by status code, JVM heap and GC, thread pools, and HikariCP pool saturation. CloudWatch covers the AWS layer — ECS CPU and memory, ALB target health and 5xx counts, RDS connections and read latency, SQS queue depth.

Plus **business metrics**, which is what catches the failures infrastructure metrics miss:

```java
meterRegistry.counter("orders.placed", "channel", order.channel()).increment();
meterRegistry.timer("orders.place").record(() -> doPlace(order));
```

**3. Logs and traces.** ELK for centralised structured JSON logs with correlation ids, so one request can be followed across every service it touched. Zipkin or X-Ray for distributed tracing, which is how you answer "where did the four seconds go".

**What we alerted on, and to where:**

| Signal | Threshold | Route |
| --- | --- | --- |
| 5xx error rate | Sustained above baseline | PagerDuty |
| **p95/p99 latency** | Above the SLA | PagerDuty |
| Health check failures / task restarts | Any crash loop | PagerDuty |
| Heap after GC, CPU, connection pool | Above 85% | Slack, then PagerDuty |
| Queue depth and consumer lag | Growing steadily | Slack |
| Dead letter queue depth | Any non-zero | Slack |
| Circuit breaker opening | Any transition to OPEN | Slack |
| **Orders per minute dropping** | Below the expected floor | PagerDuty |

**The three points that make this a senior answer:**

**Alert on percentiles, not averages.** An average response time of 200ms is compatible with 5% of users waiting eight seconds. p95 and p99 are what your worst-affected users actually experience.

**Business metrics catch what infrastructure metrics cannot.** Every dashboard green while nobody can complete a checkout is a real failure mode — a bad third-party integration, a broken feature flag, a validation rule rejecting everything. An alert on orders per minute catches it; CPU utilisation never will.

**Alert fatigue is a real failure mode.** If the on-call phone buzzes forty times a night, people stop reading it and the one real page gets missed. So alerts need to be actionable and tuned, and anything that fires regularly without needing action should be deleted or converted into a dashboard.

**One incident-time tool worth naming:** `/actuator/loggers` lets you raise a specific package to DEBUG at runtime, with no redeploy, and lower it again afterwards. That is invaluable when you need more detail from production immediately:

```bash
curl -X POST http://host/actuator/loggers/com.example.payment \
     -H 'Content-Type: application/json' -d '{"configuredLevel":"DEBUG"}'
```

**Secure the endpoints in production.** Actuator exposes real internals, so `/health` is open for the load balancer and everything else sits behind authentication or on a separate management port not routed publicly.
