This is a good question because the expected answer is "we should have used AWS API Gateway" — and the real answer is that both exist for different jobs, and often you use both.

**When AWS API Gateway is the right choice:** low-traffic APIs, Lambda backends, when you want managed API keys and usage plans for third-party consumers, request validation at the edge, built-in caching, or when you do not want to operate anything. It is fully managed, scales automatically, and integrates natively with Cognito, WAF and Lambda authorisers.

**Why we ran Spring Cloud Gateway instead:**

**1. Cost at volume — the strongest reason.** API Gateway charges **per request** (roughly $3.50 per million for REST APIs, $1.00 for HTTP APIs) plus data transfer. At tens of millions of requests a month that becomes a significant line item. An ALB plus a couple of small gateway tasks costs a largely **fixed** amount regardless of request count. There is a crossover point, and above it self-hosting is materially cheaper.

**2. Custom logic that does not fit API Gateway's model.** Our gateway did request enrichment, custom header propagation, correlation id generation, dynamic routing based on internal service metadata, and response aggregation across services. Doing that in API Gateway means either **Velocity mapping templates** — which are effectively untestable logic living in infrastructure configuration — or a Lambda authoriser plus Lambda transformations, adding latency, cost and complexity for each. In Spring Cloud Gateway it is a Java filter that we unit test like any other code.

**3. It is the same technology as the rest of the platform.** Java, Spring, the same testing framework, the same CI pipeline, the same observability setup, the same skills across the team. Nobody needed to learn a second configuration model, and a change to routing was a normal pull request. That consistency has real value.

**4. Integration with our service discovery.** The gateway resolved `lb://order-service` through Eureka with client-side load balancing. API Gateway routes to a fixed URL or a VPC Link, which means going through an ALB anyway — so we would have had an extra hop and two places holding routing configuration.

**5. Local development and testability.** The whole stack, including the gateway, ran on a laptop with Docker Compose. Testing API Gateway configuration locally means SAM Local or deploying to a dev environment, which is a slower loop.

**6. Portability.** The gateway is not tied to AWS, which matters if there is any prospect of running elsewhere.

**The honest trade-offs**, which is what makes the answer credible:

| | **AWS API Gateway** | **Spring Cloud Gateway (self-hosted)** |
| --- | --- | --- |
| Operations | **Fully managed** | You run, patch, scale and monitor it |
| Cost model | **Per request** — cheap at low volume | Largely **fixed** — cheaper at high volume |
| Scaling | Automatic, unlimited | You configure autoscaling |
| Custom logic | Mapping templates or Lambda | **Ordinary Java code** |
| Availability | AWS's problem | **Your problem** — it becomes a single point of failure you must make redundant |
| Native features | Usage plans, API keys, WAF, caching, Cognito | Implement or integrate yourself |
| Lock-in | AWS-specific | Portable |

The genuine disadvantages of the self-hosted choice are worth stating: it is **another service to operate and keep highly available**, it is a single point of failure that must run as multiple replicas across availability zones, and we had to implement rate limiting ourselves (Redis-backed) rather than getting usage plans for free.

**Where I would choose differently:**

- **API Gateway** for a low-traffic API, a Lambda backend, or a public API needing API keys and usage plans for external developers.
- **A self-hosted gateway** for high, steady traffic with custom cross-cutting logic and a team already invested in the stack.
- **Just an ALB** if all you need is path-based routing and TLS termination — no gateway at all. This is the option people forget, and for a small number of services it is often sufficient.
- **Both**, which is genuinely common: API Gateway at the edge for authentication, throttling and WAF, forwarding to an internal gateway or ALB for service routing.

The framing I would end on: this is a build-versus-buy decision driven by request volume, how much custom logic sits at the edge, and how much operational work the team can absorb. I would not defend the self-hosted choice as universally right — for a new project at moderate volume, API Gateway would be the sensible default.
