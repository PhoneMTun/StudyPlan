An Application Load Balancer is the Layer 7 HTTP/HTTPS load balancer in the ELB family — and it's what sat in front of our microservices on ECS. Because it parses the HTTP request, it can route on path, host header, query string, HTTP method, or source IP.

That content-based routing is what lets one ALB front an entire platform. An NLB can't do that because it never sees the HTTP layer — it forwards TCP packets without inspecting them.

In our setup `/api/orders/*` went to Order Service and `/api/employees/*` to Employee Service, all on one hostname behind a single ACM certificate. The ALB lived in public subnets. ECS tasks sat in private subnets with a security group allowing inbound only from the ALB's security group on port 8080.

Health checks hit `/actuator/health` so "healthy" meant the service could reach its database, not just that the JVM process was running. We configured a deregistration delay of 30 seconds for connection draining during rolling deploys — in-flight requests finished before the task was terminated.

```yaml
OrderTargetGroup:
  Type: AWS::ElasticLoadBalancingV2::TargetGroup
  Properties:
    Port: 8080
    Protocol: HTTP
    TargetType: ip
    VpcId: !Ref Vpc
    HealthCheckPath: /actuator/health
    HealthCheckIntervalSeconds: 15
    HealthyThresholdCount: 2
    UnhealthyThresholdCount: 3
    Matcher:
      HttpCode: 200
    TargetGroupAttributes:
      - Key: deregistration_delay.timeout_seconds
        Value: "30"
      - Key: slow_start.duration_seconds
        Value: "30"
```

`TargetType: ip` is what Fargate needs — each task gets an ENI with its own IP. `slow_start` ramps traffic to a newly registered JVM so it isn't slammed while the JIT is still warming up.

Beyond routing, the ALB terminates TLS with SNI for multiple domains on one load balancer. It supports HTTP/2, gRPC, and WebSockets natively. Weighted target groups enable canary deployments — 90% of traffic to the current task set, 10% to the new one. WAF integrates at the ALB level for SQL injection protection and rate-based rules.

Target types include EC2 instances, IP addresses, Lambda functions, and ECS tasks. Lambda as an ALB target means part of an API can be serverless behind the same hostname and certificate as the ECS services — useful for one or two endpoints that don't justify a running container.

Built-in authentication against Cognito or OIDC offloads login before the request reaches the application. The ALB validates the JWT and forwards the claims as headers — my Spring Boot app receives the user identity without implementing OAuth itself. We didn't use that; we validated JWT in Spring Cloud Gateway. Both are valid.

Two details from production. The real client IP arrives in `X-Forwarded-For`, not as the source IP of the TCP connection. Spring Boot needs `server.forward-headers-strategy: framework` or rate limiting and audit logs see the ALB's IP instead of the user's. We missed this initially and our rate limiter blocked all users because they appeared to come from one IP.

```yaml
server:
  forward-headers-strategy: framework
```

That's the one-liner that made access logs and rate limits honest.

For static IPs or extreme Layer 4 throughput — millions of requests per second, ultra-low latency — that's NLB territory. ALB is for HTTP content-based routing. They complement each other — NLB in front of ALB is a valid pattern when you need both static IPs and HTTP routing.

Getting deregistration delay and `healthCheckGracePeriodSeconds` on the ECS service wrong is the difference between zero-downtime deployment in theory and dropped requests in practice. We set those to 30 and 120 seconds respectively for our Spring Boot services.

```bash
aws elbv2 describe-target-health --target-group-arn arn:aws:elasticloadbalancing:...:targetgroup/order-service/abc
aws elbv2 describe-load-balancer-attributes --load-balancer-arn arn:aws:elasticloadbalancing:...:loadbalancer/app/prod-alb/xyz
```

If targets are `unhealthy`, I look at the reason before I open CloudWatch. Timeout usually means security group or the health path is wrong. `5xx` means the app is up but `/actuator/health` is failing — often RDS.

ALB access logs go to S3 and include request details — client IP, target processing time, response code, whether the error came from the ALB or the target. That distinction is genuinely useful when debugging 502s — was it the ALB timing out waiting for the target, or the target returning an error?
