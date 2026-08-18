For database migration on AWS I use **AWS Database Migration Service (DMS)**, especially when I need near-zero-downtime cutover with change data capture.

The way it works: I create a replication instance — a managed EC2 instance that runs the replication engine. Define source and target endpoints. Run a migration task. For homogeneous migrations like MySQL to MySQL, the schema transfers as-is. For heterogeneous like Oracle to PostgreSQL, I'd use the **Schema Conversion Tool (SCT)** first — it converts DDL and flags stored procedures it can't handle automatically, and that manual remainder is usually the bulk of the project.

```mermaid
flowchart LR
  Src[("Source DB")] --> DMS["DMS Replication Instance"]
  DMS --> Tgt[("Target RDS / Aurora")]
  DMS --> CDC["CDC keeps target in sync"]
  CDC --> Cut["Cutover when lag near zero"]
```

Full load plus CDC is the near-zero-downtime option. DMS does a bulk copy of all existing data, then switches to reading the database transaction log to keep the target in sync with every change happening on the source. I cut over when replication lag is near zero — typically seconds. During the cutover window, I stop writes to the source, wait for the last changes to replicate, update the application connection string to point at the target, and resume.

```bash
aws dms describe-replication-tasks \
  --filters Name=replication-task-id,Values=onprem-to-rds-orders
aws dms describe-table-statistics \
  --replication-task-arn arn:aws:dms:us-east-1:123456789012:task:abc
```

Table statistics show rows loaded, inserts/updates/deletes applied by CDC, and error counts. I don't trust "task status: running" alone — I look at row counts per table.

Other scenarios I'd mention. RDS to Aurora with the same engine — create an Aurora read replica of the RDS instance and promote it. Cleanest path, no DMS needed, minimal downtime. Very large datasets where the network would take weeks — **Snowball Edge** to ship data physically, then DMS CDC for the delta after the bulk load. Ongoing schema changes in the application — Flyway or Liquibase, versioned in Git, forward-only and backward-compatible so deployments and migrations don't conflict.

What makes or breaks a real migration in my experience. Test on a copy first and time it — a migration that "worked" on 10 GB but takes 48 hours on 2 TB is a planning failure. Validate row counts on every table, not just check that DMS reported success. Spot-check critical records by primary key. And know that DMS moves tables and data but not secondary indexes, foreign keys, stored procedures, or database users — those must be created separately on the target, usually from the SCT output or manual scripts.

The IAM piece people skip: the DMS replication instance needs a role that can talk to both endpoints, and if the target is encrypted with KMS, that role needs `kms:Decrypt` / `kms:GenerateDataKey`. Source and target endpoints stored in Secrets Manager so the password isn't in the DMS config in the console.

On our platform, schema changes were handled by Flyway in the CI pipeline — each deploy ran pending migrations against RDS before starting the new ECS tasks. DMS was for the initial migration from on-premise MySQL to RDS, not for ongoing changes.

The cutover itself: stop the application, wait for DMS lag to hit zero, update the connection string in Secrets Manager, restart the ECS service pointing at RDS. Total downtime was under five minutes because CDC had already synced everything except the last few seconds of writes.

```bash
aws secretsmanager update-secret --secret-id prod/order-service/db \
  --secret-string '{"host":"order-mysql.xxxx.us-east-1.rds.amazonaws.com","username":"...","password":"..."}'
aws ecs update-service --cluster prod-cluster --service order-service --force-new-deployment
```

New tasks pick up the new secret at launch. Old tasks drain. That's the cutover. Keep the on-prem source running until you've validated row counts, then decommission it so you're not paying for both.
