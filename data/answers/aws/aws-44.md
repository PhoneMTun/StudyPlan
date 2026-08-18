IAM was the permission layer for everything on AWS — who could do what, on which resources, under which conditions. Our approach on the order platform had a few non-negotiables, and I'd walk through them the way we actually ran them rather than reciting IAM theory.

Separate AWS accounts per environment under Organizations, with Service Control Policies as guardrails — deny unapproved regions, prevent disabling CloudTrail, restrict instance types to approved sizes. A mistake in dev literally cannot touch production because account boundaries are the strongest isolation AWS offers. No policy misconfiguration crosses an account boundary the way it can within a single account using tags or namespaces.

Applications never used IAM users. Every ECS service and Lambda function ran with its own role scoped to exactly what it needed. Order Service could read its Secrets Manager secret, write to its DynamoDB table and S3 prefix, publish to its SNS topic — nothing more. Compromising one service didn't expose another's data because the roles were independent.

```json
{
  "Effect": "Allow",
  "Action": ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:Query"],
  "Resource": [
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
    "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/*"
  ]
}
```

That's an application policy. Humans were a different path. They signed in through Identity Center with MFA and assumed roles via permission sets. Nobody held a long-lived production access key. Access was group-based — Developers, ReadOnlyAnalysts, Administrators — so onboarding was adding someone to a group, not auditing a dozen individual policies. Offboarding was removing them from the group.

Least privilege was verified, not assumed. We used IAM Access Analyzer to generate policies from CloudTrail activity and tightened from there. Developers had full access in dev, read-only in production, and production write required a break-glass role with additional approval and a session time limit.

```bash
aws identitystore list-users --identity-store-id d-xxxxxxxxxx
aws sso login --profile prod-readonly
aws iam generate-service-last-accessed-details --arn arn:aws:iam::123456789012:role/order-service-task
```

That last command is how I find unused actions on a role. If Order Service hasn't called `s3:DeleteObject` in 90 days, it shouldn't have it.

Guardrails used explicit Deny — since Deny overrides any Allow, we'd deny S3 requests not over TLS, deny deletion of CloudTrail trails, deny disabling GuardDuty, require MFA for sensitive actions like deleting S3 buckets or modifying IAM policies. Root had MFA enabled, access keys deleted entirely, and any root account usage triggered an immediate alert to the security team.

```json
{
  "Effect": "Deny",
  "Action": "s3:*",
  "Resource": "*",
  "Condition": {
    "Bool": { "aws:SecureTransport": "false" }
  }
}
```

That's a bucket policy fragment we put on every bucket. HTTP uploads fail. No application change required.

CloudTrail ran in every account with logs delivered to a separate audit account so they couldn't be tampered with from a compromised production account. AWS Config for compliance rules — "are all S3 buckets encrypted," "do all EC2 instances have IMDSv2 enabled." GuardDuty for anomaly detection — crypto-mining, credential exfiltration, communication with known-malicious IPs.

IAM itself was defined in CloudFormation so permission changes went through pull request and code review. Changing a production role's policy was the same process as changing application code — PR, review, merge, deploy. No one edited IAM policies in the console for production.

Service Control Policies at the Organization level provided the ceiling. Even if someone attached `AdministratorAccess` to a role in the dev account, the SCP prevented creating resources in unapproved regions or disabling logging. Defense in depth — IAM policies grant access, SCPs cap what's possible, and explicit Deny statements in both provide guardrails that survive misconfiguration.

Accounts as the isolation boundary. Roles and temporary credentials everywhere. Deny as the guardrail that beats every Allow.
