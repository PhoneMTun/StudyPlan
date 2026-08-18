Four triggers in our system, and each existed for a specific reason.

```mermaid
flowchart LR
  EB["EventBridge / CloudWatch Events<br/>cron schedule"] --> L1["Nightly report Lambda"]
  S3["S3: ObjectCreated"] --> L2["File processing Lambda"]
  DS["DynamoDB Stream"] --> L3["Search index sync Lambda"]
  SQS["SQS queue"] --> L4["Message processing Lambda"]
  APIGW["API Gateway"] --> L5["Internal utility API Lambda"]
  CWA["CloudWatch Alarm → SNS"] --> L6["Operational automation Lambda"]
```

**1. EventBridge (formerly CloudWatch Events) on a cron schedule.** The most common trigger for us.

```yaml
NightlyReportRule:
  Type: AWS::Events::Rule
  Properties:
    ScheduleExpression: "cron(0 2 * * ? *)"     # 02:00 UTC daily
    Targets:
      - Arn: !GetAtt ReportFunction.Arn
        Id: report-target
```

Used for nightly report generation, a daily reconciliation job, and stopping non-production environments overnight to save cost. The reason: a job that runs for two minutes a day does not justify a running instance, and Lambda plus a cron rule replaces a whole scheduled-job service.

**2. S3 object-created events.** A partner dropped CSV files into a bucket, and the upload triggered a Lambda that validated and transformed the file. The reason: it is genuinely event-driven and bursty — nothing for hours, then twenty files at once — which Lambda absorbs instantly.

**3. DynamoDB Streams.** Item changes in the orders table triggered a Lambda that updated an OpenSearch index. The reason: it keeps derived data in sync without the writing service knowing anything about the index, and because the event *is* the write, there is no dual-write problem.

**4. SQS.** A queue of work items consumed by a Lambda via an event source mapping, which handles polling, batching and scaling automatically.

**Plus two we used more selectively:**

**5. API Gateway** for a small internal utility API, where standing up an ECS service would have been disproportionate. Our main REST APIs stayed on ECS because of cold starts.

**6. SNS from a CloudWatch alarm**, for operational automation — reacting to an alarm by, for example, clearing a stuck resource or posting enriched context to Slack.

**The two invocation models**, which is the distinction worth drawing because it determines the retry behaviour:

| Model | Triggers | Retry behaviour |
| --- | --- | --- |
| **Synchronous** | API Gateway, ALB, direct `Invoke`, Step Functions | **No automatic retry** — the caller handles failure |
| **Asynchronous** | S3, SNS, EventBridge | **2 automatic retries**, then to a dead letter queue or on-failure destination |
| **Poll-based (event source mapping)** | SQS, DynamoDB Streams, Kinesis, MSK | Lambda polls; retries until success or the record expires |

That difference matters practically: an S3-triggered function that throws will be retried twice automatically, so **it must be idempotent** — processing the same file three times must not create three sets of records. A poll-based DynamoDB Stream consumer that always fails will **block the shard** until the record expires after 24 hours, which is why `bisectBatchOnFunctionError` and an on-failure destination exist.

**The important idempotency point** to state explicitly: every Lambda trigger is at-least-once, so **every Lambda handler must be idempotent**. Ours used a DynamoDB table of processed message ids with a conditional write, so a duplicate invocation was a no-op rather than duplicate work. This is the single most common Lambda correctness bug.

**And the choice we deliberately made:** the user-facing REST APIs stayed on ECS rather than API Gateway plus Lambda, because Java cold starts of three to ten seconds are unacceptable on a latency-sensitive path. Lambda handled the background, scheduled and event-driven work where a cold start does not matter.
