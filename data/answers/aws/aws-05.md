Cost is a real engineering constraint, so I'd start with **right-sizing**. Compute Optimizer and CloudWatch often show instances sitting at 5% CPU where dropping from an `m5.4xlarge` to an `m5.large` saves 75% with no performance impact. Newer Graviton ARM instances are typically 20 to 40% better price-performance, and a JVM runs on ARM with no code change — we'd just build a multi-arch image.

The biggest lever is pricing models. I'd use Savings Plans or Reserved Instances for the steady baseline — you commit to a dollar amount per hour for one or three years and get a significant discount. On-Demand for the variable middle. Spot instances for anything interruptible — batch jobs, CI runners, worker fleets that can tolerate interruption. Spot can be 70 to 90% cheaper than On-Demand.

I'd also turn off non-prod overnight. A dev environment running 24/7 costs the same as production but gets used eight hours a day. EventBridge cron rules that stop ASGs at 7pm and start them at 7am save roughly 65%. And use autoscaling so I'm not paying for peak capacity around the clock.

```bash
aws compute-optimizer get-ec2-instance-recommendations \
  --instance-arns arn:aws:ec2:us-east-1:123456789012:instance/i-abc
aws ce get-cost-and-usage \
  --time-period Start=2026-07-01,End=2026-08-01 \
  --granularity MONTHLY \
  --metrics UnblendedCost \
  --group-by Type=DIMENSION,Key=SERVICE
```

Compute Optimizer is the first place I look. Cost Explorer grouped by service tells me whether EC2 is even the problem — sometimes it's data transfer or idle NAT gateways.

**Follow-up: what if EC2 instances are running in multiple regions?**

Multi-region roughly doubles infrastructure cost, so the first question is whether I actually need it. For disaster recovery, I'd prefer pilot light or warm standby over full active-active — keep a minimal copy in the second region and scale up on failover rather than running full capacity in both. Cross-region data transfer is charged per GB, so keep replication traffic minimal. Consolidate everything under one AWS Organization for volume discounts and centralized billing.

If we did need a second region for DR on the order platform, I'd replicate RDS with a cross-region read replica, CRR the S3 buckets, and keep a small ECS service desired count in the DR region that we scale up on failover. Route 53 failover routing points DNS at the secondary ALB when the primary health check fails. That's a lot cheaper than running two full productions.

**Follow-up: extended downtime and we want to keep in-memory data?**

The AWS answer is **EC2 hibernation** — RAM gets written to the encrypted root EBS volume, I pay only for storage while hibernated, and processes resume on restart where they left off. But hibernation must be enabled at launch, the root volume must be encrypted, and instance types and AMI support vary. You enable it on the launch template:

```yaml
HibernationOptions:
  Configured: true
```

The honest architectural answer for most apps is to externalise state so hibernation isn't needed. Cache in ElastiCache, sessions in Redis, files in S3, any durable data in RDS or DynamoDB. Then instances become disposable — I stop them when not needed and lose nothing important. That's the pattern we followed on ECS with Fargate, where there isn't even an instance to hibernate.

Other cost hygiene I'd mention: delete unattached EBS volumes and unused Elastic IPs — those keep billing after the instance is gone. Set S3 lifecycle policies to tier old data to IA and Glacier. Use S3 Intelligent-Tiering when access patterns are unknown. Tag everything with environment and owner so cost allocation reports actually tell you where money is going. A NAT Gateway left running in an unused AZ is a surprisingly common bill.

On our order platform the biggest wins weren't fancy. We right-sized Fargate CPU and memory after looking at CloudWatch, stopped the non-prod cluster overnight, and bought a Compute Savings Plan once traffic was predictable. Spot for the report-generation workers. That mix cut compute spend without changing application code.
