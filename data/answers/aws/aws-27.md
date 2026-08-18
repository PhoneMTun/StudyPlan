A DynamoDB Stream is an ordered log of item-level changes in a table — every insert, update, and delete produces a record in the stream. I'd enable it when I need to react to data changes without the writing application knowing about it.

The stream view type matters. **`KEYS_ONLY`** gives just the partition and sort key — cheapest but I can't see what changed. **`NEW_IMAGE`** gives the item after the change. **`OLD_IMAGE`** gives the item before. **`NEW_AND_OLD_IMAGES`** gives both, which is what I need to compute what actually changed — did the status field go from PENDING to SHIPPED, or did something else change?

With Lambda as the consumer, an event source mapping polls the stream shards. I don't write polling code, and Lambda scales with shard count automatically. The execution role needs `dynamodb:GetRecords`, `dynamodb:GetShardIterator`, `dynamodb:DescribeStream`, and `dynamodb:ListStreams` on the stream ARN.

```yaml
OrderTable:
  Type: AWS::DynamoDB::Table
  Properties:
    TableName: Orders
    StreamSpecification:
      StreamViewType: NEW_AND_OLD_IMAGES

SearchIndexerMapping:
  Type: AWS::Lambda::EventSourceMapping
  Properties:
    EventSourceArn: !GetAtt OrderTable.StreamArn
    FunctionName: !GetAtt SearchIndexer.Arn
    StartingPosition: LATEST
    BisectBatchOnFunctionError: true
    DestinationConfig:
      OnFailure:
        Destination: !GetAtt StreamDlq.Arn
```

That's the whole wiring. Order Service writes an item. The stream record shows up. Lambda indexes it into OpenSearch. If the Lambda fails, `BisectBatchOnFunctionError` splits the batch to isolate the poison record, and `OnFailure` dumps it to SQS so it doesn't block the shard for 24 hours.

What I use streams for in practice. Triggers when a new order row should kick off downstream processing — send a notification, update a search index. Maintaining a read model or aggregate table in sync with the source — effectively CQRS where the stream consumer builds the read side. Cross-region replication, which is the mechanism underneath DynamoDB Global Tables. And solving the dual-write problem: write to DynamoDB, the stream event fires, the consumer does the side effect. The event *is* the write, so I can't commit the database change and fail to publish the event.

Properties worth mentioning. Ordering is guaranteed **per partition key**, not across the table. Two different customers' orders can appear out of order relative to each other, but all changes to one customer's orders are ordered. 24-hour retention — if my consumer is broken longer than a day, those changes are lost from the stream, so I alert on **iterator age** (how far behind the consumer is). At-least-once delivery to Lambda means the handler must be **idempotent** — processing the same record twice must not create duplicate side effects. We tracked processed record IDs in a separate DynamoDB table with a conditional write.

```java
try {
    idempotency.putItem(PutItemRequest.builder()
        .tableName("processed-stream-events")
        .item(Map.of("eventId", AttributeValue.fromS(record.eventID())))
        .conditionExpression("attribute_not_exists(eventId)")
        .build());
} catch (ConditionalCheckFailedException e) {
    return; // already processed — duplicate delivery
}
indexToOpenSearch(record);
```

That's the idempotency pattern I'd talk through. Conditional write fails if we've seen the event ID. Safe to retry.

On our platform, Order Service wrote orders to DynamoDB. A Lambda consumer on the stream updated OpenSearch so the search API stayed in sync without Order Service knowing about Elasticsearch. If the Lambda failed, orders still saved — the stream retained the change until the consumer recovered.

```bash
aws dynamodb describe-table --table-name Orders \
  --query 'Table.LatestStreamArn'
aws lambda list-event-source-mappings --function-name search-indexer
```

If someone asks about Kinesis as an alternative — Kinesis Data Streams is a general-purpose streaming service with longer retention (up to 365 days) and more flexible consumers. DynamoDB Streams is simpler when the source of truth is already DynamoDB — no separate stream to manage, automatic shard management, and the events map directly to item changes.
