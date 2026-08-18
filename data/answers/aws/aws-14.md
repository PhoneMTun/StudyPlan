**Yes, I have used the AWS CLI**, and **no — you should absolutely not be the root user to use it.** Using root credentials for CLI access is a serious security anti-pattern, and saying so is the main point of this question.

**Who should you be instead?** In order of preference:

1. **An IAM role**, with no long-lived credentials at all. On an EC2 instance this is an instance profile; in ECS a task role; on EKS, IRSA. The SDK and CLI pick these up automatically from the metadata endpoint and rotate them.
2. **IAM Identity Center (formerly AWS SSO)** for human users. `aws sso login` produces short-lived credentials tied to your corporate identity, with MFA. This is the current best practice for developers.
3. **An IAM user with an access key**, scoped to least privilege and with MFA — acceptable but the weakest option, because a long-lived key is a long-lived liability.

**Why never root:**

- The root user has **unrestricted access to everything**, including billing, account closure and the ability to remove all other administrators. Its permissions cannot be limited by IAM policy.
- A leaked root key is a total account compromise with no containment.
- Root actions are harder to attribute, since there is one root user rather than a named identity per person.
- Best practice is to **enable MFA on root, delete any root access keys entirely, and never use it** — except for the handful of tasks that genuinely require it, such as closing the account, changing the support plan, or changing the account name and email.

**How you configure it:**

```bash
# Named profiles — the pattern I use, one per account/environment
aws configure --profile dev
aws configure --profile prod

aws s3 ls --profile prod
export AWS_PROFILE=prod        # or set it for the session
```

```ini
# ~/.aws/config — role assumption, which is the better pattern
[profile dev]
region = us-east-1
output = json

[profile prod]
role_arn = arn:aws:iam::999988887777:role/DeveloperReadOnly
source_profile = dev
mfa_serial = arn:aws:iam::111122223333:mfa/my.name
region = us-east-1
```

That configuration means you hold credentials for one low-privilege account and **assume a role** into production, with MFA required. The credentials you obtain are temporary. It is the model I would advocate for.

**With SSO, cleaner still:**

```ini
[profile prod]
sso_start_url = https://mycompany.awsapps.com/start
sso_region = us-east-1
sso_account_id = 999988887777
sso_role_name = DeveloperAccess
```

```bash
aws sso login --profile prod    # browser-based, MFA, short-lived credentials
```

**The credentials provider chain**, worth naming because it explains why the same code works everywhere: the CLI and SDKs look for credentials in a fixed order — command-line options, environment variables (`AWS_ACCESS_KEY_ID` etc.), the `~/.aws/credentials` file, the ECS container credentials endpoint, then the EC2 instance metadata service. That is why an application needs no code change between a laptop and a production task role.

**What I actually used the CLI for:** inspecting ECS services and tasks during incidents (`describe-services`, `describe-tasks`, `execute-command`), reading logs (`aws logs tail --follow`), checking S3 contents, invoking Lambda functions for testing, retrieving secrets, and CloudFormation deployments inside the pipeline. Two practical notes: `--dry-run` on EC2 operations verifies permissions without acting, and `--query` with JMESPath is far better than piping to `grep` for extracting specific fields.

**One more security point worth making:** never put credentials in environment variables in a Dockerfile or commit them to Git. Even in a private repository, a key in history is a key that has to be rotated. Tools like `git-secrets` as a pre-commit hook exist because this happens constantly.
