I'll cover the same three layers we actually used — health, metrics, then logs and traces — and be clear about what we alerted on, because a dashboard nobody pages on isn't monitoring.

Health checks are the automated layer. Every service exposes Spring Boot Actuator's `/actuator/health`, which reports not only whether the process is alive but whether its dependencies — datasource, RabbitMQ, Redis, disk — are reachable.

```yaml
management:
  endpoint:
    health:
      probes:
        enabled: true       # /health/liveness and /health/readiness
      show-details: when-authorized
```

The important part is that this is wired into the infrastructure. The **ALB target group health check** and the **ECS container health check** both poll it, so an unhealthy Order Service task is removed from the load balancer and replaced automatically. Nobody watches it; it acts.

The two probes differ in consequence. Failing **liveness** restarts the container. Failing **readiness** just stops routing traffic. A service that has lost its database connection should stop taking traffic but shouldn't be killed in a loop.

On top of that, metrics and dashboards. Micrometer publishes to Prometheus, with Grafana dashboards per service showing request rate, latency percentiles, error rate by status code, JVM heap and GC, thread pools, and HikariCP pool saturation. CloudWatch covers the AWS layer — ECS CPU and memory, ALB target health and 5xx counts, RDS connections and read latency, SQS or RabbitMQ queue depth.

We also tracked **business metrics**, which is what catches the failures infrastructure metrics miss:

```java
meterRegistry.counter("orders.placed", "channel", order.channel()).increment();
meterRegistry.timer("orders.place").record(() -> doPlace(order));
```

Logs and traces sit underneath. ELK for centralised structured JSON logs with correlation ids, so one request can be followed across Order Service, Payment, and Notification. Zipkin or X-Ray for distributed tracing, which is how you answer "where did the four seconds go."

What we actually alerted on, and where it went. 5xx error rate sustained above baseline went to PagerDuty. **p95 and p99 latency** above the SLA, also PagerDuty. Health check failures or a crash loop, PagerDuty. Heap after GC, CPU, connection pool above 85% started on Slack and escalated. Queue depth and consumer lag growing steadily — Slack. Dead letter queue depth, any non-zero — Slack. Circuit breaker opening — Slack. And **orders per minute dropping** below the expected floor — PagerDuty. That last one is the one I'd name first if they only let me pick a few.

Three points that make this real rather than a tool list.

**Alert on percentiles, not averages.** An average response time of 200ms is compatible with 5% of users waiting eight seconds. p95 and p99 are what your worst-affected users actually experience.

**Business metrics catch what infrastructure metrics cannot.** Every dashboard green while nobody can complete a checkout is a real failure mode — a bad third-party integration, a broken feature flag, a validation rule rejecting everything. An alert on orders per minute catches it; CPU utilisation never will.

**Alert fatigue is a real failure mode.** If the on-call phone buzzes forty times a night, people stop reading it and the one real page gets missed. So alerts need to be actionable and tuned, and anything that fires regularly without needing action should be deleted or converted into a dashboard.

One incident-time tool worth naming: `/actuator/loggers` lets you raise a specific package to DEBUG at runtime, with no redeploy, and lower it again afterwards:

```bash
curl -X POST http://host/actuator/loggers/com.example.payment \
     -H 'Content-Type: application/json' -d '{"configuredLevel":"DEBUG"}'
```

And I'd secure the endpoints in production. Actuator exposes real internals, so `/health` is open for the load balancer and everything else sits behind authentication or on a separate management port not routed publicly.
