The **execution role** is the IAM role that **Lambda assumes when it runs your function**. It grants the function permission to call AWS services and determines what your code can do. It is specified on the function configuration, and Lambda assumes it before invoking your handler, providing temporary credentials through the environment so the SDK picks them up automatically.

Two things it always needs at minimum:

1. **CloudWatch Logs permissions** — `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents`. Without these the function runs but **produces no logs at all**, which is a confusing failure to debug. The AWS-managed `AWSLambdaBasicExecutionRole` policy provides exactly this and is the baseline for every function.
2. **Whatever AWS services your code calls** — DynamoDB, S3, SQS, Secrets Manager.

```yaml
ProcessOrderRole:
  Type: AWS::IAM::Role
  Properties:
    AssumeRolePolicyDocument:
      Statement:
        - Effect: Allow
          Principal: { Service: lambda.amazonaws.com }    # the trust policy
          Action: sts:AssumeRole
    ManagedPolicyArns:
      - arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
    Policies:
      - PolicyName: function-permissions
        PolicyDocument:
          Statement:
            - Effect: Allow
              Action: [dynamodb:GetItem, dynamodb:PutItem, dynamodb:Query]
              Resource:
                - !GetAtt OrdersTable.Arn
                - !Sub "${OrdersTable.Arn}/index/*"
            - Effect: Allow
              Action: s3:GetObject
              Resource: !Sub "${UploadBucket.Arn}/incoming/*"
            - Effect: Allow
              Action: secretsmanager:GetSecretValue
              Resource: !Ref DbSecret
```

Note the two parts, as with any role: the **trust policy** naming `lambda.amazonaws.com` as the principal allowed to assume it, and the **permission policies** describing what it may then do.

**The distinction that is the actual point of this question** — execution role versus resource-based policy. These are two different directions of permission and confusing them is the most common Lambda IAM mistake:

| | **Execution role** | **Resource-based policy** (function policy) |
| --- | --- | --- |
| Direction | **Outbound** — what the function may call | **Inbound** — who may invoke the function |
| Attached to | The function's IAM role | The function itself |
| Example | The function may write to DynamoDB | S3 may invoke this function |
| Symptom if wrong | The function runs, then `AccessDeniedException` | **The function is never invoked at all — no logs** |

That last row is the practical diagnostic: if there are **no logs whatsoever**, the function was never called, so the problem is the resource-based policy or the trigger configuration — not your code and not the execution role. If the function starts, logs, and then fails on an AWS call, it is the execution role.

```bash
# The resource-based policy: allow S3 to invoke the function
aws lambda add-permission --function-name process-upload \
  --statement-id s3-invoke --action lambda:InvokeFunction \
  --principal s3.amazonaws.com \
  --source-arn arn:aws:s3:::my-uploads-bucket \
  --source-account 123456789012
```

**The role also needs permissions for the event source, in some cases** — a detail worth knowing. For **poll-based** sources (SQS, DynamoDB Streams, Kinesis), Lambda polls on your behalf **using the execution role**, so the role needs `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes`, or the corresponding stream permissions. This surprises people, because with a push source (S3, SNS) the inbound permission is on the function, whereas with a poll source it is Lambda using *your* role to read the source.

Other common additions:

- **`AWSLambdaVPCAccessExecutionRole`** if the function runs in a VPC, so it can create and delete the network interfaces it needs. Without this the function fails to initialise with a networking error.
- **`AWSXRayDaemonWriteAccess`** for tracing.
- **KMS `Decrypt`** if the function's environment variables use a customer-managed key, or if it reads KMS-encrypted resources.

**The practices worth stating:**

- **One role per function**, scoped to that function's needs. A shared role across many functions means the least-privileged function inherits the most-privileged one's permissions.
- **Least privilege on resources**, not just actions — name the specific table, the specific bucket prefix, the specific secret.
- **Never put credentials in environment variables.** The execution role is the mechanism; an access key in a Lambda environment variable is visible in the console and in `get-function-configuration` output.
- **Generate the policy from observed usage** with IAM Access Analyzer rather than guessing, then tighten.
