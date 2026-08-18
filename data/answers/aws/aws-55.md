The execution role is the IAM role Lambda assumes when your function runs. It controls what the function can call outbound — DynamoDB, S3, Secrets Manager, anything the code touches. Confusing it with the resource-based policy is the most common Lambda IAM mistake.

Every function needs CloudWatch Logs permissions at minimum. Without `logs:CreateLogGroup`, `logs:CreateLogStream`, and `logs:PutLogEvents` the function runs but produces no logs — a confusing failure to debug because there's no output to read. The managed `AWSLambdaBasicExecutionRole` policy provides exactly this and is the baseline for every function.

Beyond logging, the role grants whatever AWS services the code touches. DynamoDB read/write on specific table ARNs including GSI ARNs. S3 `GetObject` on a specific prefix. Secrets Manager `GetSecretValue` on a specific secret. One role per function, scoped to that function's needs. A shared role across many functions means the least-privileged function inherits the most-privileged one's permissions — a security anti-pattern.

The distinction interviewers are really testing: **execution role is outbound** — what the function may call. **Resource-based policy is inbound** — who may invoke the function. Two completely different directions.

If there are no logs whatsoever, the function was never invoked. The problem is the resource-based policy or trigger config, not the execution role. If the function starts, logs begin appearing, then it fails with AccessDenied, it's the execution role missing a permission on the service it's trying to call.

For poll-based sources like SQS and DynamoDB Streams, the execution role also needs read permissions on the source — `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes`, `sqs:ChangeMessageVisibility` — because Lambda polls on your behalf using your role. With push sources like S3 and SNS, the inbound permission sits on the function via `add-permission` instead.

Other common additions. `AWSLambdaVPCAccessExecutionRole` if the function runs in a VPC to reach RDS — this grants permissions to create and manage ENIs. KMS `Decrypt` if environment variables or secrets use a customer-managed key. X-Ray `PutTraceSegments` and `PutTelemetryRecords` for tracing.

Here's what I'd configure in CloudFormation:

```yaml
ProcessUploadRole:
  Type: AWS::IAM::Role
  Properties:
    AssumeRolePolicyDocument:
      Statement:
        - Effect: Allow
          Principal: { Service: lambda.amazonaws.com }
          Action: sts:AssumeRole
    ManagedPolicyArns:
      - arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
    Policies:
      - PolicyName: S3Read
        PolicyDocument:
          Statement:
            - Effect: Allow
              Action: [s3:GetObject]
              Resource: !Sub "arn:aws:s3:::${UploadBucket}/incoming/*"
```

Generate the policy from observed usage with IAM Access Analyzer rather than guessing, then tighten. Least privilege on resources, not just actions — name the specific table, bucket prefix, secret.

Never put credentials in environment variables. An access key in a Lambda env var is visible in the console and in `get-function-configuration` API output.

No logs means inbound permission problem. AccessDenied after logging means execution role problem. That's the diagnostic I'd lead with.
