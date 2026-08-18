An S3 bucket is a globally unique container for objects. The name must be unique across every AWS account in the world, which is why real bucket names include a company or account prefix like `mycompany-order-uploads-prod-us-east-1`. I choose a region at creation and the data physically lives there unless I configure cross-region replication.

S3 is flat, not hierarchical. An object has a key, and slashes in the key are just characters — `reports/2026/q1/summary.pdf` is one key string, not a path through directories. When I list objects with a prefix like `reports/2026/`, S3 returns all keys starting with that string. The console displays it like folders, but under the hood it's a flat namespace.

```bash
aws s3api create-bucket --bucket mycompany-order-uploads-prod-us-east-1 \
  --region us-east-1
aws s3api put-public-access-block --bucket mycompany-order-uploads-prod-us-east-1 \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

I never leave Block Public Access off. Public content goes through CloudFront with Origin Access Control, not a public bucket ACL.

Storage classes trade cost against access frequency and retrieval time. I'd explain them by when I'd actually choose each one.

**Standard** for frequently accessed, latency-sensitive data — active user uploads, SPA assets behind CloudFront, anything where I need millisecond access with no retrieval fee.

**Intelligent-Tiering** when I genuinely don't know the access pattern. S3 monitors and moves objects automatically. We used this for report storage where some files get pulled weekly and others sit for months.

**Standard-IA** for data accessed less than once a month. Cheaper storage per GB but a retrieval fee per GB accessed and a 30-day minimum storage charge. If I delete an object after five days, I still pay for 30.

**One Zone-IA** is like Standard-IA but stored in a single AZ. Cheaper, but if that AZ has an issue, the data is unavailable. Only for reproducible data.

**Glacier Instant Retrieval** for archive accessed a few times a year with millisecond retrieval. **Glacier Flexible Retrieval** for archive with retrieval in minutes to hours. **Glacier Deep Archive** for long-term compliance — cheapest storage, retrieval up to 48 hours. We used Deep Archive for seven-year audit log retention.

All classes share eleven-nines durability except One Zone-IA, which is 99.5% because it's in one AZ.

The traps I'd warn about from experience. Minimum duration charges — deleting a Standard-IA object after five days still bills for 30 days. Retrieval fees — a "cheap" storage class accessed frequently costs more than Standard. Transition costs — lifecycle policies charge per object transitioned, so moving millions of tiny files can cost more than the storage saving.

What we did on the order platform: Standard for active uploads and SPA assets. Lifecycle policy transitioning generated reports to Standard-IA at 30 days and Glacier Flexible Retrieval at 90 days. Deep Archive for seven-year compliance retention of audit exports. Intelligent-Tiering on the partner file drop bucket where access patterns varied wildly.

```yaml
UploadBucket:
  Type: AWS::S3::Bucket
  DeletionPolicy: Retain
  Properties:
    BucketName: !Sub "${AWS::StackName}-uploads-${AWS::AccountId}"
    VersioningConfiguration:
      Status: Enabled
    BucketEncryption:
      ServerSideEncryptionConfiguration:
        - ServerSideEncryptionByDefault:
            SSEAlgorithm: aws:kms
```

`DeletionPolicy: Retain` so tearing down the stack doesn't delete the files. Parameterized name so the second environment doesn't collide.

When someone asks "how do I pick?" — start with Standard, add lifecycle rules to tier down over time, and use Intelligent-Tiering if you truly don't know the pattern. Don't guess wrong on IA and pay retrieval fees on data you access weekly.

The IAM for the ECS task that writes uploads is prefix-scoped:

```json
{
  "Effect": "Allow",
  "Action": ["s3:PutObject", "s3:GetObject"],
  "Resource": "arn:aws:s3:::mycompany-order-uploads-prod-us-east-1/uploads/*"
}
```

No `s3:*`, no access to the audit prefix. Bucket-level `ListBucket` is a separate statement on the bucket ARN without the `/*`.
