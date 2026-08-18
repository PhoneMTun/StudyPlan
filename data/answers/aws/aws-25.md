I configure S3 in Java with the **AWS SDK for Java v2**, and the key point I always emphasise is that credentials come from the environment, not the code.

```java
@Configuration
public class AwsConfig {

    @Bean
    public S3Client s3Client(@Value("${aws.region}") String region) {
        return S3Client.builder()
                .region(Region.of(region))
                .credentialsProvider(DefaultCredentialsProvider.create())
                .build();
    }
}
```

`DefaultCredentialsProvider` walks the chain — profile file on my laptop, ECS container credentials endpoint in production, EC2 instance metadata on EC2. The same code works everywhere with no configuration switch and no keys in the codebase. The client is thread-safe and should be a singleton Spring bean — one instance shared across the application, not created per request.

For uploads I'd use `putObject` with server-side encryption specified:

```java
s3Client.putObject(PutObjectRequest.builder()
        .bucket(bucket)
        .key(key)
        .serverSideEncryption(ServerSideEncryption.AWS_KMS)
        .build(),
    RequestBody.fromInputStream(inputStream, contentLength));
```

For downloads, stream with `ResponseInputStream` rather than `getObjectAsBytes`, which loads the entire object into heap. A 2 GB file through `getObjectAsBytes` causes an OutOfMemoryError. Streaming processes it in chunks.

**Presigned URLs** are the architecturally correct pattern for browser uploads and downloads. The backend generates a time-limited URL, the browser uploads or downloads directly from S3. The file never passes through my ECS service — no memory pressure, no timeout risk, no bandwidth cost on the application tier.

```java
PresignedPutObjectRequest presigned = s3Presigner.presignPutObject(
    r -> r.signatureDuration(Duration.ofMinutes(15))
          .putObjectRequest(p -> p.bucket(bucket).key(key)));
return presigned.url().toString();
```

Other practices from production. Generate keys with a UUID prefix rather than trusting client filenames — prevents path traversal and collision:

```java
String key = "uploads/" + userId + "/" + UUID.randomUUID() + "-" + sanitise(originalFilename);
```

Paginate list operations — a plain `listObjectsV2` call returns a maximum of 1,000 keys. Code that worked on a small bucket silently processes only the first thousand once it grows. Use the continuation token to page through all results.

Test with LocalStack or MinIO via Testcontainers so integration tests don't need a real bucket or AWS credentials. The SDK points at the LocalStack endpoint and everything else stays the same.

The original filename goes in object metadata or the database for display — the S3 key is an internal identifier, not a user-facing name.
