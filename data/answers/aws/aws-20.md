A bucket policy is a **resource-based IAM policy** attached to the bucket itself. It says "these principals may access me." That contrasts with an identity-based IAM policy attached to a user or role that says "this principal may access these resources."

The key difference: bucket policies can grant access to principals in other AWS accounts and to anonymous users. An IAM policy in my account cannot grant access to someone in a different account — the other account needs a bucket policy or a cross-account role.

Here's what I'd actually configure:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::123456789012:role/OrderServiceTaskRole" },
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::my-company-order-uploads/*"
    },
    {
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::my-company-order-uploads", "arn:aws:s3:::my-company-order-uploads/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

The Allow statement grants the Order Service task role read and write on objects. The Deny statement blocks any request not over HTTPS. An explicit Deny always wins over any Allow anywhere in the evaluation — that's why Deny statements are the strongest guardrail.

Two patterns I'd put on every bucket. Deny unencrypted uploads — a Deny on `PutObject` where the encryption header isn't present or doesn't match my KMS key. Deny insecure transport — reject any request where `aws:SecureTransport` is false. Block Public Access should stay on by default; while it's enabled, even a policy with `"Principal": "*"` won't take effect.

Evaluation rules: default deny, explicit Deny beats Allow, and Block Public Access overrides everything. For everyday access within one account, IAM policies on the task role are simpler and sufficient. Bucket policies shine for cross-account access, enforcing encryption and TLS at the bucket level regardless of what IAM policies say, and restricting access to a specific VPC endpoint so data can only be accessed from inside the VPC.

The most common mistake is the two ARN forms. `arn:aws:s3:::bucket-name` for bucket-level actions like `ListBucket` and `GetBucketLocation`. `arn:aws:s3:::bucket-name/*` for object-level actions like `GetObject` and `PutObject`. Getting that wrong produces confusing `AccessDenied` errors that look like a permission problem but are actually an ARN format problem. I've debugged that more than once.

For our upload bucket, the ECS task role had an IAM policy granting `s3:PutObject` on the uploads prefix. The bucket policy added the TLS-only Deny as a guardrail so even if someone misconfigured the IAM policy, unencrypted or HTTP access was blocked at the bucket level.
