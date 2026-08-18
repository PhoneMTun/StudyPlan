Through **IAM**, structured in layers rather than as a flat set of permissions. The structure is what makes this a good answer.

```mermaid
flowchart TD
  Org["AWS Organizations<br/>SCPs: account-wide guardrails"] --> Acc["Separate accounts per environment<br/>dev · test · prod"]
  Acc --> IC["IAM Identity Center<br/>human access, SSO + MFA"]
  Acc --> Roles["IAM Roles<br/>application access, no keys"]
  IC --> PS["Permission sets: ReadOnly · Developer · Admin"]
  Roles --> Task["ECS task roles · Lambda execution roles"]
  PS --> Assume["Users assume a role; temporary credentials"]
  Task --> Least["Least privilege per service"]
```

**1. Separate AWS accounts per environment.** The strongest isolation boundary AWS offers, and the first thing I would mention. Dev, test and production in different accounts means a mistake in dev **cannot** touch production — no policy misconfiguration can cross an account boundary the way it can cross a tag or a namespace. Managed under **AWS Organizations**, with **Service Control Policies** as account-wide guardrails (for example, denying region use outside approved regions, or preventing anyone from disabling CloudTrail — including administrators).

**2. Roles for applications, never users.** Every service ran with an **ECS task role** or **Lambda execution role** scoped to exactly what it needed. No access keys existed in any application. The Order Service could read its own secret and write to its own table and S3 prefix, and nothing more — so compromising one service did not expose another's data.

**3. IAM Identity Center for humans**, not IAM users. Developers signed in through corporate SSO with **MFA**, and assumed a role scoped by **permission set**. The credentials they received were temporary. Nobody held a long-lived production key.

**4. Groups and permission sets, not per-user policies.** Access was granted by group membership — `Developers`, `ReadOnlyAnalysts`, `Administrators` — so onboarding and offboarding was adding or removing someone from a group, not auditing a dozen individual policies. Per-user policies are how access control rots.

**5. Least privilege, verified rather than assumed.** Specific actions on specific resources, not `*` on `*`. The practical technique is important: writing a least-privilege policy by guessing is hard, so we used **IAM Access Analyzer** to generate policies from actual CloudTrail activity and to flag resources shared externally, then tightened from there.

**6. Environment-appropriate human access.** Developers had full access in dev, read-only in production, and production write access required assuming a break-glass role with additional approval. Most incidents can be diagnosed with read access, so this costs less than people expect.

**7. Guardrails using explicit `Deny`.** Since an explicit deny overrides any allow anywhere, `Deny` statements are the strongest control:

```json
// Deny use of regions outside the approved list, applied as an SCP
{
  "Effect": "Deny",
  "NotAction": ["iam:*", "s3:List*", "cloudfront:*", "route53:*"],
  "Resource": "*",
  "Condition": { "StringNotEquals": { "aws:RequestedRegion": ["us-east-1", "eu-west-1"] } }
}
```

Others worth naming: denying any S3 request not over TLS, denying the deletion of CloudTrail trails, and requiring MFA for sensitive actions.

**8. Root account locked down.** MFA enabled, **access keys deleted entirely**, credentials held under change control, and used only for the handful of operations that genuinely require it. Root usage triggers an alert.

**9. Auditing and detection.** **CloudTrail** in every account, with logs delivered to a separate, locked-down audit account so they cannot be tampered with from a compromised production account. **AWS Config** for compliance rules, **GuardDuty** for anomaly detection, **Security Hub** for aggregation, and IAM **credential reports** to find and remove unused users and stale keys.

**10. Infrastructure as code for IAM itself.** Roles and policies defined in CloudFormation, so a permission change goes through a pull request and code review like any other change. Manual console changes to IAM are how you end up unable to explain who can do what.

**The principles I would summarise with:**

- **Never long-lived credentials.** Roles and temporary credentials everywhere, for both humans and applications.
- **Least privilege**, generated from observed usage rather than guessed.
- **Accounts as the isolation boundary**, because it is the only boundary that cannot be misconfigured across.
- **MFA everywhere** for human access.
- **Deny as the guardrail**, since it beats every allow.
- **Auditable and reviewable** — IAM in version control, CloudTrail in a separate account.
