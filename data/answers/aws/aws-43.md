When I'm developing locally against AWS services, I configure credentials through the standard chain — and I always avoid committing the credentials file.

**On the AWS side:** when I create an access key for an IAM user, AWS retains the **access key ID** — the `AKIA...` part — so it can identify and validate the key, along with its status and last-used timestamp. The **secret access key is shown exactly once, at creation, and is never retrievable again**. If I lose it, there is no recovery — delete the key and create a new one. That's why the console warns you to download the CSV at that moment.

**On the client side**, where the interviewer is usually pointing, the storage locations are:

**`~/.aws/credentials`** — the standard file, written by `aws configure`. Plaintext on disk, which is a real security risk. File permissions should be 600.

**Environment variables** — `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and optionally `AWS_SESSION_TOKEN` for temporary credentials from role assumption or SSO.

**`~/.aws/config`** — profiles, default region, role assumption configuration. Not the keys themselves, but references to SSO start URLs and role ARNs.

**`~/.aws/sso/cache`** and **`~/.aws/cli/cache`** — cached temporary credentials from SSO login or role assumption. These expire and are refreshed automatically.

**Instance metadata** at `169.254.169.254` for EC2, or the **container credentials endpoint** at `169.254.170.2` for ECS — where temporary role credentials come from. The SDK fetches and rotates them automatically.

```ini
# ~/.aws/credentials — plaintext, which is why this is the least preferred option
[default]
aws_access_key_id = AKIAIOSFODNN7EXAMPLE
aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY

[prod]
aws_access_key_id = AKIA...
aws_secret_access_key = ...
```

The **credentials provider chain** explains why an application needs no configuration change between environments. The SDK looks in this order: Java system properties, environment variables, web identity token (EKS IRSA), the profile file, the ECS container credentials endpoint, then the EC2 instance metadata service. That's why `DefaultCredentialsProvider.create()` works on a laptop and in production.

An application in AWS should have **no access key stored anywhere**. It uses an IAM role and the temporary credentials are fetched from the metadata endpoint and rotated automatically. Nothing on disk, nothing in an environment variable, nothing to leak.

For human users, the modern answer is **IAM Identity Center**: `aws sso login` authenticates through the browser with MFA and caches short-lived credentials. No long-lived key exists at all. If I must use an IAM user key, keep it in `~/.aws/credentials` with restrictive file permissions, enable MFA, rotate on a schedule, and use it only to **assume** a role rather than granting it permissions directly.

Where I never store keys: in source code or Git (even private repos — history is permanent, bots scan for `AKIA` strings within minutes), in Docker images (layers are inspectable), in plain environment variables in task definitions (visible in console output), in application config files packaged into the artifact, or in logs (a key in a stack trace is now in CloudWatch, replicated and retained).

Detection and response: `git-secrets` as a pre-commit hook, IAM credential reports with "last used" timestamps to find stale keys, GuardDuty for anomalous credential use. If a key leaks, deactivate it immediately — removing the commit is not sufficient.
