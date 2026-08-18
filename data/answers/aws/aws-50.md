There are six recognised **migration strategies** — the "6 Rs" — and starting with those shows you understand that migration is a portfolio decision rather than a single technical exercise.

| Strategy | What it means | Effort | Cloud benefit |
| --- | --- | --- | --- |
| **Retire** | Decommission it — it is no longer needed | None | Immediate cost saving |
| **Retain** | Leave it on-premise, for now | None | None |
| **Rehost** ("lift and shift") | Move as-is to EC2 | **Low** | Low — you get the cloud's elasticity but not much else |
| **Replatform** ("lift and reshape") | Move with targeted changes — self-managed MySQL to RDS, or containerise onto ECS | Medium | **Good — the usual sweet spot** |
| **Repurchase** | Replace with SaaS — a self-hosted CRM becomes Salesforce | Medium | Varies |
| **Refactor / re-architect** | Rewrite cloud-native — microservices, serverless, managed services | **High** | **Highest**, but the most expensive and riskiest |

**The typical decision** for a Java web application is **replatform**: containerise it, move the database to RDS, and put it behind an ALB. That captures most of the benefit — managed backups, Multi-AZ, autoscaling, no OS patching — without a rewrite. Full refactoring is justified only where the application genuinely needs it.

**The process:**

```mermaid
flowchart LR
  A["1 Assess: discovery, dependency mapping, TCO"] --> B["2 Plan: choose a strategy per app, sequence by risk"]
  B --> C["3 Landing zone: accounts, VPC, IAM, guardrails"]
  C --> D["4 Connect: Direct Connect or Site-to-Site VPN"]
  D --> E["5 Migrate data: DMS with CDC · Snowball for bulk"]
  E --> F["6 Migrate compute: MGN, or rebuild via CI/CD"]
  F --> G["7 Test in parallel: both environments running"]
  G --> H["8 Cut over: DNS shift, low-traffic window"]
  H --> I["9 Optimise: right-size, autoscale, decommission"]
```

**1. Assess.** **AWS Application Discovery Service** or **Migration Evaluator** to inventory servers, dependencies, utilisation and licensing. The important output is the **dependency map** — the thing that most often breaks a migration is an undocumented dependency on a system nobody thought about.

**2. Plan and sequence.** Categorise every application against the 6 Rs, then migrate lowest-risk first to build confidence and learn the tooling. Start with dev and test environments, then non-critical production, then the critical systems last.

**3. Build the landing zone** before migrating anything. **AWS Control Tower** or a manually built multi-account structure: separate accounts per environment, VPC with public and private subnets across availability zones, IAM roles and Identity Center, CloudTrail, Config, GuardDuty, and SCP guardrails. Migrating into an unprepared account creates security debt you will not get back to.

**4. Establish hybrid connectivity.** **Site-to-Site VPN** to start (fast, cheap, over the internet) or **AWS Direct Connect** for a dedicated private link with consistent latency. This is what allows the phased approach where some components run in AWS and some on-premise during the transition.

**5. Migrate the data**, which is usually the hardest part.

- **AWS DMS** with **full load plus CDC** — bulk copy the data, then keep replicating changes so the target stays in sync. This is what enables a **near-zero-downtime** cutover: you switch when replication lag is near zero.
- **AWS SCT (Schema Conversion Tool)** if the engine is changing, for example Oracle to PostgreSQL. It converts DDL and flags stored procedures and proprietary SQL it cannot handle — and that manual remainder is usually the bulk of the project.
- **AWS Snowball Edge** for very large datasets where the network would take weeks: ship the data physically, then use DMS CDC to catch up the delta.
- **DataSync** for file and NAS data to S3, EFS or FSx.

**6. Migrate the compute.**

- **AWS Application Migration Service (MGN)** for rehosting — it block-level replicates a running server to AWS and lets you launch a test instance, then cut over. This is the lowest-effort path for a server you do not want to rebuild.
- **Rebuild through CI/CD** for replatforming, which is what I would prefer for an application we control: containerise it, build the image in the pipeline, deploy to ECS. You end up with reproducible infrastructure rather than a copy of a snowflake server.
- **Infrastructure as code** from the start — CloudFormation or Terraform — so the target environment is reproducible rather than hand-built.

**7. Test in parallel.** Run both environments simultaneously and compare: functional tests, **performance tests** (latency is different in the cloud, and often better but not always), integration with systems that remain on-premise, and security validation. Where possible, mirror real traffic to the new environment and compare responses.

**8. Cut over.** Freeze writes on the source, let DMS drain the last changes, validate row counts and checksums, then shift traffic. **Route 53 weighted records** allow a gradual shift — 10%, 50%, 100% — rather than an all-or-nothing switch. Keep the source available and in sync as a rollback path for a period.

**9. Optimise after migration.** This step is skipped often and matters a lot. A lift-and-shift migration typically arrives over-provisioned because on-premise sizing was based on peak capacity bought years ago. Right-size with Compute Optimizer, turn on autoscaling, buy Savings Plans for the steady baseline, apply S3 lifecycle policies, and **decommission the on-premise footprint** — because paying for both is the most common reason cloud migrations fail to deliver a cost benefit.

**The things that actually determine success:**

- **The dependency map.** Unknown dependencies are the main cause of failed cutovers.
- **A tested rollback plan.** A migration with no way back is a very stressful night.
- **Data validation, not just completion.** DMS reporting success is not the same as the data being correct — compare counts and checksums.
- **Know what DMS does not bring**: it moves tables and data, not secondary indexes, foreign keys, stored procedures, triggers, sequences or users.
- **Licensing.** Oracle and SQL Server licensing in the cloud is a real cost and compliance issue, and it is frequently discovered late.
- **Team readiness.** The team must be able to operate what is migrated. Training and runbooks are part of the migration, not an afterthought.
- **Do not migrate and refactor at once.** Doing both simultaneously means that when something breaks you cannot tell whether it was the move or the rewrite. Rehost or replatform first, stabilise, then refactor.
