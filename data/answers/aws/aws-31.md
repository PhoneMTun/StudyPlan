**Aurora Serverless** is a deployment configuration of Aurora where **capacity scales automatically** with load, rather than you choosing a fixed instance size. You do not provision instances; you set a minimum and maximum capacity range and AWS adjusts within it.

Capacity is measured in **ACUs (Aurora Capacity Units)**, where roughly 1 ACU is 2 GiB of memory with proportional CPU and network.

**v1 versus v2**, and the distinction matters because v1's reputation was poor and v2 fixed most of it:

| | **Serverless v1** | **Serverless v2** |
| --- | --- | --- |
| Scaling granularity | Doubles: 2, 4, 8, 16 ACU | **Fine-grained, 0.5 ACU increments** |
| Scaling speed | Seconds to minutes; needed a quiet moment | **Sub-second, in place, no disruption** |
| Scale to zero | **Yes** — pauses completely when idle | Yes, on recent versions; originally minimum 0.5 ACU |
| Cold start after pause | **Seconds of latency** — the main complaint | Minimal |
| Read replicas | **Not supported** | **Supported**, up to 15 |
| Multi-AZ | No | **Yes** |
| Global Database | No | **Yes** |
| Status | Legacy | **The one to use** |

The headline improvement in v2 is that scaling happens **in place and in under a second**, without dropping connections, and it supports replicas and Multi-AZ — which is what made it viable for production rather than only for development.

```yaml
# CloudFormation: a Serverless v2 cluster
Resources:
  Cluster:
    Type: AWS::RDS::DBCluster
    Properties:
      Engine: aurora-postgresql
      EngineMode: provisioned          # v2 uses 'provisioned' with a capacity range
      ServerlessV2ScalingConfiguration:
        MinCapacity: 0.5
        MaxCapacity: 16
  Writer:
    Type: AWS::RDS::DBInstance
    Properties:
      DBClusterIdentifier: !Ref Cluster
      DBInstanceClass: db.serverless
      Engine: aurora-postgresql
```

**When Aurora Serverless is the right choice:**

1. **Development and test environments.** The clearest case. A dev database used during working hours and idle for 16 hours a day costs a fraction of a provisioned instance — and with scale-to-zero, nearly nothing overnight. This alone justifies it for most teams.
2. **Unpredictable or spiky traffic.** A new application with unknown load, or one with sharp peaks. You avoid both over-provisioning for a peak that rarely comes and under-provisioning when it does.
3. **Intermittent workloads** — internal tools, reporting databases, an admin application used a few times a day.
4. **Highly variable seasonal load**, where the difference between peak and trough is large enough that a fixed size is wrong most of the time.
5. **Multi-tenant SaaS**, where each tenant's database has a different and changing load profile.

**When to stay with provisioned Aurora:**

- **Steady, predictable load.** If the workload runs at a consistent level, a provisioned instance with a **Reserved Instance or Savings Plan** is meaningfully cheaper — Serverless costs more per ACU-hour than the equivalent provisioned capacity, and you are paying for the flexibility. Serverless is not a cost saving for constant load; it is a cost saving for *variable* load.
- **You need an instance type Serverless does not offer**, or a feature not yet supported on your engine version.
- **Very latency-sensitive workloads** where you want fully warm, fixed capacity with no scaling behaviour at all.

**The practical cautions**, which show real consideration:

- **Set the maximum thoughtfully.** An unbounded maximum plus a runaway query or a traffic-generating bug produces a very large bill. The maximum is your cost ceiling, so treat it as a budget decision.
- **Set the minimum with warm-up in mind.** A minimum that is too low means the database is cold when a burst arrives, and scaling — though fast in v2 — is not instantaneous. For production, a minimum sized to normal baseline load is the right approach; scale-to-zero belongs in dev.
- **Connection handling.** Rapid scaling combined with many application instances makes connection management important; **RDS Proxy** in front of the cluster pools and multiplexes connections, which matters especially with Lambda where each concurrent invocation would otherwise open its own.
- **It is a cost-optimisation tool, not a performance tool.** Serverless does not make queries faster; it makes capacity match demand.

**The summary I would give:** Aurora Serverless v2 is the right default for non-production environments and for genuinely variable production workloads, because you stop paying for idle capacity. For steady production load, provisioned Aurora with a Savings Plan is cheaper, and the honest framing is that Serverless buys elasticity, which is only worth paying for when the load actually varies.
