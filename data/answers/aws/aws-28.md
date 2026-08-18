Both are **secondary indexes**, which exist because DynamoDB can only query efficiently by its primary key — so if you need to query by a different attribute, you need an index.

```mermaid
flowchart TD
  Table["Orders table<br/>PK: customerId · SK: orderDate"]
  Table --> LSI["LSI: 'byStatus'<br/>PK: customerId (SAME)<br/>SK: status<br/>shares the partition"]
  Table --> GSI["GSI: 'byProduct'<br/>PK: productId (DIFFERENT)<br/>SK: orderDate<br/>separate partitions, own capacity"]
```

| | **LSI — Local Secondary Index** | **GSI — Global Secondary Index** |
| --- | --- | --- |
| Partition key | **Must be the same** as the table's | **Can be any attribute** |
| Sort key | A different attribute | Any attribute, optional |
| Creation | **Only at table creation** — cannot be added later | **Any time**, added or deleted on a live table |
| Limit per table | 5 | 20 (soft limit, increasable) |
| Capacity | **Shares the table's** read and write capacity | **Has its own** provisioned capacity |
| Consistency | Supports **strongly consistent** reads | **Eventually consistent only** |
| Size constraint | All items with the same partition key, across table and all LSIs, must total **≤ 10 GB** | No size limit |
| Underlying storage | Same partitions as the table | Separate partitions, effectively its own table |

**The two differences that matter most in practice:**

**1. An LSI must share the table's partition key.** That is the definition, and it is the deciding factor. An LSI only lets you sort or filter *differently within one partition* — so with a table partitioned by `customerId`, an LSI on `status` lets you query "this customer's orders by status", but it cannot answer "all orders with status PENDING across all customers". A GSI can, because its partition key is independent.

**2. An LSI cannot be added after the table exists.** You must anticipate it at creation. A GSI can be created on a live table, and DynamoDB backfills it in the background. In practice this makes GSIs far more useful, because access patterns always emerge later than you planned — and it is the main reason GSIs are used much more often than LSIs.

**Choosing between them:**

**Use a GSI** — which is the default recommendation — when you need to query by a completely different attribute, when the access pattern was not known at design time, when a partition might exceed 10 GB, or when you want the index to scale its capacity independently of the table.

**Use an LSI** only when you specifically need **strongly consistent** reads on the index (a GSI cannot provide them) and the query is always within a single partition key. That is a narrow case, but it is a real one — for example reading a value you have just written within the same partition.

**Both support projections**, which is a related concept worth naming because it affects cost:

| Projection | Attributes copied into the index |
| --- | --- |
| `KEYS_ONLY` | Just the keys — smallest and cheapest |
| `INCLUDE` | Keys plus a specified list |
| `ALL` | Every attribute — largest, but avoids a second read |

If a query needs an attribute that is not projected, DynamoDB must fetch it from the base table, which costs extra reads. For a GSI that is not even possible for strongly consistent reads. So projecting exactly the attributes your queries need is the balance between index storage cost and read cost.

**The GSI-specific trap worth flagging**, because it catches people in production: a GSI has **its own write capacity**, and every write to the table that affects an indexed attribute also consumes GSI write capacity. If the **GSI is throttled, writes to the base table are throttled too** — the GSI becomes a bottleneck for the whole table. That is why GSI capacity needs to be provisioned with the table's write rate in mind, or the table put on on-demand billing.

**The design principle to close on:** in DynamoDB you design for known access patterns, and indexes are how you serve the ones the primary key cannot. The modern guidance is often **single-table design** with a small number of well-chosen GSIs using overloaded generic key names (`GSI1PK`, `GSI1SK`), so one index serves several access patterns. That is a step beyond the basic question, but mentioning it shows you understand DynamoDB modelling rather than treating it as a relational database without joins.
