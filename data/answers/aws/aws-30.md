**Amazon Aurora** is AWS's cloud-native relational database engine, **compatible with MySQL and PostgreSQL**. Compatibility is the important word: your application, JDBC driver, ORM and SQL work unchanged — it is a drop-in replacement, not a new dialect to learn.

What makes it different from RDS running MySQL is the architecture. Aurora **separates compute from storage**: the database instances talk to a distributed, self-healing storage layer that spans three availability zones, with **six copies of your data** (two per AZ). That single design decision produces most of Aurora's advantages.

```mermaid
flowchart TD
  W["Writer instance"] --> SL["Distributed storage layer<br/>6 copies across 3 AZs<br/>auto-grows to 128 TB"]
  R1["Reader 1"] --> SL
  R2["Reader 2"] --> SL
  R3["Reader up to 15"] --> SL
  WE["Cluster (writer) endpoint"] --> W
  RE["Reader endpoint · load balanced"] --> R1
  RE --> R2
  RE --> R3
```

**The advantages over RDS:**

| | RDS MySQL | Aurora MySQL |
| --- | --- | --- |
| Throughput | Baseline | **Up to 5x** (3x for PostgreSQL) |
| Read replicas | Up to 5, asynchronous | **Up to 15**, sharing the same storage |
| Replica lag | Seconds | **Typically under 100 ms** |
| Failover | 60–120 seconds | **Under 30 seconds** |
| Storage | Provisioned, must be resized | **Auto-grows** in 10 GB increments to 128 TB |
| Durability | Multi-AZ standby | **6 copies across 3 AZs**, self-healing |
| Backups | Snapshots | Continuous to S3, **point-in-time to the second** |
| Cost | Lower per instance-hour | ~20% more per instance, plus I/O charges |

**Why the replicas matter most.** In RDS, a read replica has its own copy of the data and replicates asynchronously, so lag can be seconds and adding a replica means copying the dataset. Aurora replicas read from the **same shared storage volume**, so lag is typically double-digit milliseconds and a new replica is available in minutes without copying anything. For a read-heavy application, this is the single biggest practical difference — you can genuinely scale reads.

**The features worth naming**, because they show more than surface knowledge:

- **Reader endpoint** — a single DNS name that load-balances across all replicas, so your application does not need to know how many there are.
- **Fast automatic failover.** A replica is promoted in under 30 seconds, and because storage is shared there is no data to catch up on.
- **Backtrack** (MySQL-compatible) — rewind the entire cluster to a point in time *in place*, in minutes, without restoring a backup. Invaluable after a bad migration or an accidental `DELETE` without a `WHERE` clause.
- **Fast database cloning** — a copy-on-write clone of a multi-terabyte database in minutes, at almost no extra storage cost until you write. This is how you get a realistic test environment cheaply.
- **Global Database** — replication to secondary regions with typically under one second of lag, and a promotion time of about a minute for cross-region disaster recovery.
- **Aurora Serverless v2** — capacity that scales automatically with load.
- **Parallel Query** — pushes analytical query processing down into the storage layer.
- **Zero-ETL integration with Redshift** for analytics without building a pipeline.

**When I would *not* choose Aurora**, which is what keeps the answer balanced:

- **Small or low-traffic workloads.** The minimum instance size and the per-I/O charges mean Aurora can cost noticeably more than a small RDS instance for a modest application. Aurora Serverless v2 narrows this gap but does not close it.
- **You need an engine Aurora does not support** — Aurora is MySQL and PostgreSQL only, so Oracle, SQL Server and MariaDB workloads stay on RDS.
- **Portability matters.** Aurora is AWS-only. The *compatibility* means your application code moves, but the operational features (Backtrack, cloning, Global Database) do not.
- **I/O-heavy workloads on the standard configuration** can produce surprising I/O bills; **Aurora I/O-Optimized** is the fixed-price answer for those, and worth mentioning.

**The one-line summary I would give:** Aurora is the right default for a new relational workload on AWS at any meaningful scale, because you get significantly better performance, much faster failover and far better read scaling for a modest cost premium and no code change. RDS remains the right choice for small workloads, for engines Aurora does not support, and where cost predictability matters more than performance.
