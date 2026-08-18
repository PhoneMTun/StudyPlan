An IAM role is a set of permissions that something — a service, a person, another account — can temporarily assume via STS. Unlike an IAM user with long-lived access keys, role credentials auto-expire in minutes to hours. There's no secret to leak and forget to rotate.

Every role has two policies. A **trust policy** saying who may assume it — `"Service": "ecs-tasks.amazonaws.com"` for an ECS task role, `"Service": "lambda.amazonaws.com"` for Lambda. And **permission policies** saying what it may do once assumed — `dynamodb:PutItem` on a specific table ARN, `s3:GetObject` on a specific bucket prefix.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "ecs-tasks.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }]
}
```

That's the trust policy on our Order Service task role. Only the ECS tasks service can assume it. Then the permissions:

```json
{
  "Effect": "Allow",
  "Action": [
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Query",
    "secretsmanager:GetSecretValue",
    "sns:Publish"
  ],
  "Resource": [
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/*",
    "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/order-service/*",
    "arn:aws:sns:us-east-1:123456789012:order-events"
  ]
}
```

In our ECS setup each microservice had its own task role scoped to exactly what it needed. Order Service could read its Secrets Manager secret, write to its DynamoDB table and S3 prefix, publish to its SNS topic — nothing else. The SDK's default credential chain picked it up automatically. No keys anywhere in the codebase. Compromising one service didn't give access to another's data.

The **execution role** is a separate thing people confuse constantly. The task role is what my application code uses to call AWS services. The execution role is what the ECS agent uses before my code runs — pulling the image from ECR with `ecr:GetDownloadUrlForLayer` and `ecr:BatchGetImage`, writing to CloudWatch Logs with `logs:CreateLogStream` and `logs:PutLogEvents`, injecting secrets from Secrets Manager. Task won't start and the error mentions ECR or log streams? Execution role. App starts fine then gets AccessDenied on DynamoDB? Task role.

Lambda execution roles work the same way — scoped per function, never shared across functions with different permission needs. A function that processes uploads shouldn't inherit permissions from a function that administers IAM.

For cross-account CI, the pipeline in the tooling account assumed a role in the production account rather than holding production access keys. The trust policy on the prod role allows the CI role to assume it, with an **ExternalId** condition to prevent confused deputy attacks — a third party can't trick your role into granting access to someone else.

```bash
aws sts assume-role \
  --role-arn arn:aws:iam::999999999999:role/prod-deploy \
  --role-session-name jenkins-build-123 \
  --external-id order-platform-ci
```

That returns temporary credentials. Jenkins uses those for `aws ecs update-service`. No long-lived prod key in the CI server.

Developers assumed roles via Identity Center with MFA rather than carrying long-lived credentials. Production was read-only for most people. Write access required a break-glass role with additional approval and a session time limit.

Concepts worth naming. `sts:AssumeRole` for cross-account and human access. **IRSA on EKS** — IAM Roles for Service Accounts via OIDC and `AssumeRoleWithWebIdentity`, so pods get IAM roles without node-level credentials. **Permission boundaries** to cap maximum permissions even if someone attaches a broader policy later.

Explicit Deny always wins over any Allow. Least privilege in practice means starting restrictive and using IAM Access Analyzer to generate a policy from observed CloudTrail activity rather than guessing what permissions are needed.

The principle: attach identity to the compute, never ship a key.
