Through an **S3 event notification** on the bucket, targeting the Lambda function, plus a **resource-based policy** on the function permitting S3 to invoke it. Both halves are required, and forgetting the second is the usual reason it silently does not work.

**In CloudFormation**, which is how it should be done:

```yaml
Resources:
  ProcessUploadFunction:
    Type: AWS::Lambda::Function
    Properties:
      FunctionName: process-upload
      Runtime: java17
      Handler: com.example.ProcessUploadHandler::handleRequest
      MemorySize: 1024
      Timeout: 300
      Role: !GetAtt ProcessUploadRole.Arn

  # The resource-based policy: without this, S3 cannot invoke the function
  InvokePermission:
    Type: AWS::Lambda::Permission
    Properties:
      FunctionName: !GetAtt ProcessUploadFunction.Arn
      Action: lambda:InvokeFunction
      Principal: s3.amazonaws.com
      SourceArn: !Sub "arn:aws:s3:::${AWS::StackName}-uploads-${AWS::AccountId}"
      SourceAccount: !Ref AWS::AccountId          # guards against the confused deputy problem

  UploadBucket:
    Type: AWS::S3::Bucket
    DependsOn: InvokePermission                    # the permission must exist first
    Properties:
      BucketName: !Sub "${AWS::StackName}-uploads-${AWS::AccountId}"
      NotificationConfiguration:
        LambdaConfigurations:
          - Event: s3:ObjectCreated:*
            Function: !GetAtt ProcessUploadFunction.Arn
            Filter:
              S3Key:
                Rules:
                  - { Name: prefix, Value: "incoming/" }
                  - { Name: suffix, Value: ".csv" }
```

Note the `DependsOn`. CloudFormation validates the notification configuration by test-invoking, so if the permission does not yet exist the bucket creation fails with "Unable to validate the following destination configurations" — a confusing error with a simple cause.

**Via the CLI**, for completeness:

```bash
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com \
  --source-arn arn:aws:s3:::my-uploads-bucket \
  --source-account 123456789012

aws s3api put-bucket-notification-configuration \
  --bucket my-uploads-bucket \
  --notification-configuration file://notification.json
```

**The handler:**

```java
public class ProcessUploadHandler implements RequestHandler<S3Event, String> {

    private static final S3Client s3 = S3Client.create();   // outside the handler: reused

    @Override
    public String handleRequest(S3Event event, Context context) {
        for (S3EventNotificationRecord record : event.getRecords()) {
            String bucket = record.getS3().getBucket().getName();
            // The key is URL-encoded in the event: spaces arrive as '+'
            String key = URLDecoder.decode(
                    record.getS3().getObject().getUrlDecodedKey(), StandardCharsets.UTF_8);

            context.getLogger().log("Processing s3://" + bucket + "/" + key);

            try (var stream = s3.getObject(GetObjectRequest.builder()
                    .bucket(bucket).key(key).build())) {
                processCsv(stream);                          // stream, do not buffer
            } catch (Exception e) {
                context.getLogger().log("Failed: " + e.getMessage());
                throw new RuntimeException(e);                // triggers retry, then the DLQ
            }
        }
        return "OK";
    }
}
```

**The event filters** are the part worth emphasising, because they prevent a great deal of waste and a classic bug:

- **`prefix`** restricts to a "folder", so a function only fires for `incoming/` and not for every object in the bucket.
- **`suffix`** restricts by extension.
- **Event types** can be narrowed: `s3:ObjectCreated:Put`, `:Post`, `:CompleteMultipartUpload`, `s3:ObjectRemoved:*`, or `s3:ObjectRestore:Completed`.

**The gotchas that matter**, and these are what separate someone who has done it from someone who has read about it:

**1. Never write output back into the same prefix the trigger watches.** A function that reads `incoming/file.csv` and writes `incoming/file-processed.csv` triggers itself, recursively and expensively. Use a different bucket or a prefix outside the filter. AWS now has a recursive-invocation protection that stops runaway loops, but the design mistake is easy to make.

**2. It is at-least-once delivery, so the handler must be idempotent.** The same object-created event can be delivered more than once, and asynchronous invocations are retried twice on failure. Processing a file three times must not create three sets of records — we tracked processed object keys and version ids in DynamoDB with a conditional write.

**3. Only one Lambda per event type per prefix.** Overlapping notification configurations on the same bucket conflict. If several consumers need the event, send it to **SNS or EventBridge** and fan out from there, which is the better pattern anyway.

**4. Keys in the event are URL-encoded.** A file named `my report.csv` arrives as `my+report.csv`, and passing that directly to `getObject` produces a `NoSuchKey` error. Use `getUrlDecodedKey()` or decode explicitly.

**5. Set the timeout and memory realistically.** Lambda's maximum is 15 minutes; a large file may exceed it. More memory also means proportionally more CPU, so a larger allocation often runs *faster and cheaper* overall. And stream the object rather than loading it into heap.

**6. Configure a dead letter queue or on-failure destination**, or failed events are lost silently after two retries.

**The alternative worth naming: EventBridge instead of direct S3 notifications.** Enabling EventBridge on the bucket gives richer filtering, multiple targets for one event, event replay, and better observability — and it removes the one-notification-per-prefix limitation. For anything beyond a single simple consumer, that is the pattern I would use.
