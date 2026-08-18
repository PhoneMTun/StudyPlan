No — bucket names cannot be duplicated, and the constraint is stronger than most people expect. A bucket name must be **globally unique across every AWS account in the world**, because bucket names appear in a globally resolvable DNS name like `my-bucket.s3.amazonaws.com`. If another company already has `reports`, I can't have it. Real names include an organisation prefix: `mycompany-orders-uploads-prod-us-east-1`.

Object keys within a bucket are also unique — uploading the same key again **overwrites** silently with no error. Without versioning, the previous content is gone permanently. With versioning enabled, the old content is retained as a previous version with its own version ID, and the latest version is what `GetObject` returns by default.

The mitigation I'd actually use in production:

```java
String key = "uploads/" + userId + "/" + UUID.randomUUID() + "-" + sanitise(originalFilename);
s3Client.putObject(PutObjectRequest.builder()
        .bucket(bucket)
        .key(key)
        .metadata(Map.of("original-filename", originalFilename))
        .build(),
    RequestBody.fromInputStream(file.getInputStream(), file.getSize()));
```

Generating a unique key server-side solves the collision problem and prevents path traversal in user-supplied filenames. A malicious upload named `../../etc/passwd` becomes harmless when the key is server-generated. The original filename goes in metadata or the database for display purposes.

For bucket naming in CloudFormation, I never hard-code. I use `!Sub "${AWS::StackName}-uploads-${AWS::AccountId}"` which guarantees uniqueness per stack and account. Hard-coded names fail the moment I deploy a second environment or another team in the same organisation tries the same name.

```yaml
UploadBucket:
  Type: AWS::S3::Bucket
  Properties:
    BucketName: !Sub "${AWS::StackName}-uploads-${AWS::AccountId}"
    VersioningConfiguration:
      Status: Enabled
```

Two related points that come up in interviews. Prefixes aren't folders — `2026/reports/summary.pdf` and `2025/reports/summary.pdf` are two entirely different keys in a flat namespace. The console displays them like a directory tree, but S3 has no concept of directories. And keys are case-sensitive — `Report.pdf` and `report.pdf` are distinct objects. On a case-insensitive filesystem like macOS, local testing might hide this until production on Linux.

If someone asks about S3 object locking or conditional writes — S3 supports conditional PUTs with `If-None-Match: *` which fails if the key already exists. That's another way to prevent accidental overwrites, useful for idempotent upload endpoints where the client retries with the same key.

```java
s3.putObject(PutObjectRequest.builder()
        .bucket(bucket)
        .key(key)
        .ifNoneMatch("*")
        .build(), body);
```

If that throws, the key already existed. Don't overwrite. Combined with versioning, even a successful overwrite is recoverable.

Versioning combined with MFA Delete provides an additional safety net — even if someone overwrites an object, the previous version is recoverable, and MFA Delete prevents permanent deletion of any version without MFA authentication.

```bash
aws s3api head-object --bucket mycompany-order-uploads-prod --key uploads/abc.csv
aws s3api list-object-versions --bucket mycompany-order-uploads-prod --prefix uploads/abc.csv
```

`head-object` tells you the current version ID. `list-object-versions` is how I recover after a silent overwrite. That's why versioning is on every bucket that holds anything we care about.

IAM doesn't change the uniqueness rules — it just controls who can `PutObject` on which prefix. Two ECS tasks with `s3:PutObject` on the same prefix can still clobber each other. Unique keys are an application problem, not an IAM problem.
