An **S3 bucket policy** is a **resource-based** IAM policy attached directly to a bucket, written in JSON, that controls who can do what to that bucket and its objects.

The defining difference from an IAM policy is direction: an **identity-based** IAM policy is attached to a user or role and says "this principal may access these resources"; a **resource-based** bucket policy is attached to the bucket and says "these principals may access me". That distinction is why bucket policies can grant access to **principals in other AWS accounts** and to anonymous users — something an IAM policy in your account cannot do.

**The structure**, with the elements named:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowOrderServiceReadWrite",
    "Effect": "Allow",
    "Principal": { "AWS": "arn:aws:iam::123456789012:role/OrderServiceTaskRole" },
    "Action": ["s3:GetObject", "s3:PutObject"],
    "Resource": "arn:aws:s3:::my-company-order-uploads/*",
    "Condition": {
      "StringEquals": { "s3:x-amz-server-side-encryption": "aws:kms" }
    }
  }]
}
```

- **`Effect`** — `Allow` or `Deny`.
- **`Principal`** — who. Required in a resource policy (an IAM policy has no `Principal`, since it is implied).
- **`Action`** — the S3 operations.
- **`Resource`** — the bucket ARN, the object ARN (`/*`), or both. This trips people up constantly.
- **`Condition`** — optional constraints, and where most of the interesting policy is.

**The three practical patterns worth knowing:**

**1. Enforce encryption — deny unencrypted uploads.**

```json
{
  "Sid": "DenyUnencryptedUploads",
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:PutObject",
  "Resource": "arn:aws:s3:::my-bucket/*",
  "Condition": { "StringNotEquals": { "s3:x-amz-server-side-encryption": "aws:kms" } }
}
```

**2. Enforce TLS — deny any request not over HTTPS.** This one should be on every bucket:

```json
{
  "Sid": "DenyInsecureTransport",
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:*",
  "Resource": ["arn:aws:s3:::my-bucket", "arn:aws:s3:::my-bucket/*"],
  "Condition": { "Bool": { "aws:SecureTransport": "false" } }
}
```

**3. Restrict to a VPC endpoint**, so the bucket is unreachable from the public internet even with valid credentials:

```json
{
  "Effect": "Deny",
  "Principal": "*",
  "Action": "s3:*",
  "Resource": "arn:aws:s3:::my-bucket/*",
  "Condition": { "StringNotEquals": { "aws:SourceVpce": "vpce-1a2b3c4d" } }
}
```

**The evaluation rules**, which is what a good interviewer probes:

1. **Default deny.** With no policy granting access, everything is denied.
2. **An explicit `Deny` always wins**, overriding any `Allow` anywhere — in the bucket policy, an IAM policy, an SCP, or a permission boundary. This is why `Deny` statements are the strongest guardrail available.
3. Access is granted if **either** the identity policy or the resource policy allows it (within the same account), and no `Deny` applies. Cross-account requires **both** the resource policy and the caller's identity policy to allow it.
4. **Block Public Access overrides everything.** It is enabled by default at account and bucket level, and while it is on, a bucket policy granting `Principal: "*"` simply will not take effect. This is AWS's guardrail against the single most common S3 misconfiguration.

**How bucket policies compare to the alternatives:**

| Mechanism | Use for |
| --- | --- |
| **Bucket policy** | Bucket-wide rules, cross-account access, enforcing encryption and TLS |
| **IAM policy** | Per-principal permissions across many buckets — the everyday choice within one account |
| **ACLs** | **Legacy.** AWS recommends disabling them via Object Ownership set to *Bucket owner enforced* |
| **Presigned URLs** | Time-limited access for a specific object, to a client with no AWS credentials |
| **Access Points** | Per-application named endpoints with their own policies, for shared buckets with many consumers |

**The practices I would state:**

- **Leave Block Public Access on.** If content must be public, serve it through **CloudFront with an Origin Access Control** and keep the bucket private. Publicly readable buckets are the classic AWS data breach.
- **Least privilege** — name specific actions and specific prefixes, not `s3:*` on `*`.
- **Never use `Principal: "*"` with `Allow`** unless you have deliberately decided the content is public.
- **Remember the two ARN forms.** `arn:aws:s3:::bucket` covers bucket-level actions such as `ListBucket`; `arn:aws:s3:::bucket/*` covers object actions such as `GetObject`. Getting this wrong produces confusing `AccessDenied` errors, and it is the most common bucket policy mistake.
- **Use the IAM Policy Simulator and Access Analyzer** to verify, rather than testing in production.
