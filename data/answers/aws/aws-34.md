In our project Lambda handled background and event-driven work. The user-facing REST APIs stayed on ECS because Java cold starts of three to ten seconds were unacceptable on a latency-sensitive path. I'd walk through the actual triggers we used, because that's what the question is asking — not a list of every possible Lambda trigger.

The main triggers were **EventBridge cron rules** — nightly reports, daily reconciliation, stopping dev environments overnight. A job that runs two minutes a day doesn't justify a running Fargate task costing $9 to $15 a month. I'd configure the rule with a cron expression like `cron(0 2 * * ? *)` for 2am UTC daily and point it at the Lambda ARN.

```yaml
NightlyReportRule:
  Type: AWS::Events::Rule
  Properties:
    ScheduleExpression: cron(0 2 * * ? *)
    Targets:
      - Arn: !GetAtt NightlyReportFn.Arn
        Id: nightly-report
```

The Lambda resource-based policy has to allow `events.amazonaws.com` to invoke it. Without that, the rule exists and nothing runs. That's a push trigger — EventBridge calls Lambda, Lambda does not poll EventBridge.

**S3 object-created events** processed partner CSV drops. Genuinely bursty — nothing for hours, then twenty files at once. Lambda scales to handle the burst and costs nothing while idle. The S3 notification filters on prefix `incoming/` and suffix `.csv` so only relevant files trigger processing.

```yaml
NotificationConfiguration:
  LambdaConfigurations:
    - Event: s3:ObjectCreated:*
      Filter:
        S3Key:
          Rules:
            - { Name: prefix, Value: incoming/ }
            - { Name: suffix, Value: .csv }
      Function: !GetAtt ProcessCsv.Arn
```

The bucket needs permission to invoke the function: `lambda:InvokeFunction` with principal `s3.amazonaws.com` and a source-arn condition on that bucket. Same push model as EventBridge.

**DynamoDB Streams** kept OpenSearch in sync when orders changed, without the Order Service knowing about the search index. No dual-write problem because the stream event *is* the write. Stream view type was `NEW_AND_OLD_IMAGES` so the consumer could compute what changed. This one is poll-based — an event source mapping, and the **execution role** needs `dynamodb:GetRecords`, `GetShardIterator`, `DescribeStream`, `ListStreams`.

**SQS** fed a Lambda via an event source mapping for async work items. Lambda polls, batches up to 10 messages, and scales with queue depth automatically. I didn't write any polling code. The execution role needed `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes`, and `sqs:ChangeMessageVisibility`.

**API Gateway** fronted one small internal utility where standing up an ECS service would've been overkill — a few hundred invocations a day, no steady traffic. REST API, Lambda proxy integration, IAM or a Cognito authoriser.

**CloudWatch alarms** via SNS triggered operational automation — clearing stuck resources, posting enriched context to Slack. The path is alarm → SNS topic → Lambda subscription. Push again: the Lambda permission allows `sns.amazonaws.com`.

The distinction interviewers probe is sync versus async versus poll-based. API Gateway and Step Functions invoke synchronously — no automatic retry, the caller handles failure. S3, SNS, and EventBridge invoke asynchronously — two automatic retries, then a DLQ or on-failure destination. SQS and DynamoDB Streams use event source mapping — Lambda polls, retries until success or the message expires.

That difference matters practically. An S3-triggered function that throws gets retried twice automatically, so processing the same file three times must not create three sets of records. Every handler must be idempotent. We tracked processed S3 event IDs in DynamoDB with a conditional write — a duplicate invocation was a no-op rather than duplicate work.

A DynamoDB Stream consumer that always fails blocks the shard until the record expires after 24 hours. That's why `bisectBatchOnFunctionError` and on-failure destinations exist — to isolate poison records without blocking the entire stream.

```bash
aws lambda list-event-source-mappings --function-name search-indexer
aws lambda get-policy --function-name process-csv
```

`list-event-source-mappings` is for SQS and streams. `get-policy` is the resource-based policy for S3, SNS, EventBridge, API Gateway. If a trigger "isn't firing," those two commands tell you which side is missing.

Every trigger delivers at-least-once. Design every handler to be safe when called twice with the same input. That's not optional — it's a requirement for every Lambda trigger type we used.
