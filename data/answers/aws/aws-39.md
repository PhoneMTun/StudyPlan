**AWS API Gateway** sits in front of your backend and provides the HTTP interface: routing, authorisation, throttling, validation, transformation and caching.

**The first decision is which API type**, and it matters more than anything else:

| Type | Protocol | Features | Cost | Use for |
| --- | --- | --- | --- | --- |
| **HTTP API** | HTTP | Routing, JWT authorisers, CORS. **Lower latency** | ~**70% cheaper** | **The default now** for straightforward REST APIs |
| **REST API** | HTTP | Everything: request validation, transformation templates, API keys, usage plans, WAF, caching, private endpoints | Higher | When you need those specific features |
| **WebSocket API** | WS | Bidirectional | — | Real-time push |

The honest recommendation is **HTTP API unless you need a REST API feature**, because it is cheaper and faster. REST API earns its cost when you need request/response transformation, usage plans with API keys, or a private API inside a VPC.

**Configuring it — the structure:**

```yaml
# SAM: an HTTP API with a JWT authorizer, fronting a Lambda
Resources:
  OrdersApi:
    Type: AWS::Serverless::HttpApi
    Properties:
      StageName: prod
      Auth:
        DefaultAuthorizer: CognitoJwt
        Authorizers:
          CognitoJwt:
            IdentitySource: "$request.header.Authorization"
            JwtConfiguration:
              issuer: https://cognito-idp.us-east-1.amazonaws.com/us-east-1_abc123
              audience: [ "my-app-client-id" ]
      CorsConfiguration:
        AllowOrigins: [ "https://app.example.com" ]
        AllowMethods: [ GET, POST, PUT, DELETE ]
        AllowHeaders: [ Authorization, Content-Type ]
      Throttle:
        BurstLimit: 200
        RateLimit: 100
      AccessLogSettings:
        DestinationArn: !GetAtt ApiLogGroup.Arn
        Format: '{"requestId":"$context.requestId","status":"$context.status","latency":"$context.responseLatency","path":"$context.path"}'

  GetOrderFunction:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: java17
      Handler: com.example.GetOrderHandler::handleRequest
      Events:
        GetOrder:
          Type: HttpApi
          Properties:
            ApiId: !Ref OrdersApi
            Path: /orders/{orderId}
            Method: GET
```

**The pieces you configure, and why each matters:**

**1. Routes and integrations.** A route (`GET /orders/{orderId}`) maps to an integration — a Lambda, an HTTP endpoint, or an AWS service directly. Two integration styles are worth distinguishing: **Lambda proxy integration** (`AWS_PROXY`) passes the whole request through and expects a specific response shape, and is what you want in almost all cases; non-proxy integration uses mapping templates to transform the request, which is powerful but is Velocity templates in your infrastructure, and hard to test.

**2. Authorisation** — four options:
- **JWT authorizer** (HTTP API) or **Cognito authorizer** (REST API) — validates the token at the gateway, so your function never sees an unauthenticated request. The cheapest and simplest option.
- **Lambda authorizer** — a function you write that returns an IAM policy document, for custom logic. Cache the result (`ResultTtlInSeconds`) or you pay for an extra invocation on every request.
- **IAM authorisation** — SigV4-signed requests, for service-to-service calls.
- **API keys with usage plans** — for identifying and throttling third-party consumers. Note that an API key is **not authentication**; it is a quota identifier, and treating it as a credential is a mistake.

**3. Throttling and quotas** — a rate and burst limit per stage, per route or per API key. This is your protection against a client hammering the API and against runaway Lambda cost.

**4. Request validation** (REST API) — a JSON Schema model rejecting malformed requests at the gateway, so your function is never invoked for a bad payload. That saves both cost and code.

**5. Stages and stage variables** — `dev`, `test`, `prod` as separate stages of the same API, with stage variables pointing each at the right Lambda alias or backend.

**6. Custom domain and certificate** — a domain from Route 53 with an ACM certificate, plus base path mapping, so consumers see `api.example.com/orders` rather than the generated `execute-api` URL.

**7. Caching** (REST API) — response caching at the gateway with a TTL, keyed on path and query parameters. For read-heavy endpoints this cuts both latency and backend cost significantly.

**8. Logging and monitoring** — access logs in a structured format to CloudWatch, execution logging for debugging, X-Ray tracing, and metrics on 4xx, 5xx, latency and integration latency. The distinction between `Latency` and `IntegrationLatency` is useful: the gap between them is gateway overhead.

**The details that catch people out:**

- **CORS must be configured on the gateway**, not just in your application, and the `OPTIONS` preflight must be handled. This is the most common reason a browser call fails while curl works.
- **The proxy response shape is mandatory.** A Lambda proxy integration must return `statusCode`, `headers` and a string `body`. Returning an object rather than a serialised string produces a 502.
- **`{proxy+}` greedy paths** let one Lambda handle a whole subtree, which is how Spring Boot on Lambda works via `aws-serverless-java-container` — though I would question running a full Spring context on Lambda because of cold starts.
- **The default 29-second integration timeout** is a hard ceiling on any request, regardless of the Lambda timeout.
- **API Gateway is regional by default**; an **edge-optimised** endpoint fronts it with CloudFront for global clients.

**The question worth pre-empting:** for our main REST APIs we used an **ALB in front of ECS** rather than API Gateway plus Lambda, because the traffic was steady and high-volume, where API Gateway's per-request pricing is more expensive than an ALB, and Java cold starts were unacceptable. API Gateway plus Lambda was the right choice for the low-traffic internal utility APIs. Being able to explain that trade-off is more valuable than knowing every configuration option.
