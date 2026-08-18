An **Application Load Balancer** is the **Layer 7 (HTTP/HTTPS)** load balancer in the ELB family. Operating at layer 7 means it parses the HTTP request, which is what enables everything distinctive about it.

**What layer 7 gives you — content-based routing.** This is the headline capability:

| Route on | Example |
| --- | --- |
| **Path** | `/api/orders/*` → order service, `/api/employees/*` → employee service |
| **Host header** | `api.example.com` → API, `admin.example.com` → admin app |
| **HTTP header** | `X-Version: v2` → a canary target group |
| **Query string** | `?tenant=acme` → a tenant-specific target group |
| **HTTP method** | `POST` handled differently from `GET` |
| **Source IP** | Internal CIDR ranges routed separately |

That is what lets a single ALB front an entire microservices platform, which an NLB cannot do because it never sees the HTTP layer.

**The other capabilities:**

- **Target types**: instances, **IP addresses**, **Lambda functions**, and containers. Lambda as an ALB target means you can serve part of an API serverlessly behind the same hostname.
- **Protocols**: HTTP/1.1, **HTTP/2**, **gRPC** and **WebSockets**.
- **TLS termination** with an ACM certificate, plus **SNI** support so one ALB serves many domains each with its own certificate.
- **Built-in authentication** — the ALB can authenticate users against **Cognito** or any **OIDC** provider *before* the request reaches your application, which offloads login entirely.
- **Native actions** without a backend: fixed responses, and **HTTP-to-HTTPS redirects** as a listener rule.
- **Weighted target groups** — the mechanism for **blue-green and canary** deployments, shifting a percentage of traffic to a new version.
- **AWS WAF integration** for SQL injection, XSS and rate-based rules.
- **Sticky sessions** via a cookie, if you have a stateful application (though stateless is the better design).
- **Health checks per target group**, with configurable path, interval, thresholds and expected status codes.
- **Slow start** to ramp traffic gradually to a newly registered target, which matters for a JVM that needs to warm up.

**How I would describe our setup:**

```yaml
Listener:                                    # 443 with an ACM certificate
  Rules:
    - Priority: 10
      Conditions: [ { Field: path-pattern, Values: ["/api/orders/*"] } ]
      Actions:    [ { TargetGroupArn: !Ref OrderTargetGroup } ]
    - Priority: 20
      Conditions: [ { Field: path-pattern, Values: ["/api/employees/*"] } ]
      Actions:    [ { TargetGroupArn: !Ref EmployeeTargetGroup } ]

OrderTargetGroup:
  HealthCheckPath: /actuator/health
  HealthCheckIntervalSeconds: 30
  HealthyThresholdCount: 2
  UnhealthyThresholdCount: 3
  TargetGroupAttributes:
    - { Key: deregistration_delay.timeout_seconds, Value: 30 }   # connection draining
```

The ALB lived in **public subnets**; the ECS tasks lived in **private subnets** with a security group allowing inbound only from the ALB's security group. The health check hit `/actuator/health`, so the load balancer's notion of "healthy" reflected whether the service could actually reach its database — not merely whether the process was running.

**ALB versus NLB**, since it is the standard follow-up:

| | **ALB** | **NLB** |
| --- | --- | --- |
| Layer | 7 (HTTP) | 4 (TCP/UDP/TLS) |
| Content-based routing | **Yes** | No |
| Static IP | No — a DNS name | **Yes**, and Elastic IP support |
| Performance | High | **Millions of requests/sec, lower latency** |
| Client IP | Passed in `X-Forwarded-For` | **Preserved natively** |
| UDP | No | **Yes** |
| Use for | Web apps, REST APIs, microservices | Gaming, IoT, static-IP requirements, extreme throughput |

**Two details worth volunteering:**

**The `X-Forwarded-For` header** is how your application sees the real client IP, since the ALB terminates the connection. In Spring Boot you need `server.forward-headers-strategy: framework` (or `native`) for the framework to honour it — otherwise `request.getRemoteAddr()` returns the load balancer's IP, which breaks rate limiting and audit logging in a way that is easy to miss.

**Connection draining plus health-check gating is what makes rolling deployments graceful.** Without a deregistration delay, in-flight requests to a task being replaced are dropped. Without health-check gating and an adequate grace period, traffic reaches a JVM that has not finished starting. Getting both right is the difference between zero-downtime deployment in theory and in practice.
