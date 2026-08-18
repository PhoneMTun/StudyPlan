I've hit several S3 challenges in production that aren't obvious until you're operating at scale. I'd walk through the ones that actually paged us, because that's what the interviewer is listening for — not a textbook list of S3 features.

Accidental overwrites are the most operationally important. `PutObject` with an existing key silently replaces the object — no error, no warning. We lost a generated report when two scheduled jobs wrote to the same key on the same day. Fix: versioning enabled plus server-generated keys with a UUID prefix so collisions are impossible.

```java
String key = "reports/" + LocalDate.now() + "/" + UUID.randomUUID() + "-daily.csv";
s3.putObject(PutObjectRequest.builder()
        .bucket(bucket)
        .key(key)
        .build(),
    RequestBody.fromFile(reportFile));
```

The original filename goes in metadata or in RDS for display. The key is ours.

Memory exhaustion on large files — `getObjectAsBytes()` loads the entire object into heap. A 2 GB partner CSV caused an OutOfMemoryError in our ECS task, which had a 2 GB memory limit and tried to hold the whole file plus JVM overhead. We moved to presigned URLs for user uploads so the browser uploaded directly to S3, and for server-side processing we switched to streaming with `ResponseInputStream` and processed the file line by line. That removed memory pressure, timeout risk, and bandwidth cost on the application tier in one change.

```java
try (ResponseInputStream<GetObjectResponse> in = s3.getObject(r -> r.bucket(bucket).key(key));
     BufferedReader reader = new BufferedReader(new InputStreamReader(in))) {
    reader.lines().forEach(this::processLine);
}
```

That's streaming. Don't call `readAllBytes()`.

Pagination is silent and worse than an error. `ListObjectsV2` returns a maximum of 1,000 keys per call. Code that worked perfectly on a bucket with 200 objects silently processed only the first thousand once the bucket grew to 5,000. No exception, no log warning — just missing data. Always check `isTruncated` and follow the continuation token.

```java
String token = null;
do {
    ListObjectsV2Response page = s3.listObjectsV2(r -> r.bucket(bucket).continuationToken(token));
    page.contents().forEach(this::handle);
    token = Boolean.TRUE.equals(page.isTruncated()) ? page.nextContinuationToken() : null;
} while (token != null);
```

Orphaned multipart uploads cost money invisibly. Failed large uploads leave parts stored in S3 that I'm billed for indefinitely and that don't appear in a normal object listing. An `AbortIncompleteMultipartUpload` lifecycle rule after seven days fixed it — pure cost hygiene we discovered during a billing review.

Cost surprises from the wrong storage class. We moved reports to Standard-IA thinking we'd save money, but the ops team accessed them weekly for troubleshooting. Retrieval fees exceeded the storage saving. Intelligent-Tiering would've been the right choice for that access pattern.

Permissions debugging — the two ARN forms trip people constantly. `arn:aws:s3:::bucket-name` for bucket-level actions like `ListBucket`. `arn:aws:s3:::bucket-name/*` for object-level actions like `GetObject` and `PutObject`. Getting that wrong produces `AccessDenied` that looks like a missing permission but is actually an ARN format problem.

```json
{
  "Effect": "Allow",
  "Action": ["s3:ListBucket"],
  "Resource": "arn:aws:s3:::mycompany-order-uploads-prod"
},
{
  "Effect": "Allow",
  "Action": ["s3:GetObject", "s3:PutObject"],
  "Resource": "arn:aws:s3:::mycompany-order-uploads-prod/uploads/*"
}
```

Hard-coded bucket names fail the moment I deploy a second environment. `order-uploads` works in dev until someone creates the prod stack and CloudFormation fails with `BucketAlreadyExists`. Use parameterized names with account ID or stack name.

The habits these incidents produced: versioning on every bucket that holds anything important, server-generated keys, streaming not buffering, presigned URLs for any user-facing file transfer, Intelligent-Tiering unless the access pattern is genuinely known and stable, Block Public Access left on with CloudFront in front for any public content, and lifecycle rules on every bucket from day one.

```bash
aws s3api get-bucket-versioning --bucket mycompany-order-uploads-prod
aws s3api list-multipart-uploads --bucket mycompany-order-uploads-prod
```

If `list-multipart-uploads` returns a pile of week-old uploads, that's money on fire. Put the abort rule in the same template as the bucket.
