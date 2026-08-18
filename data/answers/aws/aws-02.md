**ELB (Elastic Load Balancing)** distributes incoming traffic across multiple targets — EC2 instances, ECS tasks, Lambda functions or IP addresses — in one or more availability zones. It gives you high availability, health-based routing, TLS termination and elastic scaling behind a single endpoint.

**The four kinds:**

**1. Application Load Balancer (ALB) — Layer 7 (HTTP/HTTPS).** The one you use for web applications and REST APIs.

- Routes on HTTP content: **path** (`/api/orders/*`), **host header** (`api.example.com`), HTTP headers, query strings, and source IP.
- Supports HTTP/2, WebSockets and gRPC.
- Targets can be instances, IPs, **Lambda functions**, or containers.
- Integrates with **AWS WAF**, and can perform authentication via Cognito or OIDC before the request ever reaches your application.
- TLS termination with certificates from ACM.

**2. Network Load Balancer (NLB) — Layer 4 (TCP/UDP/TLS).** For extreme performance and non-HTTP protocols.

- Handles **millions of requests per second** with ultra-low latency.
- Provides a **static IP per availability zone**, and supports Elastic IPs — which is what you need when a client must whitelist a fixed IP.
- **Preserves the client source IP** natively.
- Supports UDP, which the ALB does not.

**3. Gateway Load Balancer (GWLB) — Layer 3.** The newest type. It routes traffic transparently through a fleet of third-party virtual appliances — firewalls, intrusion detection, deep packet inspection — using the GENEVE protocol on port 6081. A security-infrastructure tool rather than an application one.

**4. Classic Load Balancer (CLB) — the previous generation.** Operates at both layer 4 and layer 7 but with far fewer features and no path-based routing. **Deprecated** — AWS recommends migrating to ALB or NLB. Mention it only to say it is legacy.

| | ALB | NLB | GWLB | CLB |
| --- | --- | --- | --- | --- |
| Layer | 7 (HTTP) | 4 (TCP/UDP) | 3 | 4 and 7 |
| Content-based routing | **Yes** | No | No | Very limited |
| Static IP | No (DNS name) | **Yes** | — | No |
| Performance | High | **Highest** | High | Moderate |
| Protocols | HTTP, HTTPS, HTTP/2, gRPC, WS | TCP, UDP, TLS | IP | HTTP, HTTPS, TCP |
| Use for | Web apps, microservices | Gaming, IoT, static IP needs | Security appliances | Legacy only |

**What we used and why:** an **ALB**, because we needed path-based routing to send `/api/orders/*` to one ECS service and `/api/employees/*` to another, TLS termination with an ACM certificate, and target-group health checks polling `/actuator/health` so unhealthy tasks were removed automatically. Multi-AZ, so losing an availability zone did not take us down.

**Two concepts worth naming**, because they show hands-on use:

- **Target groups.** The ALB routes to a target group, and health checks are configured on the target group, not the load balancer. This is the object you actually work with.
- **Connection draining (deregistration delay).** When a target is being removed, the ALB stops sending new requests but lets in-flight ones finish, which is what makes rolling deployments graceful rather than dropping requests.
