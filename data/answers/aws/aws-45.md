This is a good question because the expected answer is "we should have used AWS API Gateway" — and the real answer is that both exist for different jobs, and often you use both.

**When AWS API Gateway is the right choice:** low-traffic APIs, Lambda backends, when you want managed API keys and usage plans for third-party consumers, request validation at the edge, built-in caching, or when I don't want to operate anything. It's fully managed, scales automatically, and integrates natively with Cognito, WAF, and Lambda authorisers.

**Why we ran Spring Cloud Gateway instead**, on our ECS order platform:

**Cost at volume — the strongest reason.** API Gateway charges per request — roughly $3.50 per million for REST APIs, $1.00 for HTTP APIs — plus data transfer. At tens of millions of requests a month that becomes a significant line item. An ALB plus a couple of small gateway ECS tasks costs a largely fixed amount regardless of request count. There's a crossover point, and above it self-hosting is materially cheaper.

**Custom logic that doesn't fit API Gateway's model.** Our gateway did request enrichment, custom header propagation, correlation ID generation and propagation via MDC, dynamic routing based on internal service metadata from Eureka, and response aggregation across services. Doing that in API Gateway means Velocity mapping templates — effectively untestable logic living in infrastructure configuration — or a Lambda authoriser plus Lambda transformations, adding latency, cost, and complexity for each. In Spring Cloud Gateway it's a Java filter that we unit test like any other code.

```java
@Bean
public RouteLocator routes(RouteLocatorBuilder builder) {
    return builder.routes()
        .route("orders", r -> r.path("/api/orders/**")
            .filters(f -> f.filter(jwtValidationFilter)
                           .filter(rateLimitFilter)
                           .addRequestHeader("X-Correlation-Id", correlationId()))
            .uri("lb://order-service"))
        .build();
}
```

That's JWT, rate limiting, correlation id, and Eureka resolution in one place. The `lb://` prefix is client-side load balancing against the registry. API Gateway would route to a fixed URL or a VPC Link, which means going through an ALB anyway — an extra hop and two places holding routing configuration.

**Same technology as the rest of the platform.** Java, Spring, the same testing framework, the same CI pipeline, the same observability setup, the same skills across the team. Nobody needed to learn a second configuration model, and a change to routing was a normal pull request reviewed like any other code change.

**Local development and testability.** The whole stack, including the gateway, ran on a laptop with Docker Compose. Testing API Gateway configuration locally means SAM Local or deploying to a dev environment — a slower feedback loop.

**Portability.** The gateway isn't tied to AWS. If there's any prospect of running elsewhere, a Spring Cloud Gateway container runs anywhere.

**The honest trade-offs I'd acknowledge.** It's another service to operate and keep highly available — a single point of failure that must run as multiple replicas across AZs. We had to implement rate limiting ourselves with a Redis-backed filter rather than getting usage plans for free. And we owned patching, scaling, and monitoring of the gateway itself.

If we had used API Gateway in front of Lambda, the IAM would look like this — worth knowing even though we didn't:

```yaml
Api:
  Type: AWS::ApiGateway::RestApi
  Properties:
    Name: order-public-api
LambdaPermission:
  Type: AWS::Lambda::Permission
  Properties:
    FunctionName: !Ref SomeFn
    Action: lambda:InvokeFunction
    Principal: apigateway.amazonaws.com
    SourceArn: !Sub arn:aws:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/*
```

That's inbound permission on the function, not the execution role. Different direction from "can this function read DynamoDB."

**Where I'd choose differently.** API Gateway for a low-traffic API, a Lambda backend, or a public API needing API keys and usage plans for external developers. A self-hosted gateway for high steady traffic with custom cross-cutting logic and a team already invested in the stack. Just an ALB if all I need is path-based routing and TLS termination — no gateway at all, and for a small number of services that's often sufficient. Both together is genuinely common: API Gateway at the edge for authentication, throttling, and WAF, forwarding to an internal ALB or gateway for service routing.

This is a build-versus-buy decision driven by request volume, how much custom logic sits at the edge, and how much operational work the team can absorb. I wouldn't defend the self-hosted choice as universally right — for a new project at moderate volume, API Gateway would be the sensible default.
