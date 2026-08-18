ELB — Elastic Load Balancing — is the service that sits in front of my targets and spreads incoming traffic across them. Those targets can be EC2 instances, ECS tasks, Lambda functions, or IP addresses, spread across availability zones. What I actually get from it is high availability, health-based routing, TLS termination, and a single stable DNS name while the things behind it come and go.

There are four kinds, and I'd explain them by the layer they operate at, because that's how the interviewer is thinking about it.

**Application Load Balancer** is Layer 7 — HTTP and HTTPS. This is what we used on our ECS order platform. It can route on path, host header, query string, and HTTP method. It speaks HTTP/2, WebSockets, and gRPC. If I need `/api/orders/*` to go to one service and `/api/employees/*` to another, ALB is the answer. An NLB can't do that because it never looks at the HTTP layer.

**Network Load Balancer** is Layer 4 — TCP and UDP. I'd reach for it when I need extreme throughput, ultra-low latency, or a static IP per AZ that a partner can whitelist. NLB preserves the client source IP natively. With ALB the real IP arrives in `X-Forwarded-For`, which is a detail that bites you if you forget to tell Spring Boot about forwarded headers.

**Gateway Load Balancer** routes traffic transparently through third-party appliances — firewalls, IDS. Niche, but worth knowing the name so you don't freeze if they list four.

**Classic Load Balancer** is the original ELB. Legacy. I'd mention it only to say migrate to ALB or NLB. No path-based routing, no modern target groups.

On our setup the ALB sat in public subnets and the ECS tasks sat in private ones. The ALB's security group was the only thing allowed to reach the tasks on 8080. Health checks hit `/actuator/health`, so "healthy" meant the service could actually reach RDS, not just that the JVM process was running.

Two concepts I'd name from hands-on use. **Target groups** — that's where the health check actually lives, not on the load balancer itself. And **connection draining**, which AWS calls deregistration delay. During a rolling deploy, in-flight requests finish on the old task while new ones stop going there. Getting those two right is the difference between zero-downtime in theory and dropped requests in practice.

Listener rules map conditions to target groups. A rule says: if the path is `/api/orders/*`, forward to the order-service target group. Default action catches anything that doesn't match. Here's the kind of thing I'd put in CloudFormation:

```yaml
HttpListener:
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

OrdersRule:
  Type: AWS::ElasticLoadBalancingV2::ListenerRule
  Properties:
    ListenerArn: !Ref HttpListener
    Priority: 10
    Conditions:
      - Field: path-pattern
        Values: ["/api/orders/*"]
    Actions:
      - Type: forward
        TargetGroupArn: !Ref OrderServiceTg
```

That HTTPS listener terminates TLS with an ACM certificate — free, auto-renewing, nothing to manage in the app. The ALB decrypts and forwards HTTP to the tasks on 8080. If I need encryption in transit all the way, I can re-encrypt to the target, but we didn't — the path from ALB to task never left the VPC.

Cross-zone load balancing is on by default for ALB, so traffic spreads evenly across all targets in all AZs rather than evenly per AZ. Sticky sessions exist, but I'd avoid them. Stateless services with JWT is what we ran.

A few CLI commands I'd actually use when something's wrong:

```bash
aws elbv2 describe-target-health --target-group-arn arn:aws:elasticloadbalancing:...:targetgroup/order-service/abc
aws elbv2 describe-listeners --load-balancer-arn arn:aws:elasticloadbalancing:...:loadbalancer/app/prod-alb/xyz
```

If targets show `unhealthy`, I look at the reason code — `Target.Timeout`, `Target.FailedHealthChecks` — before I start reading application logs. Often it's the security group, the wrong port, or `/actuator/health` not being on the path I thought.

ALB access logs go to S3 and tell you whether a 502 came from the ALB timing out or the target returning an error. That distinction is genuinely useful at 2am.
