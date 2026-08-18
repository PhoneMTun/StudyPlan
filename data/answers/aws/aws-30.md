Amazon Aurora is AWS's cloud-native relational database — MySQL and PostgreSQL compatible, but with a fundamentally different storage architecture underneath. Aurora separates compute from storage: database instances talk to a distributed storage layer spanning three AZs with six copies of the data. That single design decision produces most of Aurora's advantages.

Compared to RDS MySQL, Aurora gives up to 5x throughput on the same instance class, up to 15 read replicas sharing the same storage layer with typically under 100ms replication lag, failover in under 30 seconds versus 60 to 120 for RDS Multi-AZ, and storage that auto-grows in 10 GB increments up to 128 TB without me provisioning storage upfront.

For a read-heavy application, spreading reads across many low-lag replicas is the single biggest practical difference. On RDS, each read replica replicates from the primary and lag can be seconds. On Aurora, replicas share the same storage volume, so lag is typically sub-100ms.

Features worth naming from experience. The **reader endpoint** load-balances across replicas so my application doesn't need to know how many there are — I point read queries at the reader endpoint and Aurora distributes them. **Backtrack** on MySQL-compatible Aurora rewinds the entire cluster to a point in time in minutes without restoring from a backup — invaluable after a bad migration or accidental DELETE without a WHERE clause. **Fast database cloning** gives a copy-on-write clone of a multi-TB database in minutes for a realistic test environment, without doubling storage costs.

```yaml
OrderCluster:
  Type: AWS::RDS::DBCluster
  Properties:
    Engine: aurora-mysql
    EngineMode: provisioned
    DatabaseName: orders
    MasterUsername: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:username}}"
    MasterUserPassword: !Sub "{{resolve:secretsmanager:${DbSecret}:SecretString:password}}"
    BackupRetentionPeriod: 7
    StorageEncrypted: true

Writer:
  Type: AWS::RDS::DBInstance
  Properties:
    DBClusterIdentifier: !Ref OrderCluster
    DBInstanceClass: db.r6g.large
    Engine: aurora-mysql
```

JDBC still looks like MySQL. Writer endpoint for transactions, reader endpoint for reporting:

```yaml
spring:
  datasource:
    url: jdbc:mysql://${AURORA_WRITER}:3306/orders
  replica:
    url: jdbc:mysql://${AURORA_READER}:3306/orders
```

Aurora Serverless v2 scales capacity automatically in fine-grained 0.5 ACU increments for variable workloads — dev databases, intermittent reporting tools, seasonal peaks. That's a different question, but I'd mention it so they know I know the family.

When I wouldn't choose Aurora: small or low-traffic workloads where the minimum instance size and per-I/O charges cost more than a small RDS instance. Engines Aurora doesn't support — Oracle, SQL Server stay on RDS. If portability off AWS matters, Aurora is AWS-only — though the wire protocol is MySQL/PostgreSQL compatible so migration is possible.

On our order platform we stayed on RDS MySQL because our workload was moderate and the Aurora cost premium wasn't justified. If we were scaling reads significantly or needed sub-30-second failover, Aurora would've been the next step with no application code change — same JDBC driver, same SQL dialect. That's the selling point I'd emphasise: you don't rewrite the app.

```bash
aws rds describe-db-clusters --db-cluster-identifier order-aurora
aws rds failover-db-cluster --db-cluster-identifier order-aurora
```

Failover is a cluster operation, not an instance reboot. The writer endpoint DNS flips to a replica. Connection pools need to reconnect — we used a reconnect-on-failover setting in the JDBC URL so the ECS tasks recovered without a restart.

The one-line summary I'd give: Aurora is the right default for a new relational workload at meaningful scale — better performance and read scaling at a modest cost premium with zero code change because it's wire-compatible with MySQL or PostgreSQL.
