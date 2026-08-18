**DynamoDB Streams** is an ordered, time-ordered **change data capture** log for a DynamoDB table. When you enable it, every item-level modification — insert, update, delete — is captured as a stream record, available for 24 hours.

```mermaid
flowchart LR
  App["Application"] -->|"PutItem / UpdateItem / DeleteItem"| DDB[("DynamoDB table<br/>Orders")]
  DDB --> Stream["DynamoDB Stream<br/>ordered per partition key, 24h retention"]
  Stream -->|"event source mapping"| L["Lambda"]
  L --> Search["Update OpenSearch index"]
  L --> Agg["Update an aggregate table"]
  L --> SNS["Publish a notification"]
  Stream --> KDS["Kinesis Data Streams (optional, longer retention)"]
```

**The four view types**, which is a common precise question:

| `StreamViewType` | Record contains |
| --- | --- |
| `KEYS_ONLY` | Only the key attributes of the changed item |
| `NEW_IMAGE` | The entire item **after** the change |
| `OLD_IMAGE` | The entire item **before** the change |
| **`NEW_AND_OLD_IMAGES`** | Both — which is what you need to compute what actually changed |

**What it is for:**

1. **Triggers.** Run code in reaction to a data change without the writing application knowing about it. A new order row triggers a notification; a status change triggers a downstream workflow.
2. **Maintaining derived data.** Keep a search index (OpenSearch) or an aggregate table in sync with the source table — a CQRS read model, effectively.
3. **Cross-region replication.** This is the mechanism underneath **DynamoDB Global Tables**.
4. **Auditing.** With `NEW_AND_OLD_IMAGES` you get a complete before-and-after record of every change, written to S3 for a permanent audit trail.
5. **Event-driven architecture.** The stream becomes an event source, so a data change *is* the event, which neatly solves the dual-write problem — you cannot commit the write and fail to publish the event, because the event *is* the write.

**With Lambda**, which is the usual consumer:

```java
public class OrderStreamHandler implements RequestHandler<DynamodbEvent, Void> {

    @Override
    public Void handleRequest(DynamodbEvent event, Context context) {
        for (DynamodbEvent.DynamodbStreamRecord record : event.getRecords()) {
            switch (record.getEventName()) {
                case "INSERT" -> indexNewOrder(record.getDynamodb().getNewImage());
                case "MODIFY"  -> reindex(record.getDynamodb().getOldImage(),
                                          record.getDynamodb().getNewImage());
                case "REMOVE"  -> removeFromIndex(record.getDynamodb().getKeys());
            }
        }
        return null;
    }
}
```

The wiring is an **event source mapping** — Lambda polls the stream shards on your behalf, so you do not write polling code, and it scales with the number of shards.

**The properties and constraints worth knowing:**

- **Ordering is guaranteed per partition key**, not across the table. Two updates to the same item arrive in order; updates to different items may not.
- **Exactly one record per modification**, and each record appears **once** in the stream.
- **24-hour retention.** If your consumer is broken for longer than a day, those changes are lost — which is why you alert on iterator age. **Kinesis Data Streams for DynamoDB** is the alternative when you need up to a year of retention.
- **At-least-once delivery to Lambda**, so the handler must be **idempotent**. A retry after a partial failure will reprocess records.
- **Poison records block the shard.** A record that always fails is retried until it expires, stalling everything behind it — the same problem as a poison message in a queue. The fixes are `maximumRetryAttempts`, `bisectBatchOnFunctionError`, and an **on-failure destination** (an SQS queue or SNS topic) acting as a dead letter queue.
- **`ApproximateAgeOfOldestRecord` (iterator age)** is the metric to alert on. A rising iterator age means the consumer cannot keep up, and you have less than 24 hours to fix it before data loss.
- **Only one Lambda per stream is the recommended pattern.** DynamoDB Streams supports at most two consumers per shard; if you need many consumers, fan out through SNS or EventBridge rather than attaching several readers.
- **TTL deletions appear in the stream** with a `userIdentity` marking them as principal `dynamodb.amazonaws.com`, so you can distinguish an expiry from a real delete — useful for archiving expired items to S3.

**How I would summarise it:** DynamoDB Streams turns a table into an event source, which is how you build reactive, event-driven behaviour on DynamoDB without any dual-write problem. The two things to get right are idempotency in the consumer and an alert on iterator age.
