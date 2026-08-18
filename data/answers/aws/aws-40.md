My rule for credentials in a Spring Boot app on AWS is blunt: **never in the application code or configuration files.**

For AWS service access, I use an IAM role — ECS task role, EC2 instance profile, Lambda execution role — with temporary automatically rotated credentials through `DefaultCredentialsProvider`. No access key anywhere. Nothing to leak, nothing to rotate on a schedule, nothing in Git history.

For non-AWS secrets — database passwords, third-party API keys, OAuth client secrets — **AWS Secrets Manager** with automatic rotation, KMS encryption, fine-grained IAM per secret, and CloudTrail auditing of every retrieval.

In ECS, secrets are injected into the container environment through the task definition:

```json
"secrets": [
  { "name": "DB_PASSWORD", "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/order-service/db:password::" }
]
```

The task execution role needs `secretsmanager:GetSecretValue` on that secret ARN. The secret value never appears in the task definition JSON visible in the console — ECS resolves it at launch time.

Alternatively, Spring can resolve secrets at startup:

```yaml
spring.config.import: aws-secretsmanager:/prod/order-service
```

That pulls all key-value pairs from the secret into the Spring environment. The ECS task role needs `secretsmanager:GetSecretValue`.

**Parameter Store** for configuration that's sensitive but doesn't need automatic rotation — API endpoint URLs, feature flags, non-rotating tokens. SecureString parameters are KMS-encrypted and the standard tier is free, versus Secrets Manager's per-secret monthly charge plus per-retrieval cost.

What I never do: hard-code in source code, commit in `application.properties` or `application.yml`, bake into a Docker image as an environment variable, put in plain environment variables in a task definition where they appear in console output and `describe-tasks` API responses, or log them. A secret in a stack trace is now in CloudWatch Logs, replicated across AZs and retained for 30 days.

For local development, I use a developer IAM profile through `aws sso login` — short-lived credentials, no long-lived key. Spring's `DefaultCredentialsProvider` picks up the profile automatically. The same code runs locally and in ECS with no switch.

IAM role for AWS services so there's no credential at all. Secrets Manager or Parameter Store for everything else, accessed through that role.
