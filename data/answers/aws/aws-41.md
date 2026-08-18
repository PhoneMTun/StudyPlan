An **IAM role** is an identity with permission policies attached that can be **assumed** — by an AWS service, an application, a user, or a principal in another account. Its defining property is that it has **no long-term credentials**: when a role is assumed, AWS STS issues **temporary credentials** that expire and are rotated automatically.

That contrast with an IAM user is the heart of the answer:

| | **IAM User** | **IAM Role** |
| --- | --- | --- |
| Credentials | **Long-lived** access key and secret | **Temporary**, issued by STS, auto-rotated |
| Attached to | One person or application permanently | Assumed by whoever is trusted |
| Rotation | Manual, and usually neglected | Automatic |
| Leak impact | Valid until someone notices and revokes | Expires in minutes to hours |
| Use for | Human console access (ideally via Identity Center instead) | **Applications and services — always** |

A role has two policies, and distinguishing them is a common interview probe:

- **The trust policy** (a resource-based policy) says **who may assume** the role.
- **The permission policy** (identity-based) says **what the role may do** once assumed.

```json
// Trust policy: ECS tasks may assume this role
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "ecs-tasks.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }]
}
```

```json
// Permission policy: least privilege — specific actions, specific resources
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::my-uploads/incoming/*" },
    { "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/order-service-*" }
  ]
}
```

**How I have used them:**

**1. ECS task roles — the main one.** Each service had its own role granting exactly what it needed: the Order Service could read its own Secrets Manager secret and write to its S3 prefix and its DynamoDB table, and nothing else. The application code contained **no credentials at all**; the SDK's `DefaultCredentialsProvider` picked up the task role automatically. That per-service scoping means a compromise of one service does not give access to another's data.

**2. The task execution role**, which is a distinct thing and a very common point of confusion: the **task role** is used by your application code; the **task execution role** is used by the ECS agent before your code runs, to pull the image from ECR, write to CloudWatch Logs and fetch secrets injected into the task definition. If a task cannot start and the error mentions pulling the image, it is the execution role; if the application starts and then gets `AccessDenied` calling DynamoDB, it is the task role.

**3. Lambda execution roles**, similarly scoped per function.

**4. Cross-account access.** A role in the production account with a trust policy allowing a principal from the deployment account, so the CI pipeline assumes a deployment role rather than holding production credentials. This is how you avoid ever storing production keys in Jenkins.

**5. Developer access via role assumption and Identity Center.** Developers held credentials in a low-privilege account and assumed a role into others, with **MFA required by the trust policy**. Production access was read-only for most people. Nobody had long-lived production keys.

**6. EC2 instance profiles** — the same idea for EC2, where an instance profile is the wrapper that attaches a role to an instance.

**7. Service-linked roles** for AWS services that need to act on your behalf, such as an ASG managing instances.

**The concepts worth naming to show depth:**

- **`sts:AssumeRole`** and, for federated identity, `AssumeRoleWithWebIdentity` — which is the mechanism behind **IRSA** on EKS, where a Kubernetes service account maps to an IAM role via an OIDC provider.
- **`ExternalId`** in a trust policy for third-party access, which guards against the **confused deputy** problem.
- **Permission boundaries**, which cap the maximum permissions a role can have even if someone attaches a broader policy — a useful guardrail when delegating role creation.
- **Explicit deny always wins**, in any policy, which makes `Deny` the strongest control available.
- **Least privilege**, and the practical way to achieve it: start restrictive, then use **IAM Access Analyzer** and CloudTrail to generate a policy from actually-observed usage rather than guessing.

**The principle I would end on:** attach an identity to the compute, never ship a key. If an application needs AWS access, it gets a role — and then there is no secret to leak, no rotation to forget, and no key to find in a Git history two years later.
