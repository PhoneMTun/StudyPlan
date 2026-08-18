The purpose of an **Elastic Load Balancer** in AWS is to give me a single stable endpoint in front of a pool of targets — with health checks, multi-AZ resilience, and TLS termination. On our ECS order platform that was an ALB in public subnets, tasks in private ones, ACM on the listener.

**High availability.** Without a load balancer, one instance is a single point of failure. The ELB continuously health checks its targets and stops routing to any that fail, so a crashed instance stops receiving traffic within seconds rather than serving errors. Spanning multiple availability zones means the loss of an entire data centre doesn't take you down.

**Horizontal scalability.** One stable endpoint in front of a changing set of instances. I can scale from 3 to 30 targets without clients knowing. Combined with an Auto Scaling Group or ECS service, targets register and deregister automatically as capacity changes.

**A single stable entry point.** Clients use one DNS name. Instances come and go with different private IPs, and nothing on the client side changes. This is what makes immutable, disposable infrastructure possible — I replace instances rather than maintaining them. Route 53 alias record points at the ALB. That's `api.example.com` for the whole platform.

**TLS termination.** The ELB holds the certificate from ACM — free and auto-renewing — and decrypts inbound traffic. My application doesn't manage certificates or spend CPU on TLS. Certificate rotation becomes an infrastructure concern rather than a deployment event.

**Content-based routing on ALB.** Route by path, host header, HTTP header, or query string. `/api/orders/*` to the order service and `/api/employees/*` to the employee service on one hostname. This is what lets one entry point serve a whole microservices platform.

```yaml
HttpsListener:
  Type: AWS::ElasticLoadBalancingV2::Listener
  Properties:
    LoadBalancerArn: !Ref Alb
    Port: 443
    Protocol: HTTPS
    Certificates:
      - CertificateArn: !Ref AcmCert
    DefaultActions:
      - Type: forward
        TargetGroupArn: !Ref DefaultTg
```

That's the listener. Rules on top of it map path patterns to target groups. Health checks live on the target group, not the load balancer — `/actuator/health`, 15 second interval, 200 is healthy.

**Zero-downtime deployments.** Connection draining — deregistration delay — lets in-flight requests finish while new ones stop arriving at a task being replaced. Health-check gating means a new instance receives traffic only once it's genuinely ready. Together they make rolling deployments graceful rather than error-producing. We set deregistration delay to 30 seconds and ECS `healthCheckGracePeriodSeconds` to 120 for Spring Boot.

**Security boundary.** The ELB sits in public subnets. Application instances sit in private subnets with security groups allowing traffic only from the load balancer's security group on 8080. Instances aren't reachable from the internet at all. Add WAF for common attack patterns and Shield for DDoS protection.

**Observability.** Access logs to S3, CloudWatch metrics for request count, target response time, healthy and unhealthy host counts, and 4xx/5xx broken down by whether the error came from the load balancer or the target — a genuinely useful distinction when debugging 502s.

```mermaid
flowchart LR
  Users["Clients"] --> R53["Route 53"]
  R53 --> ALB["ALB · public subnets · TLS · WAF"]
  ALB -->|"health checks /actuator/health"| T1["ECS Task · AZ-a · private subnet"]
  ALB --> T2["ECS Task · AZ-b · private subnet"]
  ALB -.->|"unhealthy: removed"| T3["Failing task"]
  T1 --> DB[("RDS Multi-AZ · private subnets")]
```

```bash
aws elbv2 describe-target-health --target-group-arn arn:aws:elasticloadbalancing:...:targetgroup/order-service/abc
aws elbv2 describe-load-balancers --names prod-alb
```

If a target is `unhealthy`, I read the reason code before I open application logs. Timeout is usually security group or the wrong port. `5xx` from the target is the app — often RDS.

Concepts I actually work with. **Target group** — the set of targets plus the health check configuration. **Listener and rules** — a listener on port 443 with rules mapping conditions to target groups. **Cross-zone load balancing** — distributes evenly across all targets in all AZs, on by default for ALB. **Sticky sessions** — supported, but a workaround for stateful applications. The better answer is stateless services with JWT authentication, which is what we did.

An ELB turns a set of disposable instances into a highly available service. It's the foundation that horizontal scaling and rolling deployments both depend on.
