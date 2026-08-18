The honest answer distinguishes how I did it while learning from how it should be done in production.

> "For real environments, with **CloudFormation**, as part of the stack that defines the rest of the service's infrastructure. I created buckets through the console when exploring, and via the CLI for one-off scratch buckets, but anything that production depends on has to be in infrastructure as code — otherwise it is not reproducible across environments and nobody can review the settings."

**In CloudFormation**, which is the answer that matters:

```yaml
Resources:
  UploadBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain               # a template mistake must not delete data
    UpdateReplacePolicy: Retain
    Properties:
      # No hard-coded name: globally unique names collide across environments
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
              KMSMasterKeyID: !Ref UploadKey
      VersioningConfiguration:
        Status: Enabled
      OwnershipControls:
        Rules:
          - ObjectOwnership: BucketOwnerEnforced      # disables ACLs
      LifecycleConfiguration:
        Rules:
          - Id: tier-and-expire
            Status: Enabled
            Transitions:
              - { StorageClass: STANDARD_IA, TransitionInDays: 30 }
              - { StorageClass: GLACIER,     TransitionInDays: 90 }
            NoncurrentVersionExpirationInDays: 90
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 }
      NotificationConfiguration:
        LambdaConfigurations:
          - Event: s3:ObjectCreated:*
            Function: !GetAtt ProcessUploadFunction.Arn
      CorsConfiguration:
        CorsRules:
          - AllowedOrigins: ["https://app.example.com"]
            AllowedMethods: [GET, PUT, POST]
            AllowedHeaders: ["*"]
            MaxAge: 3000

  UploadBucketPolicy:
    Type: AWS::S3::BucketPolicy
    Properties:
      Bucket: !Ref UploadBucket
      PolicyDocument:
        Statement:
          - Sid: DenyInsecureTransport
            Effect: Deny
            Principal: "*"
            Action: s3:*
            Resource:
              - !GetAtt UploadBucket.Arn
              - !Sub "${UploadBucket.Arn}/*"
            Condition:
              Bool: { aws:SecureTransport: false }
```

**Via the CLI**, for completeness:

```bash
aws s3api create-bucket --bucket my-company-uploads-dev --region us-east-1
aws s3api put-public-access-block --bucket my-company-uploads-dev \
  --public-access-block-configuration \
  "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
aws s3api put-bucket-encryption --bucket my-company-uploads-dev \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms"}}]}'
aws s3api put-bucket-versioning --bucket my-company-uploads-dev \
  --versioning-configuration Status=Enabled
```

Note that for any region other than `us-east-1` you must also pass `--create-bucket-configuration LocationConstraint=<region>`, which is a small gotcha.

**The decisions worth explaining**, because listing settings is less impressive than justifying them:

- **No hard-coded bucket name.** Names are globally unique across all AWS accounts, so a fixed name breaks the second environment. Including the stack name and account id makes it deterministic and unique.
- **`DeletionPolicy: Retain`.** Deleting the stack should not delete the data. This has saved people from very bad days.
- **Block Public Access on all four settings**, which is the default and should stay that way. Public content goes through CloudFront with an Origin Access Control, not a public bucket.
- **Encryption by default with a KMS key**, so you get an audit trail of decryption and can control access to the key separately from the bucket.
- **Versioning on**, so an accidental overwrite or delete is recoverable — plus a rule expiring old non-current versions, or storage cost grows without bound.
- **`AbortIncompleteMultipartUpload`.** Failed large uploads leave orphaned parts that you are billed for indefinitely and that do not appear in a normal object listing. This rule is pure cost hygiene and is almost always forgotten.
- **`BucketOwnerEnforced`**, which disables ACLs entirely so access control lives only in policies — fewer mechanisms means fewer mistakes.
- **CORS restricted to the specific origin**, not `*`, since the browser uploads directly via presigned URLs.
