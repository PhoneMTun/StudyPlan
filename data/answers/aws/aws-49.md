**CloudWatch Logs** is the AWS-native centralised logging service. The model is three levels: a **log group** per application (`/ecs/order-service`), **log streams** within it (usually one per container instance or Lambda execution environment), and **log events** — the individual lines with timestamps.

**Getting logs into it:**

**1. From ECS — the `awslogs` log driver.** One block of configuration in the task definition, and everything the container writes to stdout and stderr is centralised. There is no agent to install:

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

This requires the **task execution role** to have `logs:CreateLogStream` and `logs:PutLogEvents` — a common cause of a task starting but producing no logs.

**2. From Lambda — automatic.** Every function gets `/aws/lambda/<function-name>` with no configuration. The execution role needs the basic logging permissions, which the managed `AWSLambdaBasicExecutionRole` policy provides.

**3. From EC2 — the CloudWatch Agent**, configured to tail specific files.

**4. From AWS services directly** — VPC Flow Logs, ALB access logs (via S3), RDS logs, CloudTrail, and API Gateway access logs.

**The application side, which is what actually determines whether the logs are useful.** Log **structured JSON**, not free text, so fields are queryable rather than needing regex extraction:

```xml
<appender name="JSON" class="ch.qos.logback.core.ConsoleAppender">
    <encoder class="net.logstash.logback.encoder.LogstashEncoder">
        <includeMdcKeyName>correlationId</includeMdcKeyName>
        <customFields>{"service":"order-service","env":"${ENVIRONMENT}"}</customFields>
    </encoder>
</appender>
```

And put a **correlation id in the MDC** so every line carries it and one request can be followed across every service it touched:

```java
MDC.put("correlationId", correlationId);
try {
    chain.doFilter(request, response);
} finally {
    MDC.clear();          // essential: threads are pooled
}
```

**Querying — CloudWatch Logs Insights.** This is the part worth demonstrating, because it is what makes CloudWatch Logs usable rather than a place logs go to die:

```
fields @timestamp, @message, correlationId
| filter level = "ERROR"
| sort @timestamp desc
| limit 100
```

```
# Follow one request across every service
fields @timestamp, service, @message
| filter correlationId = "a1b2c3d4-..."
| sort @timestamp asc
```

```
# Error counts grouped by exception type
filter level = "ERROR"
| stats count(*) as errors by exceptionClass
| sort errors desc
```

```
# p95 latency by endpoint
filter ispresent(durationMs)
| stats pct(durationMs, 95) as p95, count(*) as calls by path
| sort p95 desc
```

Insights can query across **multiple log groups at once**, which is how you trace a request through several services in a single query.

**Turning logs into alerts — metric filters.** This is the feature that makes CloudWatch Logs proactive rather than purely forensic. A metric filter extracts a numeric metric from log lines, and you alarm on it:

```yaml
ErrorMetricFilter:
  Type: AWS::Logs::MetricFilter
  Properties:
    LogGroupName: /ecs/order-service
    FilterPattern: '{ $.level = "ERROR" }'
    MetricTransformations:
      - MetricNamespace: OrderService
        MetricName: ErrorCount
        MetricValue: "1"

ErrorAlarm:
  Type: AWS::CloudWatch::Alarm
  Properties:
    MetricName: ErrorCount
    Namespace: OrderService
    Statistic: Sum
    Period: 300
    Threshold: 10
    ComparisonOperator: GreaterThanThreshold
    AlarmActions: [ !Ref AlertTopic ]         # SNS → PagerDuty or Slack
```

**Live tailing** during a deployment or an incident:

```bash
aws logs tail /ecs/order-service --follow --since 10m --filter-pattern ERROR
```

**The operational points worth stating:**

- **Set retention.** Log groups default to **never expire**, and log storage costs accumulate quietly. We used 30 days for application logs and longer for audit logs, with **export to S3** for anything needing long-term retention at a much lower cost.
- **Never log secrets, tokens or PII**, since logs are replicated, retained and searchable by more people than the database is.
- **Log ingestion is priced per GB**, so debug-level logging left on in production is a real cost as well as noise. Use `/actuator/loggers` to raise a level temporarily during an incident and lower it afterwards.
- **Subscription filters** can stream logs on to Kinesis, Firehose, Lambda or OpenSearch, which is the path if you outgrow Insights or need to feed Splunk or a SIEM.
- **CloudWatch Logs versus ELK:** CloudWatch is far simpler — nothing to run, native integration, no cluster to size — but Insights is less capable than Kibana for complex analysis and visualisation. We used both: CloudWatch for AWS and Lambda logs, ELK for rich application log analysis. If I were starting today I would begin with CloudWatch Logs and only add OpenSearch or ELK when a specific need for it appeared.
