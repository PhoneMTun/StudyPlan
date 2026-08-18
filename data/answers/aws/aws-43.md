The precise answer is that **AWS stores the access key id, but does not store the secret access key** — and knowing that distinction is the point of the question.

**On the AWS side:** when you create an access key for an IAM user, AWS retains the **access key id** (the `AKIA...` part) so it can identify and validate the key, and its status and last-used timestamp. The **secret access key is shown exactly once, at creation, and is never retrievable again**. If you lose it, there is no recovery — you delete the key and create a new one. That is why the console warns you to download the CSV at that moment.

**On the client side**, where the interviewer is usually pointing, the storage locations are:

| Location | Notes |
| --- | --- |
| **`~/.aws/credentials`** | The standard file, written by `aws configure`. **Plaintext on disk** — worth noting as a real risk |
| **Environment variables** | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` |
| **`~/.aws/config`** | Profiles, regions, role assumption configuration — not the keys themselves |
| **`~/.aws/sso/cache`** and `~/.aws/cli/cache` | Cached **temporary** credentials from SSO or role assumption |
| **Instance metadata / container credentials endpoint** | Where **temporary** role credentials come from — `169.254.169.254` for EC2, `169.254.170.2` for ECS |

```ini
# ~/.aws/credentials — plaintext, which is why this is the least preferred option
[default]
aws_access_key_id = AKIAIOSFODNN7EXAMPLE
aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
```

**The credentials provider chain**, which explains why an application needs no configuration change between environments — the SDK looks in this order:

1. Java system properties
2. Environment variables
3. Web identity token (used by EKS IRSA)
4. The profile file (`~/.aws/credentials`)
5. **The ECS container credentials endpoint**
6. **The EC2 instance metadata service**

That is why the same `DefaultCredentialsProvider.create()` code works on a laptop and in production.

**The point I would make, because it is what the question is really testing:** an application in AWS should have **no access key stored anywhere**. It uses an IAM role — an ECS task role, an EC2 instance profile, an EKS service account, a Lambda execution role — and the temporary credentials are fetched from the metadata endpoint and rotated automatically by the SDK. There is nothing on disk, nothing in an environment variable, and nothing to leak.

**For human users**, the modern answer is **IAM Identity Center**: `aws sso login` authenticates through the browser with MFA and caches short-lived credentials in `~/.aws/sso/cache`. No long-lived key exists at all. If you must use an IAM user key, keep it in `~/.aws/credentials` with restrictive file permissions, enable MFA, rotate on a schedule, and use it only to **assume** a role rather than granting it permissions directly.

**Where keys must never be stored:**

- **In source code or a Git repository.** Even a private one — history is permanent, and this is the most common cause of AWS account compromise. Bots scan public GitHub for `AKIA` strings continuously and find keys within minutes.
- **In a Docker image.** Layers are inspectable by anyone who can pull the image.
- **In a plain environment variable in a task definition or CloudFormation template**, where they appear in the console and in API output.
- **In application configuration files** that get packaged into the artifact.
- **In logs.** A key in a stack trace is now in your log aggregation system, replicated and retained.

**Detection and response**, worth adding: `git-secrets` as a pre-commit hook to prevent commits containing keys; **IAM credential reports** and the "last used" timestamp to find and delete keys nobody is using; **GuardDuty** to detect anomalous credential use; and if a key does leak, **deactivate it immediately** — removing the commit is not sufficient, and you must assume it has already been harvested.
