**A stage** in API Gateway is a named deployment of your API — typically `dev`, `test`, `uat` and `prod`. Each stage has its own invoke URL, its own configuration, and its own snapshot of the API definition. It is how one API definition serves multiple environments.

```
https://abc123.execute-api.us-east-1.amazonaws.com/dev/orders/42
https://abc123.execute-api.us-east-1.amazonaws.com/prod/orders/42
                                                   ^^^^ the stage
```

Each stage independently configures throttling limits, caching, logging and tracing levels, a WAF association, and a custom domain base path mapping.

**Stage variables** are name-value pairs attached to a stage, acting like environment variables for the API configuration. Their main use is pointing the same API definition at different backends per stage:

```
Stage: dev   → stageVariables.lambdaAlias = "dev"
Stage: prod  → stageVariables.lambdaAlias = "prod"
```

```
# In the integration URI — resolved per stage
arn:aws:lambda:us-east-1:123456789012:function:process-order:${stageVariables.lambdaAlias}

# Or for an HTTP integration
http://${stageVariables.backendHost}/orders
```

They are readable in a mapping template or a Lambda authoriser via `$stageVariables.name`, and in the event context. The important limitation to note: they are **not secrets** — they are plain configuration visible in the console, so credentials belong in Secrets Manager, not in a stage variable.

**Now the three ways data arrives in a request**, since the sub-questions ask about path variables and query string parameters:

| | **Path variable** | **Query string parameter** | **Stage variable** |
| --- | --- | --- | --- |
| Example | `/orders/{orderId}` → `/orders/42` | `/orders?status=PENDING&page=2` | Configured on the stage |
| Set by | The **client**, as part of the URL path | The **client**, after `?` | **You**, in the stage configuration |
| Identifies | **A specific resource** | **Filtering, sorting, pagination** | The environment |
| Required? | Yes — part of the route | Usually optional | N/A |
| Changes per request | Yes | Yes | **No** — fixed per stage |

**Path variables** identify a resource and are part of the route definition. They are captured with braces and passed through in the event:

```
GET /orders/{orderId}/items/{itemId}
→ event.pathParameters = { "orderId": "42", "itemId": "7" }
```

A **greedy path variable**, `{proxy+}`, captures everything below a point, which is how a single Lambda handles a whole subtree — the mechanism behind running a Spring Boot application on Lambda.

```java
@GetMapping("/orders/{orderId}")                    // Spring equivalent
public OrderDto get(@PathVariable Long orderId) { }
```

**Query string parameters** carry optional modifiers — filtering, sorting, pagination:

```
GET /orders?status=PENDING&sort=createdAt,desc&page=0&size=20
→ event.queryStringParameters = { "status": "PENDING", "page": "0", "size": "20" }
```

```java
@GetMapping("/orders")                              // Spring equivalent
public Page<OrderDto> search(@RequestParam(required = false) OrderStatus status,
                             Pageable pageable) { }
```

**The REST design rule worth stating**, because it is what an interviewer is really checking: a **path variable identifies a resource**, a **query parameter modifies a collection request**. `/orders/42` is one specific order; `/orders?status=PENDING` is a filtered view of the collection. Putting a filter in the path (`/orders/pending`) or an identifier in a query string (`/orders?id=42`) both work technically but read wrongly and make caching and routing less clean.

**Two related mechanisms**, for completeness: **headers** carry cross-cutting metadata such as `Authorization`, `Content-Type` and correlation ids — not business parameters; and the **request body** carries the payload for `POST`, `PUT` and `PATCH`. A common mistake is putting sensitive data in a query string, where it appears in access logs, browser history and referrer headers — that belongs in the body or a header.

**How stages fit into deployment:** a change to an API is not live until you **create a deployment and associate it with a stage**. That is what allows you to promote the same API definition through environments, and to use **canary deployments** on a stage — routing a percentage of traffic to a new deployment and shifting gradually.
