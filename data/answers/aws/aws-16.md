Yes — I've used all three for genuinely different purposes, and the answer that lands in an interview is the *why* per service, not just the list.

**S3** is object storage. We used it for several things on the order platform. User file uploads went through presigned URLs so the browser uploaded directly to S3 — the file never passed through our ECS service, which removed memory pressure and timeout risk. The Angular SPA was hosted from an S3 bucket behind CloudFront. Generated reports were stored with lifecycle policies that tiered them to Standard-IA after 30 days and Glacier after 90. And S3 was the landing zone for our data pipeline — partner CSV files dropped into a bucket triggered Lambda to process them.

```java
S3Presigner presigner = S3Presigner.builder()
        .region(Region.US_EAST_1)
        .credentialsProvider(DefaultCredentialsProvider.create())
        .build();
PresignedPutObjectRequest presigned = presigner.presignPutObject(r -> r
        .signatureDuration(Duration.ofMinutes(10))
        .putObjectRequest(p -> p.bucket(bucket).key(key).contentType(contentType)));
return presigned.url().toString();
```

The ECS task role needed `s3:PutObject` on `arn:aws:s3:::mycompany-order-uploads-prod/uploads/*` so it could generate that presigned URL. The browser then PUT directly to S3 — our service never saw the bytes.

**RDS** was our relational, transactional core. MySQL for orders and inventory, PostgreSQL for payments. The data is genuinely relational with foreign keys and joins, and financial data needs ACID transactions. We ran Multi-AZ for automatic failover — if the primary instance fails, RDS promotes the standby in another AZ within about 60 to 120 seconds. Automated backups with point-in-time recovery let us restore to any second within the retention window. A read replica handled reporting queries so heavy analytics didn't slow down the transactional workload.

Credentials came from Secrets Manager, injected into the task definition. The execution role needed `secretsmanager:GetSecretValue`. The app never had a password in `application.yml`.

**DynamoDB** handled high-write, key-access workloads — event tracking, audit logs, idempotency keys for message processing. Single-digit millisecond latency at any scale, and no connection pooling problem since it's HTTP-based rather than TCP connections like JDBC. Each ECS task just makes HTTP calls through the SDK with the task role scoped to specific table ARNs, including any GSI ARNs.

Two principles I'd state from experience. Never store file bytes in a database — file content in S3, metadata like filename and upload timestamp in the database. And choose DynamoDB only when I can define access patterns up front, because the partition key and sort key must be designed around those queries. Getting the key design wrong is expensive — changing it usually means creating a new table and migrating data.

If someone asked "why not just use RDS for everything?" — because DynamoDB gives me single-digit millisecond reads at any scale without managing connection pools across 20 ECS tasks, and S3 gives me eleven-nines durability for pennies per GB without sizing a filesystem. Each service exists because it solves a different problem better than the others.

We also used ElastiCache Redis for session storage and frequently accessed reference data — product catalog, configuration. That's not one of the three in the question but it's part of the storage picture. Sessions in Redis meant our ECS tasks were stateless and interchangeable behind the load balancer.

For backups, RDS automated snapshots ran daily with 7-day retention. S3 versioning and cross-region replication handled object durability. DynamoDB point-in-time recovery gave us continuous backups with second-level granularity. Each storage service has its own backup story and I'd know all three for an interview.

```bash
aws rds describe-db-instances --db-instance-identifier order-mysql-prod
aws dynamodb describe-table --table-name Orders
aws s3 ls s3://mycompany-order-uploads-prod/uploads/ --summarize
```

That's how I'd inspect all three in an incident. RDS for "is the primary in us-east-1a and is there a replica?", DynamoDB for consumed capacity and GSI status, S3 for whether the object actually landed.
