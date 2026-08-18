Aurora Serverless is Aurora that scales capacity automatically instead of you picking a fixed instance size. Capacity is measured in **ACUs** — Aurora Capacity Units — roughly 2 GiB of memory with proportional CPU. In v2 it scales in fine-grained 0.5 ACU increments, sub-second, without dropping connections.

I'd use it for dev and test databases that sit idle overnight, or for workloads with genuinely spiky traffic where a provisioned instance would be wrong-sized most of the time. Intermittent workloads like internal reporting tools or seasonal peaks are the classic case. Multi-tenant SaaS where each tenant's database has a different load profile is another good fit.

v2 fixed what made v1 painful. v1 had slow scaling, no read replicas, no Multi-AZ, and painful cold starts after pause. v2 supports all of that, so it's viable for production when load actually varies. Multi-AZ for high availability, read replicas for read scaling, and the same MySQL/PostgreSQL compatibility as provisioned Aurora.

For steady production traffic, provisioned Aurora with a Savings Plan is cheaper. Serverless buys elasticity, not performance — you pay a premium for the ability to scale up and down. A runaway query against an unbounded max ACU produces a very large bill, so I'd treat the maximum ACU as a budget decision, not just a technical one. Set a reasonable max and alarm on ACU utilization approaching it.

In CloudFormation, v2 uses `EngineMode: provisioned` with a `ServerlessV2ScalingConfiguration` — the naming is confusing, but that's the current API:

```yaml
DBCluster:
  Type: AWS::RDS::DBCluster
  Properties:
    Engine: aurora-postgresql
    EngineMode: provisioned
    ServerlessV2ScalingConfiguration:
      MinCapacity: 0.5
      MaxCapacity: 16
    MasterUsername: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:username}}"
    MasterUserPassword: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:password}}"

ServerlessInstance:
  Type: AWS::RDS::DBInstance
  Properties:
    DBClusterIdentifier: !Ref DBCluster
    DBInstanceClass: db.serverless
    Engine: aurora-postgresql
```

`db.serverless` is the instance class that opts that instance into the ACU pool. JDBC is unchanged — still PostgreSQL, still a writer endpoint and a reader endpoint.

In our setup I'd put **RDS Proxy** in front if Lambda or many ECS tasks open connections during scale events. Rapid scaling plus many application instances makes connection management important. Proxy pools and multiplexes connections — especially with Lambda where each concurrent invocation would otherwise open its own connection and potentially exhaust the database's `max_connections`.

```json
{
  "Effect": "Allow",
  "Action": [
    "rds-db:connect"
  ],
  "Resource": "arn:aws:rds-db:us-east-1:123456789012:dbuser:cluster-XXXX/app_user"
}
```

That's IAM database authentication through the proxy, if we go that route. Otherwise the ECS task still gets the password from Secrets Manager. Same pattern as provisioned RDS.

Scale-to-zero is great for dev bills — a dev database that scales to 0 ACUs overnight costs nothing for compute while idle. But a cold database at the start of a burst adds latency while it scales up. I'd keep a minimum ACU sized to baseline load in production and reserve scale-to-zero for non-prod environments.

```bash
aws rds describe-db-clusters --db-cluster-identifier order-dev \
  --query 'DBClusters[0].ServerlessV2ScalingConfiguration'
aws cloudwatch get-metric-statistics --namespace AWS/RDS \
  --metric-name ServerlessDatabaseCapacity \
  --dimensions Name=DBClusterIdentifier,Value=order-dev \
  --start-time 2026-08-18T00:00:00Z --end-time 2026-08-18T12:00:00Z \
  --period 300 --statistics Average
```

If load is constant — a production API with steady traffic 24/7 — Serverless costs more per ACU-hour than a right-sized provisioned instance. You're paying for flexibility you don't need. Match the tool to the traffic pattern.

On the order platform, prod stayed provisioned RDS MySQL. Dev and the reporting replica were the Serverless v2 candidates — idle all night, busy when someone actually ran a report. That's the cost story, not a performance story.
