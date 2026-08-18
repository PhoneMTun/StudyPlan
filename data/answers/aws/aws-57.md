In API Gateway, a **stage** is a named deployment of your API — typically dev, test, or prod. The URL path includes it: `https://abc123.execute-api.us-east-1.amazonaws.com/prod/orders/42` — that `prod` segment is the stage.

Each stage has its own throttling limits, caching configuration, logging and tracing levels, WAF association, and custom domain base path mapping. A change to the API definition isn't live until I create a deployment and associate it with a stage. That's what lets me promote the same API definition through environments without duplicating the resource definitions.

**Stage variables** are name-value pairs on a stage that act like environment config for the API. The main use is pointing the same API definition at different backends per environment:

```yaml
# dev stage: lambdaAlias = "dev"
# prod stage: lambdaAlias = "prod"
# Integration URI:
arn:aws:lambda:us-east-1:123456789012:function:process-order:${stageVariables.lambdaAlias}
```

The integration URI resolves to the dev or prod Lambda alias depending on which stage received the request. Works for HTTP integrations too: `http://${stageVariables.backendHost}/orders`. Stage variables are readable in mapping templates and authorisers, but they're not secrets — credentials belong in Secrets Manager, not stage variables, because they're visible in the console and API output.

**Path variables** identify a specific resource and are part of the route. `/orders/{orderId}` captures `42` into `event.pathParameters.orderId`. In Spring that's `@PathVariable Long orderId`. A greedy `{proxy+}` captures everything below a point — how you run a whole Spring Boot app behind a single Lambda integration, forwarding all paths to one handler.

**Query string parameters** modify a collection request. `/orders?status=PENDING&page=2` lands in `event.queryStringParameters`. In Spring that's `@RequestParam String status` versus `@PathVariable` for path variables.

The REST rule I'd state: a path variable identifies a resource — `/orders/42` is one specific order. A query parameter filters or paginates a collection — `/orders?status=PENDING` is a filtered view of the collection. Putting a filter in the path or an identifier in a query string both work technically but read wrongly to other developers and make HTTP caching less clean.

Headers carry cross-cutting metadata like `Authorization`, `Content-Type`, and correlation IDs — not business parameters. API Gateway can validate required headers, map them to integration requests, and pass them through to Lambda.

**Follow-up: path variables versus query string parameters in practice.**

Path variables are required to identify the resource — `/orders/42` without the ID isn't a valid request. Query parameters are optional modifiers — `/orders/42?include=lineItems` adds detail to the response. API Gateway validates path variables as part of route matching; query parameters are passed through without validation unless I configure request validators on REST API.

Canary deployments on a stage route a percentage of traffic to a new deployment and shift gradually — 10% to the new version, monitor error rates, increase to 50%, then 100%. Same mechanism as Lambda aliases but at the API Gateway level.

Sensitive data in query strings appears in access logs, browser history, and referrer headers when users navigate away. That belongs in the request body or a header, never in the query string. API Gateway access logs will record it, and ALB access logs will too if the request passes through.

For our ECS-based APIs behind the ALB, we didn't use API Gateway stages — environment separation was different ALBs or different target groups per environment. But the path-versus-query distinction applied the same way in our Spring controllers.
