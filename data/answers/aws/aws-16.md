Yes — all three, for genuinely different purposes. The answer that lands is the *why* per service, not the list.

**S3 — object storage.** We used it for four things:

1. **User file uploads** — documents and images attached to orders. The application generated **presigned URLs** so the browser uploaded directly to S3 rather than streaming through our service, which removes the load and the timeout risk entirely.
2. **Hosting the Angular SPA** as a static site behind CloudFront.
3. **Report and export storage** — generated PDFs and CSVs, with a lifecycle policy moving them to Infrequent Access after 30 days and Glacier after 90.
4. **Data pipeline landing zone** — a partner dropped files into a bucket, and an S3 event triggered a Lambda to process them.

**RDS — the relational, transactional core.** MySQL for orders, users and inventory; PostgreSQL for payments. The reasons: the data is genuinely relational with foreign keys and joins, and financial data needs **ACID transactions**. Configuration worth mentioning: **Multi-AZ** for automatic failover to a synchronous standby, automated backups with point-in-time recovery, a **read replica** with reporting queries routed to it, encryption at rest with KMS, and the instance in a **private subnet** reachable only from the application security group.

**DynamoDB — high-write, key-access workloads.** Session-like event tracking and an audit log. The reasons: single-digit millisecond latency at any scale, no capacity planning in on-demand mode, and no connection pooling problem — it is an HTTP API, so a hundred Lambda invocations do not exhaust connections the way they would against RDS.

**The comparison, since the follow-up is always "how do you choose":**

| | **S3** | **RDS** | **DynamoDB** |
| --- | --- | --- | --- |
| Type | Object storage | Managed relational | Managed NoSQL key-value/document |
| Query model | Get/put by key; no query | **Full SQL, joins, aggregates** | Key and index lookups only, **no joins** |
| Transactions | Per-object atomicity | **Full ACID** | ACID within limits (`TransactWriteItems`, 100 items) |
| Scaling | Effectively unlimited | Vertical + read replicas | **Horizontal, automatic** |
| Latency | Tens of ms | Single-digit ms | **Single-digit ms, consistently** |
| Schema | None | Fixed, with migrations | **Flexible** per item |
| Cost model | Per GB stored + requests | Per instance-hour, running always | Per request + storage; **scales to near zero** |
| Best for | Files, backups, static sites, data lakes | Relational data, reporting, transactions | High-scale key access, known access patterns |

**The two principles I would state:**

**Never store files in a database.** Storing images or documents as BLOBs bloats the database, slows backups, and costs far more per GB. The pattern is: file bytes in S3, and the S3 key plus metadata in the database.

**Choose DynamoDB only when you can define the access patterns up front.** DynamoDB is superb when you know how you will query the data, because the partition and sort keys must be designed around those queries. It is a poor fit for exploratory or ad-hoc querying — which is exactly what SQL is for. Getting this wrong is expensive, because changing a DynamoDB key design usually means migrating the table.

**Worth naming as adjacent choices:** **Aurora** as a drop-in MySQL/PostgreSQL-compatible upgrade with better performance and faster failover; **ElastiCache (Redis)** for caching in front of RDS; **EBS** as block storage for EC2, which is not the same thing as S3 and is a distinction interviewers sometimes probe; and **EFS** as a shared network file system when multiple instances need the same mounted filesystem.
