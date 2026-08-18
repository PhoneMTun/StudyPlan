Through the JDBC connection string, with the credentials from **Secrets Manager** and network access controlled by **security groups** — and no publicly accessible database.

**The network setup, which is the part that matters:**

```mermaid
flowchart LR
  ALB["ALB · public subnet"] --> Task["ECS task · private subnet<br/>SG: app-sg"]
  Task -->|"port 3306"| RDS[("RDS MySQL · private subnet<br/>SG: db-sg, inbound from app-sg only")]
  Task -->|"IAM task role"| SM["Secrets Manager<br/>db credentials"]
  Dev["Developer laptop"] -.->|"blocked: no public route"| RDS
  Dev -->|"SSM Session Manager port forward"| Bastion["No bastion needed"] -.-> RDS
```

1. **The RDS instance is in private subnets** with `PubliclyAccessible: false`. There is no route from the internet to it at all — this is the primary control, and it matters more than any credential.
2. **A DB subnet group** spanning at least two availability zones, so Multi-AZ failover is possible.
3. **Security groups reference each other, not CIDR ranges.** The database security group's inbound rule allows port 3306 **from the application's security group**, not from an IP range. That way scaling the application to new tasks or instances requires no security group change, and nothing outside the application can connect even from inside the VPC.

**The application configuration:**

```yaml
spring:
  datasource:
    url: jdbc:mysql://orders-db.abc123.us-east-1.rds.amazonaws.com:3306/orders?useSSL=true&requireSSL=true&serverTimezone=UTC
    username: ${DB_USERNAME}
    password: ${DB_PASSWORD}
    hikari:
      maximum-pool-size: 10
      minimum-idle: 5
      connection-timeout: 30000
      max-lifetime: 1200000        # below the RDS wait_timeout, so the pool recycles first
  jpa:
    hibernate:
      ddl-auto: validate           # never update or create in production
```

**Credentials come from Secrets Manager, not from the configuration file.** Two ways, and both avoid ever storing a password:

Injected by ECS directly into the task definition, which is the simplest:

```json
"secrets": [
  { "name": "DB_USERNAME", "valueFrom": "arn:aws:secretsmanager:...:secret:prod/db:username::" },
  { "name": "DB_PASSWORD", "valueFrom": "arn:aws:secretsmanager:...:secret:prod/db:password::" }
]
```

Or resolved by Spring at startup using the task role:

```yaml
spring:
  config:
    import: aws-secretsmanager:/prod/orders-db
  datasource:
    password: ${password}
```

Either way, the **IAM task role** is what authorises reading the secret, so there is no bootstrap credential to protect.

**The details that make this a credible answer:**

**Use the RDS endpoint DNS name, never an IP.** On a Multi-AZ failover, AWS repoints the endpoint's DNS to the standby. An application holding a cached IP will not follow it. Related: set the JVM's DNS TTL (`networkaddress.cache.ttl`) to something short like 60 seconds, because the JVM caches DNS **forever** by default in some configurations, which is a genuinely notorious cause of failover not working.

**Use the reader endpoint for reads.** With a read replica or Aurora, `@Transactional(readOnly = true)` combined with a routing datasource sends read queries to the replica endpoint, taking load off the writer.

**Enforce TLS.** `useSSL=true&requireSSL=true` with the RDS CA bundle, so traffic within the VPC is still encrypted.

**Size the connection pool with the total in mind.** This is the mistake worth flagging: 20 ECS tasks with a pool of 10 each is 200 connections, which can exceed the instance's `max_connections`. Scaling the application tier can therefore break the database tier. `max-lifetime` should also be shorter than the database's `wait_timeout`, or the pool hands out connections the server has already closed.

**IAM database authentication** is the option worth naming as the more advanced approach: instead of a password, the application requests a short-lived auth token from IAM. No password exists at all, which removes the rotation problem entirely. The trade-offs are a token lifetime of 15 minutes and a lower connection rate limit, so it suits some workloads better than others.

**How a developer connects**, since it is a natural follow-up: not with a public database. Either through **SSM Session Manager port forwarding** to a private instance — which needs no bastion host, no SSH key and no open inbound port, and is fully audited in CloudTrail — or through a bastion in a public subnet if the older pattern is in place. And read-only credentials for developers, with production write access restricted.
