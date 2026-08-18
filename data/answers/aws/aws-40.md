**Never in the application.** Credentials belong in a managed secret store, retrieved at runtime using an IAM role — so there is no credential to store in the first place for AWS service access.

The layered answer, from best to acceptable:

**1. For AWS service access — use an IAM role and store nothing at all.** This is the most important point and the one to lead with. An ECS task role, an EC2 instance profile, an EKS service account (IRSA) or a Lambda execution role provides **temporary, automatically rotated credentials** through the SDK's default provider chain. There is no access key anywhere: nothing to leak, nothing to rotate, nothing to find in a Git history.

```java
// Works identically on a laptop (local profile) and in ECS (task role)
S3Client.builder().credentialsProvider(DefaultCredentialsProvider.create()).build();
```

**2. For non-AWS secrets — AWS Secrets Manager.** Database passwords, third-party API keys, JWT signing keys. Secrets Manager gives:

- **Automatic rotation**, including built-in rotation for RDS credentials.
- **Encryption at rest with KMS**, so access to the key is a separate control.
- **Fine-grained IAM access** per secret, so a service can read only its own.
- **CloudTrail auditing** of every retrieval, so you can see who read what.
- **Cross-region replication** for disaster recovery.

Two ways to consume it. Injected directly by ECS into the task definition, which is simplest:

```json
"secrets": [
  { "name": "DB_PASSWORD",
    "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/db-abc:password::" }
]
```

Or resolved by Spring at startup using the task role:

```yaml
spring:
  config:
    import: aws-secretsmanager:/prod/order-service
  datasource:
    password: ${db-password}
```

**3. AWS Systems Manager Parameter Store** for configuration that is sensitive but does not need rotation. `SecureString` parameters are KMS-encrypted, and the standard tier is **free** — versus roughly $0.40 per secret per month for Secrets Manager. So the practical split is: Parameter Store for configuration and low-churn secrets, Secrets Manager for anything needing rotation or cross-region replication.

**4. Kubernetes Secrets, with a caveat.** On EKS, Kubernetes Secrets are only **base64-encoded, not encrypted**, by default. They need envelope encryption with KMS enabled on the cluster, or better, the **External Secrets Operator** or Secrets Store CSI driver pulling from Secrets Manager.

**5. HashiCorp Vault** if you need to be cloud-agnostic or want dynamic, short-lived database credentials generated per session.

**What you must never do**, and stating these explicitly is part of the answer:

- **Never hard-code credentials in source code.** Even in a private repository — a key in Git history is a key that must be rotated, and history is forever.
- **Never commit them in `application.properties` or a `.env` file.**
- **Never bake them into a Docker image.** Image layers are inspectable, and anyone who can pull the image has the secret.
- **Never put them in plain environment variables in a task definition or CloudFormation template**, where they appear in the console, in `describe-task-definition` output, and in stack parameters.
- **Never log them.** A secret in a stack trace or a debug log is now in your log aggregation system, replicated and retained.
- **Never use long-lived IAM user access keys** for an application. If you absolutely must (an on-premise system, a CI runner outside AWS), rotate them on a schedule and scope them to the minimum permissions.

**The practices worth adding:**

- **`git-secrets` or a similar pre-commit hook**, because this mistake happens constantly and the hook is the only reliable prevention.
- **Least privilege per service.** Each service reads only its own secrets, so a compromise of one does not expose the others.
- **Rotation.** Secrets Manager can rotate RDS credentials automatically with a Lambda; the application picks up the new value because it resolves the secret rather than holding a static password.
- **Cache retrieved secrets in memory** with a TTL rather than calling Secrets Manager on every request — it is an API call with latency, cost and a rate limit.
- **If a secret leaks, rotate it immediately.** Removing the commit is not enough; assume it is compromised.
- **Audit with CloudTrail**, and alert on unusual secret access patterns.

**The one-line summary:** for AWS services, an IAM role so there is no credential at all; for everything else, Secrets Manager or Parameter Store, accessed via that role. The goal is that no human and no artifact ever holds a long-lived credential.
