The answer depends on the migration, so I would frame it by case and then name the tools.

**The main tool: AWS Database Migration Service (DMS).**

DMS moves data from a source database to a target, and its important capability is **continuous replication with change data capture (CDC)**, which enables a **near-zero-downtime** migration.

```mermaid
flowchart LR
  Src[("Source DB<br/>on-premise MySQL")] --> RI["DMS Replication Instance"]
  RI --> Tgt[("Target<br/>RDS / Aurora")]
  SCT["Schema Conversion Tool (SCT)<br/>only for heterogeneous migrations"] -.-> Tgt
  RI --> CDC["CDC: ongoing replication<br/>keeps the target in sync"]
  CDC --> Cut["Cutover: repoint the app, minimal downtime"]
```

**How a DMS migration runs:**

1. **Create a replication instance** — an EC2 instance DMS manages, sized to the migration volume, in a VPC with network access to both source and target.
2. **Define source and target endpoints**, with credentials (from Secrets Manager) and connectivity verified.
3. **Convert the schema, if needed.** For a **homogeneous** migration (MySQL to MySQL) the schema transfers as-is. For a **heterogeneous** migration (Oracle to PostgreSQL) you use the **AWS Schema Conversion Tool (SCT)**, which converts DDL, and flags stored procedures, triggers and proprietary SQL it cannot convert automatically — that manual remainder is usually the bulk of the project effort.
4. **Create a migration task** in one of three modes: **full load** (one-time bulk copy), **full load + CDC** (bulk copy then keep syncing — the near-zero-downtime option), or **CDC only** (replicate ongoing changes to an already-loaded target).
5. **Enable premigration assessment and validation.** DMS can compare source and target row by row and report mismatches, which is what gives you confidence before cutover.
6. **Monitor** replication lag in CloudWatch and the task's table statistics for errors.
7. **Cut over.** Once CDC lag is near zero: stop writes to the source, let the last changes drain, verify counts and validation, repoint the application connection string, then start writes against the target. Downtime is minutes rather than hours.
8. **Keep the source available** as a rollback path for a period before decommissioning.

**The tool for each scenario:**

| Scenario | Approach |
| --- | --- |
| **On-premise to RDS, same engine** | DMS with full load + CDC; or `mysqldump`/`pg_dump` if downtime is acceptable |
| **On-premise to RDS, different engine** | **SCT** for the schema, then DMS for the data |
| **RDS to Aurora, same engine** | **Create an Aurora read replica of the RDS instance and promote it** — the cleanest path, minimal downtime, no DMS needed |
| **RDS snapshot restore** | Restore a snapshot into a new instance; simple but requires downtime |
| **Very large datasets with limited bandwidth** | **AWS Snowball Edge** to physically ship the data, then DMS CDC to catch up the delta |
| **Cross-region or cross-account** | Snapshot copy, or DMS |
| **Continuous hybrid replication** | DMS CDC left running indefinitely |
| **Ongoing schema changes in the application** | **Flyway or Liquibase** — versioned migrations run at application startup or from the pipeline |

**A crucial distinction to draw**, because "database migration" means two different things and a good candidate clarifies which: moving a *database from one place to another* (DMS), versus evolving a *schema over time as the application changes* (Flyway or Liquibase). For the second, the practices are that migrations are versioned in Git alongside the code, run automatically as part of deployment, are **forward-only and backward-compatible** (add nullable columns, never rename or drop in the same release as the code change), and follow the **expand-contract** pattern so old and new application versions can both run during a rolling deployment. `spring.jpa.hibernate.ddl-auto` must be `validate` or `none` in production — never `update`, and certainly never `create-drop`.

**The things that make or break a real migration:**

- **Test the migration on a copy first**, and time it, so you know the actual duration before you schedule the window.
- **Validate row counts and checksums**, not just "it completed".
- **Watch out for what DMS does not migrate**: it moves tables and data, but **not** secondary indexes, foreign keys, stored procedures, triggers, sequences or users. Those must be created separately — and best practice is to load without indexes and constraints for speed, then add them afterwards.
- **Plan the rollback.** Keep the source in sync or at least available; a migration with no rollback path is a very stressful cutover.
- **Right-size the target before cutover**, and check that connection limits, parameter groups and the security group are correct — a migration that succeeds and then fails on connections is a common outcome.
