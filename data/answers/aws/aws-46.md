**ELB (Elastic Load Balancing)** distributes incoming traffic across multiple targets — EC2 instances, ECS tasks, Lambda functions or IP addresses — in one or more availability zones. Its purpose is best explained through the problems it solves.

**1. High availability.** Without a load balancer, one instance is a single point of failure. The ELB continuously **health checks** its targets and stops routing to any that fail, so a crashed instance stops receiving traffic within seconds rather than serving errors. Spanning **multiple availability zones** means the loss of an entire data centre does not take you down — which is the single most important reason it exists.

**2. Horizontal scalability.** It provides one stable endpoint in front of a changing set of instances, so you can scale from 3 to 30 targets without clients knowing. Combined with an Auto Scaling Group or ECS service, targets register and deregister **automatically** as capacity changes.

**3. A single stable entry point.** Clients use one DNS name. Instances come and go with different private IPs, and nothing on the client side changes. This is what makes immutable, disposable infrastructure possible.

**4. TLS termination.** The ELB holds the certificate (from **ACM**, free and auto-renewing) and decrypts, so your application does not manage certificates or spend CPU on TLS. Certificate rotation becomes an infrastructure concern rather than a deployment.

**5. Content-based routing (ALB).** Route by path, host header, HTTP header or query string — `/api/orders/*` to one service and `/api/employees/*` to another. This is what lets one entry point serve a whole microservices platform.

**6. Zero-downtime deployments.** Two features make this work: **connection draining** (deregistration delay), which lets in-flight requests finish while new ones stop arriving, and health-check gating, which means a new instance receives traffic only once it is genuinely ready. Together they are what makes a rolling deployment graceful rather than error-producing.

**7. Security.** It is the boundary between public and private. The ELB sits in public subnets; instances sit in **private subnets** with security groups allowing traffic **only from the load balancer's security group**. So application instances are not reachable from the internet at all. Add **AWS WAF** for common attack patterns and **Shield** for DDoS protection.

**8. Observability.** Access logs to S3, and CloudWatch metrics for request count, target response time, healthy and unhealthy host counts, and 4xx/5xx broken down by whether the error came from the load balancer or the target — which is a genuinely useful distinction when debugging.

```mermaid
flowchart LR
  Users["Clients"] --> R53["Route 53"]
  R53 --> ALB["ALB · public subnets · TLS termination · WAF"]
  ALB -->|"health checks /actuator/health"| T1["Task · AZ-a · private subnet"]
  ALB --> T2["Task · AZ-b · private subnet"]
  ALB -.->|"unhealthy: removed from rotation"| T3["Task · failing"]
  T1 --> DB[("RDS Multi-AZ · private subnets")]
```

**The concepts you actually work with**, worth naming:

- **Target group** — the set of targets plus the health check configuration. This is the object you configure, not the load balancer itself, and the ALB routes to it based on listener rules.
- **Listener and rules** — a listener on port 443 with rules mapping conditions to target groups.
- **Health check** — path, interval, timeout, and healthy/unhealthy thresholds. Ours pointed at `/actuator/health`, so the load balancer's view of health reflected whether the application could actually reach its database.
- **Cross-zone load balancing** — distributes evenly across all targets in all AZs rather than evenly per AZ; on by default for ALB.
- **Sticky sessions** — supported, but a workaround for stateful applications. The better answer is stateless services with JWT authentication, which is what we did.

**How I would summarise it:** an ELB is what turns a set of disposable instances into a highly available service. It gives you a stable endpoint, automatic removal of unhealthy targets, multi-AZ resilience, TLS termination and zero-downtime deployments — and it is the foundation that horizontal scaling and rolling deployments both depend on.
