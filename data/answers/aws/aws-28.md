The LSI versus GSI question always comes down to two practical differences when I've designed DynamoDB tables. I'd start with those, then walk through what we actually used on the orders table.

An **LSI (Local Secondary Index)** must share the table's partition key — it only lets me sort or filter differently within one partition. So with a table partitioned by `customerId`, an LSI on `orderDate` answers "this customer's orders sorted by date" but not "all pending orders across all customers." An LSI also can only be created at table creation time — I can't add one later. It shares the table's read and write capacity, so heavy LSI queries can throttle the base table.

A **GSI (Global Secondary Index)** can use any attribute as the partition key, can be added to a live table, has its own provisioned or on-demand capacity, but supports only eventually consistent reads — no strongly consistent reads on a GSI. In practice GSIs are used far more often because access patterns always emerge later than planned, and you can add a GSI without recreating the table.

I'd use a GSI as the default when I need to query by a completely different attribute. On our orders table, partition key was `customerId` and sort key was `orderId`. We added a GSI with partition key `status` and sort key `createdAt` so the admin dashboard could query "all PENDING orders sorted by date" without scanning the entire table.

```yaml
OrderTable:
  Type: AWS::DynamoDB::Table
  Properties:
    TableName: Orders
    BillingMode: PAY_PER_REQUEST
    AttributeDefinitions:
      - { AttributeName: customerId, AttributeType: S }
      - { AttributeName: orderId,    AttributeType: S }
      - { AttributeName: status,     AttributeType: S }
      - { AttributeName: createdAt,  AttributeType: S }
    KeySchema:
      - { AttributeName: customerId, KeyType: HASH }
      - { AttributeName: orderId,    KeyType: RANGE }
    GlobalSecondaryIndexes:
      - IndexName: byStatus
        KeySchema:
          - { AttributeName: status,    KeyType: HASH }
          - { AttributeName: createdAt, KeyType: RANGE }
        Projection:
          ProjectionType: INCLUDE
          NonKeyAttributes: [orderId, customerId, total]
```

`INCLUDE` projects only what the dashboard needs. `ALL` would duplicate the whole item and cost more write capacity. `KEYS_ONLY` is cheapest but then I have to `GetItem` the base table for the rest.

I'd use an LSI only when I specifically need **strongly consistent reads** on the index and the query is always within a single partition key. That's a narrow case — "this customer's orders by status" where I need to read my own write immediately. Most applications tolerate eventual consistency on secondary queries.

The GSI trap that bites in production: every write to an indexed attribute also consumes GSI write capacity. If the GSI is throttled, writes to the base table are throttled too — they're coupled. Project exactly the attributes my queries need.

GSI key design matters. If I partition a GSI by `status` alone and 80% of orders are PENDING, I've created a hot partition that throttles under load. Better to use a composite key — `status#YYYY-MM-DD` as the partition key — to spread writes across partitions.

The IAM piece people miss: a policy on the table ARN is not enough to query the GSI.

```json
{
  "Effect": "Allow",
  "Action": ["dynamodb:Query"],
  "Resource": [
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/byStatus"
  ]
}
```

Without the index ARN, `Query` on `byStatus` returns AccessDenied. The error doesn't say "you forgot the GSI ARN." I've chased that.

```java
QueryResponse response = dynamo.query(QueryRequest.builder()
        .tableName("Orders")
        .indexName("byStatus")
        .keyConditionExpression("status = :s")
        .expressionAttributeValues(Map.of(":s", AttributeValue.fromS("PENDING")))
        .build());
```

That's the dashboard query. Base table query for "this customer's orders" doesn't need `indexName` at all.

If someone asks "can I change a GSI's key schema?" — no. I'd delete the GSI and create a new one, which means the index rebuilds from the base table data. Plan GSI keys carefully up front, but the advantage over LSI is that I can at least add them after table creation.

Sparseness is another consideration — a GSI only indexes items that have the indexed attribute. If only 10% of orders have a `refundReason` attribute, the GSI is sparse and cheap. If I index an attribute that's present on every item, the GSI mirrors the full table size.

When in doubt, use a GSI. LSI is the special case.
