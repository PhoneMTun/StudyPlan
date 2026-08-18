Migrating from on-premise, I'd frame the options with the **6 Rs** and pick the strategy per application rather than one approach for everything.

**Retire** what's no longer needed — legacy systems nobody uses but everyone's afraid to turn off. **Retain** what must stay on-premise for now — regulatory, latency, or integration constraints. **Rehost** as lift-and-shift to EC2 — fastest, least risk, least benefit. **Replatform** with targeted changes — containerise onto ECS, move MySQL to RDS, use ElastiCache for sessions. **Repurchase** as SaaS — move email to SES, CRM to Salesforce. **Refactor** fully cloud-native — break monoliths into microservices, adopt managed services, serverless where it fits.

For most Java web apps the sweet spot is **replatform** — containerise, move the database to RDS, put it behind an ALB. You get managed backups, Multi-AZ, and autoscaling without the risk of refactoring and migrating simultaneously.

The process I'd follow. **Assess** with Application Discovery Service to build a dependency map — unknown dependencies are the main cause of failed cutovers. Inventory every server, database, and integration point. **Plan and sequence** lowest-risk first: dev and test environments, then non-critical production, then critical systems last. Each wave teaches lessons for the next.

Build a **landing zone** first — multi-account structure via Control Tower, VPC with public and private subnets across AZs, IAM and Identity Center, CloudTrail, Config, GuardDuty, SCP guardrails — before migrating anything into an unprepared account.

Establish **hybrid connectivity** via Site-to-Site VPN to start or Direct Connect for consistent latency and higher bandwidth. Both environments run in parallel during transition so I can cut over gradually rather than big-bang.

**Data is usually the hardest part.** DMS with full load plus CDC keeps the target in sync so cutover happens when replication lag is near zero. SCT handles engine conversions like Oracle to PostgreSQL, flagging stored procedures it can't auto-convert. Snowball Edge for datasets where the network transfer would take weeks — ship a physical appliance, load data, ship it back.

```bash
aws dms describe-replication-tasks --filters Name=replication-task-id,Values=onprem-mysql-to-rds
aws dms describe-table-statistics --replication-task-arn arn:aws:dms:...:task:abc
```

I watch CDC lag and per-table row counts, not just task status. When lag is near zero, we schedule the cutover window.

For compute, **MGN (Application Migration Service)** does block-level rehosting for servers I don't want to rebuild. For apps we controlled, rebuild through CI/CD onto ECS with CloudFormation from day one so the target is reproducible, not a copy of a snowflake server.

```bash
aws ecr get-login-password | docker login --username AWS --password-stdin 123456789012.dkr.ecr.us-east-1.amazonaws.com
docker push 123456789012.dkr.ecr.us-east-1.amazonaws.com/order-service:$GIT_SHA
aws ecs update-service --cluster prod-cluster --service order-service --force-new-deployment
```

That's the replatform path. Same image we already ran in Docker on-prem, now scheduled by ECS.

**Test in parallel** — functional, performance, integration with on-prem systems still running. Cut over during a low-traffic window. Use Route 53 weighted records for gradual traffic shift — 10% to AWS, monitor, increase. Keep the on-prem source as rollback. Validate row counts and checksums — DMS reporting success is not the same as data being correct.

```yaml
WeightedToAws:
  Type: AWS::Route53::RecordSet
  Properties:
    Name: api.example.com
    Type: A
    SetIdentifier: aws
    Weight: 10
    AliasTarget:
      DNSName: !GetAtt AwsAlb.DNSName
      HostedZoneId: !GetAtt AwsAlb.CanonicalHostedZoneID
```

Weight 10 versus 90 on the on-prem record. Watch error rate and latency, then flip.

Then **right-size** with Compute Optimizer, turn on autoscaling, buy Savings Plans, and decommission on-prem. Paying for both environments is the most common reason cloud migrations fail to deliver cost benefit.

Don't migrate and refactor at once — when something breaks you can't tell whether it was the move or the rewrite. We moved the order platform as containers talking to RDS, then broke out Payment and Notification as separate services after we were stable on AWS. Two projects, two risk windows.
