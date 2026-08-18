With the **AWS SDK for Java v2**, and the key point is that credentials come from the environment rather than the code.

**Dependency:**

```xml
<dependency>
    <groupId>software.amazon.awssdk</groupId>
    <artifactId>s3</artifactId>
</dependency>
<dependency>
    <groupId>software.amazon.awssdk</groupId>
    <artifactId>s3-transfer-manager</artifactId>   <!-- for large files -->
</dependency>
```

**Client configuration:**

```java
@Configuration
public class S3Config {

    @Value("${aws.region}")
    private String region;

    @Bean
    public S3Client s3Client() {
        return S3Client.builder()
                .region(Region.of(region))
                .credentialsProvider(DefaultCredentialsProvider.create())
                .build();
    }

    @Bean
    public S3Presigner s3Presigner() {
        return S3Presigner.builder()
                .region(Region.of(region))
                .credentialsProvider(DefaultCredentialsProvider.create())
                .build();
    }
}
```

The important line is `DefaultCredentialsProvider.create()`. It walks the standard chain — environment variables, system properties, the profile file, the **ECS container credentials endpoint**, then the **EC2 instance metadata service** — so the *same code* works on a developer laptop using a local profile and in ECS using the task role, with no configuration switch and **no keys in the codebase**. The client is also thread-safe and should be a singleton bean; creating one per request is a real performance mistake.

**Upload, download and delete:**

```java
@Service
@RequiredArgsConstructor
public class S3StorageService {

    private final S3Client s3Client;

    @Value("${aws.s3.bucket}")
    private String bucket;

    public String upload(MultipartFile file, String keyPrefix) throws IOException {
        String key = keyPrefix + "/" + UUID.randomUUID() + "-" + file.getOriginalFilename();

        PutObjectRequest request = PutObjectRequest.builder()
                .bucket(bucket)
                .key(key)
                .contentType(file.getContentType())
                .contentLength(file.getSize())
                .serverSideEncryption(ServerSideEncryption.AWS_KMS)
                .metadata(Map.of("uploaded-by", currentUser()))
                .build();

        s3Client.putObject(request, RequestBody.fromInputStream(
                file.getInputStream(), file.getSize()));
        return key;
    }

    public byte[] download(String key) {
        return s3Client.getObjectAsBytes(GetObjectRequest.builder()
                .bucket(bucket).key(key).build()).asByteArray();
    }

    public void delete(String key) {
        s3Client.deleteObject(DeleteObjectRequest.builder()
                .bucket(bucket).key(key).build());
    }

    public List<String> list(String prefix) {
        return s3Client.listObjectsV2Paginator(ListObjectsV2Request.builder()
                        .bucket(bucket).prefix(prefix).build())
                .contents().stream().map(S3Object::key).toList();
    }
}
```

Note `listObjectsV2Paginator` — a plain list call returns a maximum of 1,000 keys, and forgetting to paginate is a bug that only appears once the bucket grows.

**Presigned URLs — the pattern worth leading with**, because it is the architecturally correct way to handle browser uploads:

```java
public String presignedUploadUrl(String key, Duration ttl) {
    PutObjectRequest objectRequest = PutObjectRequest.builder()
            .bucket(bucket).key(key).contentType("application/pdf").build();

    return s3Presigner.presignPutObject(PutObjectPresignRequest.builder()
                    .signatureDuration(ttl)
                    .putObjectRequest(objectRequest)
                    .build())
            .url().toString();
}
```

The reason this matters: the browser uploads **directly to S3** using the URL, so the file never passes through your application. That removes the memory pressure of buffering large files, removes the request timeout risk, and removes the bandwidth cost through your service. The same technique works for downloads, giving time-limited access to a private object without making the bucket public or proxying the bytes.

**Large files — use the Transfer Manager**, which handles multipart upload, parallelism and retries for you:

```java
@Bean
public S3TransferManager transferManager() {
    return S3TransferManager.builder()
            .s3Client(S3AsyncClient.crtBuilder().region(Region.US_EAST_1).build())
            .build();
}

public void uploadLarge(Path path, String key) {
    transferManager.uploadFile(b -> b
            .source(path)
            .putObjectRequest(r -> r.bucket(bucket).key(key))
    ).completionFuture().join();
}
```

**Streaming rather than buffering** is the related point. `getObjectAsBytes` loads the whole object into heap, which will cause an `OutOfMemoryError` on a large file. For anything sizeable, stream it:

```java
try (ResponseInputStream<GetObjectResponse> in = s3Client.getObject(
        GetObjectRequest.builder().bucket(bucket).key(key).build())) {
    in.transferTo(response.getOutputStream());
}
```

**The practices worth stating:**

- **No credentials in code or configuration.** IAM role via `DefaultCredentialsProvider`, always.
- **The `S3Client` is a singleton bean** — it holds a connection pool.
- **Generate keys, do not trust filenames.** A user-supplied filename can contain path traversal characters or collide with another user's file; a UUID prefix solves both.
- **Handle `NoSuchKeyException`** and `S3Exception` explicitly rather than letting them surface as a 500.
- **Paginate list operations.**
- **Use presigned URLs for user-facing transfer** rather than proxying bytes through the service.
- **Test with Testcontainers using LocalStack or MinIO**, so tests do not depend on a real bucket, real credentials or network access.
