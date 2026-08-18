A **receipt handle** is a token that SQS returns when a consumer **receives** a message. It identifies that specific *receive operation* — not the message — and it is required to delete the message or to change its visibility timeout.

The reason it exists rather than using the message id is the crux of the answer.

```mermaid
sequenceDiagram
  participant C as Consumer
  participant Q as SQS Queue
  C->>Q: ReceiveMessage
  Q-->>C: message + receiptHandle (visibility timeout starts)
  Note over Q: message is invisible to other consumers
  C->>C: process the message
  C->>Q: DeleteMessage(receiptHandle)
  Q-->>C: deleted permanently
  Note over Q: if not deleted before the timeout expires,<br/>the message becomes visible again<br/>and is delivered with a NEW receipt handle
```

**Why a receipt handle and not the message id:**

**1. SQS does not automatically delete a message when it is received.** It makes the message **invisible** for the duration of the **visibility timeout**, then makes it visible again if it has not been deleted. That is the mechanism that guarantees **at-least-once delivery**: if the consumer crashes mid-processing, the message reappears and another consumer handles it. Nothing is lost because of a consumer failure.

**2. The receipt handle proves you are the consumer currently holding the message.** A message id is stable for the lifetime of the message, so it could not distinguish between the consumer that received it and any other party. The receipt handle is tied to one specific receive, which is what makes the delete authoritative.

**3. A new receipt handle is issued on every receive.** This is the important operational consequence: if the visibility timeout expires and the message is redelivered, the **old receipt handle becomes invalid**. Deleting with a stale handle either fails or — worse — does nothing useful, and you end up processing the message repeatedly. Receipt handles must never be stored for later use; they are valid only for the current processing attempt.

```java
// Manual handling, showing the receipt handle explicitly
ReceiveMessageResponse response = sqsClient.receiveMessage(ReceiveMessageRequest.builder()
        .queueUrl(queueUrl)
        .maxNumberOfMessages(10)
        .waitTimeSeconds(20)              // long polling
        .visibilityTimeout(60)
        .build());

for (Message message : response.messages()) {
    try {
        process(message.body());

        sqsClient.deleteMessage(DeleteMessageRequest.builder()
                .queueUrl(queueUrl)
                .receiptHandle(message.receiptHandle())     // required to delete
                .build());

    } catch (StillWorkingException e) {
        // Extend the timeout rather than letting the message reappear mid-processing
        sqsClient.changeMessageVisibility(ChangeMessageVisibilityRequest.builder()
                .queueUrl(queueUrl)
                .receiptHandle(message.receiptHandle())
                .visibilityTimeout(300)
                .build());
    }
    // On an unrecoverable error, do nothing: the message reappears, and after
    // maxReceiveCount it is moved to the dead letter queue
}
```

**The failure mode this design causes, and how to handle it** — this is the part that shows you have run SQS in production:

If processing takes **longer than the visibility timeout**, the message becomes visible again *while you are still working on it*, so a second consumer picks it up and the work is done twice. The fixes, in order of preference:

1. **Set the visibility timeout above your realistic worst-case processing time**, not the average.
2. **Extend it during processing** with `ChangeMessageVisibility` for long-running work — the pattern known as heartbeating.
3. **Make the consumer idempotent**, which you need regardless, because SQS Standard queues are at-least-once by design and duplicates are always possible.

**How this is usually hidden from you.** With Spring Cloud AWS or a Lambda event source mapping, the receipt handle and deletion are managed for you — the framework deletes the message when the listener method returns normally, and leaves it when an exception is thrown:

```java
@SqsListener("order-queue")
public void handle(OrderPlacedEvent event) {
    orderService.process(event);      // return normally → deleted
}                                      // throw → message reappears, then goes to the DLQ
```

With Lambda, the batch is deleted on a successful return, and `ReportBatchItemFailures` lets you fail only specific records rather than the whole batch — which avoids reprocessing the messages that succeeded.

**The related concepts worth naming:** `maxReceiveCount` in the redrive policy, which is how many times a message may be received before being moved to the **dead letter queue**; **long polling** (`WaitTimeSeconds` up to 20) to avoid empty responses; and the message id versus the receipt handle — the id identifies the *message* for logging and tracing, the handle identifies the *receive* for deletion.
