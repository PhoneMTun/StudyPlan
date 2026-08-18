I connect Spring Boot to RDS through the JDBC connection string, with credentials from **Secrets Manager** and network access controlled by security groups — and no publicly accessible database.

The RDS instance sits in private subnets with `PubliclyAccessible: false`. The database security group's inbound rule allows port 3306 from the **application's security group**, not from a CIDR range. So scaling to new ECS tasks requires no security group change — any task in the application security group can connect. And nothing outside the application can connect even from inside the VPC.

```yaml
spring:
  datasource:
    url: jdbc:mysql://orders-db.abc123.us-east-1.rds.amazonaws.com:3306/orders?useSSL=true&requireSSL=true
    username: ${DB_USERNAME}
    password: ${DB_PASSWORD}
  jpa.hibernate.ddl-auto: validate
```

Credentials come from Secrets Manager, injected by ECS into the task definition as secrets:

```json
"secrets": [
  { "name": "DB_USERNAME", "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/order-service/db:username::" },
  { "name": "DB_PASSWORD", "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/order-service/db:password::" }
]
```

The task execution role needs `secretsmanager:GetSecretValue` on that secret ARN. Either way, no password in the config file, the Docker image, or Git.

I'd use the RDS endpoint DNS name, never an IP. On Multi-AZ failover, AWS repoints the endpoint to the standby and a cached IP won't follow. The JDBC URL stays the same through failover — that's the whole point of the endpoint abstraction.

Size the connection pool with the total in mind. If I have 20 ECS tasks each with a HikariCP pool of 10, that's 200 connections. A `db.t3.medium` RDS instance has a default `max_connections` of around 150. I'd either reduce the pool size per task, use **RDS Proxy** to multiplex connections, or size the instance up. We hit this when we scaled from 3 to 10 tasks and started seeing "Too many connections" errors.

For developer access, not a public database. **SSM Session Manager port forwarding** — no bastion host, no SSH key, no open inbound port, IAM-controlled, and every session logged in CloudTrail:

```bash
aws ssm start-session --target i-bastion-instance-id \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters "host=orders-db.abc123.us-east-1.rds.amazonaws.com,portNumber=3306,localPortNumber=3306"
```

Then connect locally with any MySQL client to `localhost:3306`. The session is audited, and I can restrict who has SSM access through IAM without opening the database to the internet.

For read scaling, I'd point reporting queries at the **reader endpoint** — Aurora and RDS read replicas expose a separate DNS name that load-balances across replicas. The writer endpoint always goes to the primary.
