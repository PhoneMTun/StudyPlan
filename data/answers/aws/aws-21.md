For production buckets I use **CloudFormation** as part of the stack — anything production depends on has to be in infrastructure as code so it's reproducible across environments and reviewable in pull requests. I created buckets through the console when exploring and learning, but that's not how I'd build real infrastructure.

The decisions I'd explain matter more than listing settings. No hard-coded bucket name — names are globally unique, so I use `!Sub "${AWS::StackName}-uploads-${AWS::AccountId}"` to guarantee uniqueness per stack and account. `DeletionPolicy: Retain` so deleting the CloudFormation stack doesn't delete the data — I've seen someone tear down a dev stack and lose a month of uploaded files because they forgot this. Block Public Access on all four settings — public content goes through CloudFront with an Origin Access Control, never direct bucket access. Encryption by default with a KMS key for an audit trail in CloudTrail. Versioning on with a lifecycle rule expiring old non-current versions, because storage cost grows without bound otherwise.

Here's what I'd actually put in the template:

```yaml
UploadBucket:
  Type: AWS::S3::Bucket
  DeletionPolicy: Retain
  Properties:
    BucketName: !Sub "${AWS::StackName}-uploads-${AWS::AccountId}"
    PublicAccessBlockConfiguration:
      BlockPublicAcls: true
      BlockPublicPolicy: true
      IgnorePublicAcls: true
      RestrictPublicBuckets: true
    BucketEncryption:
      ServerSideEncryptionConfiguration:
        - ServerSideEncryptionByDefault:
            SSEAlgorithm: aws:kms
            KMSMasterKeyID: !Ref UploadBucketKey
    VersioningConfiguration:
      Status: Enabled
    LifecycleConfiguration:
      Rules:
        - Id: AbortIncompleteMultipartUploads
          Status: Enabled
          AbortIncompleteMultipartUpload:
            DaysAfterInitiation: 7
        - Id: ExpireOldVersions
          Status: Enabled
          NoncurrentVersionExpiration:
            NoncurrentDays: 90
```

That `AbortIncompleteMultipartUpload` rule after seven days is almost always forgotten. Failed large uploads leave orphaned parts that I'm billed for indefinitely and that don't appear in a normal object listing. Pure cost hygiene.

For the CLI, if I'm creating a bucket interactively for a quick test:

```bash
aws s3api create-bucket --bucket my-test-bucket-$(aws sts get-caller-identity --query Account --output text) \
  --region us-east-1
```

Note that us-east-1 doesn't need a LocationConstraint, but every other region does — another common CLI stumbling block.

After creation I'd verify Block Public Access is on, encryption is configured, and versioning is enabled. Those three settings are the baseline for any bucket that holds anything important. For the SPA hosting bucket, I'd additionally configure a CloudFront Origin Access Control so only CloudFront can read objects — the bucket itself stays completely private.
