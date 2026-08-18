For serverless APIs I'd typically use **API Gateway HTTP APIs** — about 70% cheaper and lower latency than REST APIs, and the default now for straightforward REST. REST API earns its cost when I need request validation, usage plans with API keys, WAF integration, response caching, or private endpoints inside a VPC.

Here's what I'd actually configure:

```yaml
OrdersApi:
  Type: AWS::Serverless::HttpApi
  Properties:
    StageName: prod
    Auth:
      DefaultAuthorizer: CognitoJwt
      Authorizers:
        CognitoJwt:
          IdentitySource: $request.header.Authorization
          JwtConfiguration:
            issuer: https://cognito-idp.us-east-1.amazonaws.com/us-east-1_abc123
            audience: [ "my-app-client-id" ]
    CorsConfiguration:
      AllowOrigins: [ "https://app.example.com" ]
      AllowMethods: [ GET, POST, PUT, DELETE, OPTIONS ]
      AllowHeaders: [ Authorization, Content-Type, X-Correlation-Id ]
```

A route like `GET /orders/{orderId}` maps to a Lambda integration. JWT authorisation validates the token at the gateway so my function never sees an unauthenticated request — it only runs for valid tokens. Throttling per stage protects against runaway Lambda cost from a misconfigured client or a denial-of-service attempt.

Custom domain with an ACM certificate so consumers see `api.example.com` not the generated `abc123.execute-api.us-east-1.amazonaws.com` URL. Route 53 alias record pointing at the API Gateway domain name.

Details that caught me out in practice. **CORS must be configured on the gateway**, not just in the Spring application. The OPTIONS preflight request must be handled by API Gateway or the browser call fails while curl works fine. **Lambda proxy integration** must return a response with `statusCode`, `headers`, and a string `body` — returning a plain object produces a 502. **The default 29-second integration timeout** is a hard ceiling regardless of what I set as the Lambda timeout. If my function takes 30 seconds, API Gateway times out at 29.

For request validation on REST API, I'd define models and validators so malformed requests get a 400 at the gateway before Lambda is invoked — saves invocation cost and gives the client a clear error.

For our main REST APIs we used an ALB in front of ECS — steady high-volume traffic where API Gateway per-request pricing is more expensive, and Java cold starts on Lambda were unacceptable for user-facing endpoints. API Gateway was the right tool for the one small internal utility with low, sporadic traffic.

If someone asks about WebSocket APIs — API Gateway supports those too for real-time bidirectional communication, with `$connect`, `$disconnect`, and `$default` routes. Different use case from REST but same gateway service.

Deployment stages let me promote the same API definition through dev, test, and prod with different stage variables pointing at different Lambda aliases or backend URLs.
