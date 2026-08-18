A receipt handle is the token SQS returns when a consumer receives a message, and you need it to delete the message or change its visibility timeout. I'd explain this whenever SQS comes up in an interview.

You can't use the message ID instead because SQS doesn't auto-delete on receive. When a consumer calls `ReceiveMessage`, the message becomes invisible to other consumers for the visibility timeout duration — default 30 seconds. If the consumer doesn't call `DeleteMessage` with the receipt handle before that timeout expires, the message becomes visible again and another consumer can pick it up. That's at-least-once delivery: if the consumer crashes mid-processing, the message reappears for another consumer. Nothing is lost because of a consumer failure.

The receipt handle proves you're the consumer currently holding the message. The message ID is stable for the message's entire lifetime in the queue, so it couldn't distinguish between the consumer that received it and any other party trying to delete it. The handle is tied to one specific receive operation.

A new receipt handle is issued on every receive. If the visibility timeout expires and the message is redelivered, the old handle is invalid. Deleting with a stale handle fails silently or returns an error. Never store receipt handles for later — they're valid only for the current processing attempt.

The production failure mode I've seen: processing takes longer than the visibility timeout. The message becomes visible again while the first consumer is still working on it. A second consumer picks it up. Now the same message is being processed twice concurrently — duplicate order confirmations, duplicate charges. Fix it by setting the timeout above your worst-case processing time, not the average. Extend it with `ChangeMessageVisibility` for long-running work — the heartbeating pattern where the consumer periodically extends the timeout while still processing:

```java
sqsClient.changeMessageVisibility(ChangeMessageVisibilityRequest.builder()
    .queueUrl(queueUrl)
    .receiptHandle(receiptHandle)
    .visibilityTimeout(60)
    .build());
```

And make the consumer idempotent regardless, because Standard queues are at-least-once by design even with a correct visibility timeout.

With Spring Cloud AWS, the framework manages deletion automatically. Return normally from the `@SqsListener` method and the message is deleted. Throw an exception and it reappears after the visibility timeout, retried until `maxReceiveCount` in the redrive policy sends it to the DLQ.

With Lambda's event source mapping, the entire batch is deleted on successful return. `ReportBatchItemFailures` in the response lets me fail only specific records rather than the whole batch — avoiding reprocessing messages that already succeeded within the same batch.

Long polling with `WaitTimeSeconds` up to 20 avoids empty responses and reduces cost. The message ID is for logging and tracing — "which message caused this error." The receipt handle is for deletion and visibility changes — "I'm done with this specific receive." They answer different questions.

Visibility timeout shorter than processing time is the most common SQS production bug. Set it to at least six times the Lambda function timeout if Lambda is the consumer, per AWS guidance.
