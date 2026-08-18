Yes, I've used the AWS CLI extensively — and no, I would never use the root user for it. Using root credentials for CLI access is a serious security anti-pattern, and saying so clearly is the main point of this question.

For applications, I use an **IAM role** — instance profile on EC2, task role on ECS, execution role on Lambda — with no long-lived credentials at all. The SDK fetches temporary credentials from the metadata endpoint and rotates them automatically.

For humans, **IAM Identity Center** with `aws sso login` gives short-lived credentials tied to corporate identity and MFA. No long-lived access key exists at all. If it must be an IAM user with an access key, it's scoped to least privilege with MFA enabled — but that's the weakest option because a long-lived key is a liability that must be rotated on a schedule.

Why I never use root: unrestricted access to everything including billing and account closure, permissions that can't be limited by an IAM policy, and actions that are hard to attribute to a specific person. Best practice is MFA on root, delete any root access keys, and use root only for the handful of account-level tasks that genuinely require it — changing the account name, closing the account, changing the root email.

Here's what I'd actually run day to day on the order platform:

```bash
aws configure sso --profile prod
aws sso login --profile prod
aws sts get-caller-identity --profile prod
aws ecs describe-services --cluster prod-cluster --services order-service --profile prod
aws logs tail /ecs/order-service --follow --since 10m --profile prod
aws cloudformation describe-stack-events --stack-name order-service-prod --profile prod
```

`get-caller-identity` is the first thing I run after login. It prints the account and role ARN. If I expected `DeveloperReadOnly` and I see `AdministratorAccess`, I stop before I type anything else.

The credentials provider chain explains why the same code works everywhere. CLI and SDKs look for credentials in a fixed order: command-line options, environment variables, the profile file at `~/.aws/credentials`, the ECS container credentials endpoint, then the EC2 instance metadata service at `169.254.169.254`. That's why `DefaultCredentialsProvider.create()` in Java works on my laptop with a profile and in ECS with a task role — no configuration change needed.

IAM for the human using the CLI is a permission set, not AdministratorAccess. Mine in prod was read-only plus a few operational actions:

```json
{
  "Effect": "Allow",
  "Action": [
    "ecs:Describe*",
    "ecs:List*",
    "logs:GetLogEvents",
    "logs:FilterLogEvents",
    "cloudformation:Describe*",
    "cloudformation:List*"
  ],
  "Resource": "*"
}
```

Deploy was a different role assumed by Jenkins, not by me from my laptop.

I'd never put credentials in a Dockerfile or commit them to Git. Even in a private repo, a key in history must be rotated because history is permanent. Bots scan public GitHub for `AKIA` strings continuously and find exposed keys within minutes.

For detection and response: `git-secrets` as a pre-commit hook to prevent commits containing keys. IAM credential reports and the "last used" timestamp on access keys to find and delete keys nobody is using. GuardDuty to detect anomalous credential use — like an access key being used from an IP in a country where nobody on the team is located. If a key does leak, deactivate it immediately. Removing the commit is not sufficient — assume it has already been harvested.

```bash
aws iam generate-credential-report
aws iam get-credential-report --query 'Content' --output text | base64 --decode | head
```

That's how I hunt unused keys. Root should show MFA enabled and no access keys. If it doesn't, that's the first ticket of the day.
