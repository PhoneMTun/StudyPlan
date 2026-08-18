These are two different directions of integration, and the distinction is the whole answer.

```mermaid
flowchart LR
  subgraph esm ["Event Source Mapping — Lambda PULLS"]
    Q["SQS queue"] -.->|"Lambda service polls"| ESM["Event source mapping"]
    ESM --> L1["Lambda function"]
    Role1["Execution role needs:<br/>sqs:ReceiveMessage, DeleteMessage,<br/>GetQueueAttributes"] --- L1
  end
  subgraph perm ["Resource-based Policy — the service PUSHES"]
    S3["S3 / SNS / EventBridge"] -->|"invokes"| L2["Lambda function"]
    Perm["Resource-based policy on the function:<br/>Principal: s3.amazonaws.com"] --- L2
  end
```

| | **Event source mapping** | **Lambda permission (resource-based policy)** |
| --- | --- | --- |
| Model | **Lambda polls the source** | **The source invokes Lambda** |
| Direction | Pull | Push |
| Configured on | The **Lambda function** | The **Lambda function**, as a policy |
| Permission needed | On the **execution role** — read the source | On the **function policy** — allow the principal to invoke |
| Used for | **SQS**, DynamoDB Streams, Kinesis, MSK, Amazon MQ, DocumentDB | **S3**, SNS, EventBridge, API Gateway, ALB, Cognito, CloudWatch Logs |
| Batching | **Yes** — batch size, batching window, partial failure reporting | One event per invocation |
| Concurrency control | Yes — maximum concurrency per mapping | Scales with the source |
| Retry behaviour | Retries until success or expiry; then a DLQ on the source | 2 automatic retries (async), then an on-failure destination |

**For SQS specifically, the answer is: always use an event source mapping.** SQS cannot push to Lambda. It is a poll-based service by design, so a resource-based policy naming `sqs.amazonaws.com` would accomplish nothing. The Lambda service polls the queue on your behalf, manages the receipt handles, and deletes messages on successful completion.

```yaml
ProcessOrderFunction:
  Type: AWS::Serverless::Function
  Properties:
    Handler: com.example.ProcessOrderHandler::handleRequest
    Policies:
      - SQSPollerPolicy: { QueueName: !GetAtt OrderQueue.QueueName }
    Events:
      OrderQueue:
        Type: SQS
        Properties:
          Queue: !GetAtt OrderQueue.Arn
          BatchSize: 10
          MaximumBatchingWindowInSeconds: 5
          FunctionResponseTypes: [ ReportBatchItemFailures ]
          ScalingConfig:
            MaximumConcurrency: 20        # protects a downstream database
```

The permission needed is on the **execution role**, because Lambda uses *your* role to read the queue:

```json
{
  "Effect": "Allow",
  "Action": ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"],
  "Resource": "arn:aws:sqs:us-east-1:123456789012:order-queue"
}
```

That is the counter-intuitive part worth stating: with a **push** source such as S3, the inbound permission sits on the function; with a **poll** source such as SQS, Lambda uses your execution role to read the source, so the permission is outbound.

**When a resource-based policy is what you need**, for contrast:

```bash
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com \
  --source-arn arn:aws:s3:::my-uploads-bucket \
  --source-account 123456789012
```

S3, SNS, EventBridge and API Gateway all invoke Lambda directly, so they need explicit permission to do so. Without it, the trigger appears configured but the function is **never invoked and produces no logs at all** — which is the diagnostic signature of a missing resource-based policy.

**So where is there actually a choice?** In how you get SQS messages *to* a function when SNS is involved. If an SNS topic needs to reach a Lambda, you can either subscribe the Lambda to the topic directly (a resource-based policy, push) or subscribe an SQS queue to the topic and give the Lambda an event source mapping on that queue (pull). **The queue-in-between version is almost always better**, because you get a durable buffer, batching, concurrency control, retry behaviour and a dead letter queue — where the direct SNS subscription gives you two retries and then loss.

**The event source mapping features worth knowing**, since they are what make it powerful:

- **`BatchSize`** up to 10,000 for streams (10 for standard SQS FIFO behaviour) — fewer invocations, better efficiency.
- **`MaximumBatchingWindowInSeconds`** — wait to accumulate a fuller batch, trading latency for cost.
- **`FunctionResponseTypes: ReportBatchItemFailures`** — the important one. Without it, one failed record fails the **entire batch** and all messages reappear, including those already processed successfully. With it, you return only the failed message ids:

```java
public SQSBatchResponse handleRequest(SQSEvent event, Context context) {
    List<SQSBatchResponse.BatchItemFailure> failures = new ArrayList<>();
    for (SQSMessage message : event.getRecords()) {
        try {
            process(message.getBody());
        } catch (Exception e) {
            failures.add(new SQSBatchResponse.BatchItemFailure(message.getMessageId()));
        }
    }
    return new SQSBatchResponse(failures);      // only these are retried
}
```

- **`MaximumConcurrency`** — caps how many concurrent invocations the mapping creates, which is essential when the function writes to a relational database and would otherwise exhaust the connection limit.
- **`ScalingConfig`** and, for streams, `bisectBatchOnFunctionError` and an `OnFailure` destination, which together prevent a poison record from blocking a shard indefinitely.

**The visibility timeout rule** to mention, because getting it wrong causes duplicate processing: the queue's visibility timeout must be **at least six times** the function's timeout, which is AWS's guidance to account for batching and retries. If the timeout is too short, messages reappear while the function is still working on them.
