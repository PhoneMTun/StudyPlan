To trigger Lambda when a file lands in S3, I configure an event notification on the bucket and add a resource-based policy so S3 can invoke the function. Without the permission, S3 cannot call Lambda even if the notification is configured — the function is never invoked and produces no logs at all.

Here's what I'd actually configure in CloudFormation:

```yaml
ProcessUploadPermission:
  Type: AWS::Lambda::Permission
  Properties:
    FunctionName: !GetAtt ProcessUploadFunction.Arn
    Action: lambda:InvokeFunction
    Principal: s3.amazonaws.com
    SourceArn: !Sub "arn:aws:s3:::${UploadBucket}"
    SourceAccount: !Ref AWS::AccountId

UploadBucket:
  Type: AWS::S3::Bucket
  DependsOn: ProcessUploadPermission
  Properties:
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

The `DependsOn: ProcessUploadPermission` matters. CloudFormation test-invokes the Lambda during bucket creation to validate the notification configuration. Without the permission already in place, I get "Unable to validate destination configurations" and the stack fails.

Prefix and suffix filters prevent the function firing on every object in the bucket. Without them, a log file or a temp file landing in the bucket triggers the processor unnecessarily.

For the CLI, after deploying the function separately:

```bash
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com --source-arn arn:aws:s3:::my-upload-bucket

aws s3api put-bucket-notification-configuration --bucket my-upload-bucket \
  --notification-configuration '{"LambdaFunctionConfigurations":[{"LambdaFunctionArn":"arn:aws:lambda:...:function:process-upload","Events":["s3:ObjectCreated:*"],"Filter":{"Key":{"FilterRules":[{"Name":"prefix","Value":"incoming/"},{"Name":"suffix","Value":".csv"}]}}}]}'
```

Things I've hit in production. Never write output back into the same prefix the trigger watches — that causes recursive invocation where the function's output triggers itself indefinitely until Lambda throttles it. The handler must be idempotent because delivery is at-least-once with two automatic retries on failure. S3 event keys are URL-encoded — `my+report.csv` in the event, and if I use the raw key I get a `NoSuchKey` error. Use the decoded key.

Configure a DLQ or on-failure destination on the Lambda. Without one, a failed event disappears after two retries with no record of what was lost. For important file processing, I'd also write a manifest to a separate S3 prefix recording which files were processed successfully, so I can audit and reprocess if needed.
