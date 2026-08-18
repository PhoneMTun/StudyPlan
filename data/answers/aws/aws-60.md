These are two different directions of Lambda integration, and the distinction is the whole answer — I always draw this before explaining the configuration.

**Event source mapping** means Lambda polls the source. SQS, DynamoDB Streams, Kinesis, MSK, Amazon MQ. I configure it on the function side, and the execution role needs read permissions on the source because Lambda uses my role to poll, receive, and delete messages on my behalf.

SQS cannot push to Lambda — it's poll-based by design. A resource-based policy naming `sqs.amazonaws.com` as a principal accomplishes nothing for SQS triggers. Always use an event source mapping for SQS.

**Resource-based policy** means the source pushes to Lambda. S3, SNS, EventBridge, API Gateway, ALB, Cognito. I add permission on the function allowing that principal to invoke it via `add-permission` or a `AWS::Lambda::Permission` CloudFormation resource. Without it the trigger appears configured but the function is never invoked and produces no logs.

That's the diagnostic signature of a missing resource-based policy — no logs whatsoever, not even a START line.

For SQS, event source mapping gives me batching with `BatchSize` and `MaximumBatchingWindowInSeconds` — Lambda waits up to the batching window to collect messages before invoking, improving efficiency. Concurrency control via `MaximumConcurrency` on the mapping protects a downstream database from having a thousand concurrent Lambdas each opening a connection. Partial failure reporting with `ReportBatchItemFailures` so one bad record doesn't fail the entire batch and cause successful messages to reappear for reprocessing.

Where there's a real choice is SNS to Lambda. Direct subscription works via resource-based policy — SNS pushes, Lambda gets two retries then the message is lost. Better pattern: subscribe an SQS queue to the SNS topic and give Lambda an event source mapping on that queue — durable buffer, batching, concurrency control, DLQ on the queue for failed messages.

The counter-intuitive part that interviewers love: with a push source like S3, inbound permission sits on the function. With a poll source like SQS, Lambda uses your execution role to read the source — permission is outbound from the function's perspective.

Here's the configuration side by side:

```bash
# Push (S3) — permission on the function
aws lambda add-permission --function-name process-upload \
  --statement-id s3 --action lambda:InvokeFunction \
  --principal s3.amazonaws.com --source-arn arn:aws:s3:::my-bucket

# Poll (SQS) — event source mapping on the function
aws lambda create-event-source-mapping \
  --function-name process-queue \
  --event-source-arn arn:aws:sqs:us-east-1:123456789012:order-queue \
  --batch-size 10
```

The visibility timeout rule: set the queue's visibility timeout to at least six times the function timeout, per AWS guidance. If the function timeout is 30 seconds, visibility timeout should be at least 180 seconds. If it's too short, messages reappear while the function is still processing them — duplicate processing.

For DynamoDB Streams and Kinesis, `bisectBatchOnFunctionError` splits a failing batch in half to isolate poison records, and an `OnFailure` destination sends failed records to SQS or SNS for manual inspection. Without these, a poison record blocks the shard until it expires from the stream — up to 24 hours for DynamoDB Streams.

Pull sources need an event source mapping and execution role permissions on the source. Push sources need a resource-based policy on the function allowing the source principal to invoke it. That's the one-liner I'd end on.
