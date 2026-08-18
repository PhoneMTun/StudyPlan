For logging on AWS I use CloudWatch Logs as the central place everything lands. Especially from ECS — you don't install an agent. You put the `awslogs` driver on the task definition, and everything the container writes to stdout and stderr shows up in a log group.

```json
"logConfiguration": {
  "logDriver": "awslogs",
  "options": {
    "awslogs-group": "/ecs/order-service",
    "awslogs-region": "us-east-1",
    "awslogs-stream-prefix": "ecs",
    "awslogs-create-group": "true"
  }
}
```

The thing that trips people up: the **task execution role** needs `logs:CreateLogStream` and `logs:PutLogEvents`. If that's missing, the task starts fine and produces no logs at all. I've spent time on that more than once.

Lambda is easier — every function automatically gets `/aws/lambda/<function-name>`. The execution role just needs the basic logging policy, which `AWSLambdaBasicExecutionRole` already has.

From EC2 you'd install the CloudWatch Agent and point it at specific files. And a lot of AWS services ship logs themselves — VPC Flow Logs, ALB access logs to S3, RDS, CloudTrail, API Gateway.

That's just getting logs *in*. Whether they're actually useful depends on what the app writes. We logged **structured JSON**, not free-text lines, so we could query fields instead of writing regex. And every line carried a **correlation id** from the MDC, so one user request could be followed across every service it touched.

```java
MDC.put("correlationId", correlationId);
try {
    chain.doFilter(request, response);
} finally {
    MDC.clear();   // threads are pooled — forget this and ids leak across requests
}
```

For querying I use CloudWatch Logs Insights. The queries I'd actually run in an incident:

```
fields @timestamp, @message, correlationId
| filter level = "ERROR"
| sort @timestamp desc
| limit 100
```

And to follow one request across services, you query multiple log groups at once and filter on the correlation id. You can also do `stats count(*) as errors by exceptionClass` or p95 latency by endpoint. That's the part that makes CloudWatch Logs a tool rather than a dumping ground.

To make it proactive, I put a **metric filter** on ERROR lines so they become a CloudWatch metric, then alarm on that. A spike pages us through SNS before anyone opens the console. During a deploy I'd also `aws logs tail /ecs/order-service --follow --filter-pattern ERROR`.

A few operational habits I'd mention because they bite you later. Log groups default to **never expire**, so set retention — we kept 30 days of app logs and exported audit logs to S3 for cheaper long-term storage. Never log secrets, tokens, or PII. Ingestion is priced per GB, so leaving DEBUG on in production is a real bill, not just noise. We used `/actuator/loggers` to bump a logger during an incident and turn it back down after.

If you outgrow Insights, subscription filters can stream to OpenSearch, Firehose, or a SIEM. We started with CloudWatch because there's nothing to run, and only added ELK when we needed richer search and dashboards.

If a task is running and the log group is empty, I check the execution role first, not the application code.
