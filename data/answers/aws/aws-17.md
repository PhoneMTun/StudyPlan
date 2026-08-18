**RDS** — or **Aurora**, which is the better answer if the workload justifies it.

The reasoning is short and should be stated directly: **complex inner joins are exactly what a relational database is built for**, and they are exactly what NoSQL databases cannot do. DynamoDB has no join operation at all. If you need to join across entities in DynamoDB, your options are to denormalise and duplicate the data, do multiple queries and join in the application, or use a single-table design with carefully crafted composite keys — and all three are worse than a SQL `JOIN` when the requirement is genuinely relational.

**So the choice is RDS**, with an engine picked on the specifics:

- **PostgreSQL** would be my default for complex querying. It has the most sophisticated query planner of the open-source engines, and the best support for window functions, CTEs (including recursive), lateral joins, materialised views, partial and expression indexes, and rich types including JSONB. For genuinely complex analytical SQL, PostgreSQL handles it better than MySQL.
- **MySQL** is fine and often the incumbent, and it has had CTEs and window functions since 8.0.

**And Aurora over plain RDS if the workload warrants it**, because it is MySQL and PostgreSQL compatible — so no code change — while giving:

- Up to **5x MySQL and 3x PostgreSQL throughput**.
- **Up to 15 read replicas** with replica lag typically in single-digit milliseconds, versus RDS replicas which lag more.
- A distributed storage layer with six copies across three availability zones, auto-growing to 128 TB.
- **Failover in under 30 seconds**, versus one to two minutes for RDS Multi-AZ.

For a join-heavy read workload, the ability to spread reads across many low-lag replicas is the specific reason Aurora is the better answer.

**The complete picture of AWS SQL options:**

| Option | When |
| --- | --- |
| **RDS (MySQL/PostgreSQL)** | Standard relational workloads; the straightforward answer |
| **Aurora** | Same compatibility, better performance, faster failover, more replicas |
| **Aurora Serverless v2** | Variable or intermittent load, where you want to scale capacity automatically |
| **Redshift** | If the joins are *analytical* over very large datasets — a data warehouse, columnar, MPP |
| **Athena** | Ad-hoc SQL directly over data in S3, with no server at all |

**The distinction worth drawing**, because it makes the answer more precise: if the complex joins are part of the **transactional application** — fetching an order with its line items, customer and payment — then RDS or Aurora. If they are **analytical** — aggregating across millions of rows for reporting — then RDS is the wrong tool and the answer is **Redshift**, or Athena over S3. Recognising that "complex joins" can mean either OLTP or OLAP, and that they lead to different services, is what separates a considered answer from a reflexive one.

**One caveat I would add:** even with a relational database, complex joins need care. Query plans should be checked with `EXPLAIN`, join columns need indexes, and beyond a certain complexity a **materialised view** or a purpose-built read model (CQRS) performs far better than joining five tables on every request. Choosing RDS is the start of the answer, not the whole of it.
