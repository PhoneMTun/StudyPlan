For an application, always an IAM **role** — never an access key sitting in config. I'd attach a policy to the ECS task role or the Lambda execution role that grants specific DynamoDB actions on specific table ARNs. The SDK picks up temporary credentials from the default chain. Nothing to store, nothing to rotate by hand.

I name the actions instead of `dynamodb:*`. `GetItem`, `Query`, `PutItem`, `UpdateItem` — whatever that service actually does. And I include the **index ARNs**. A policy on the table alone fails with AccessDenied when you query a GSI, because each index has its own ARN. That catches people constantly.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": [
      "dynamodb:GetItem",
      "dynamodb:Query",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem"
    ],
    "Resource": [
      "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
      "arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/*"
    ]
  }]
}
```

That's what Order Service's task role had. Notification Service had a different role on a different table. Same account, no shared policy.

If the table is encrypted with a customer-managed KMS key, add `kms:Decrypt` and `kms:GenerateDataKey` on that key. The error still says DynamoDB. I've stared at the DynamoDB policy for twenty minutes before noticing KMS.

For humans I wouldn't create an IAM user with a key. I'd use IAM Identity Center permission sets — SSO, MFA, temporary credentials, group-based access. A developer in the `Developers` group gets a permission set that includes that DynamoDB policy in the dev account, and read-only `dynamodb:GetItem` / `Query` / `Scan` in prod.

```bash
aws sso login --profile dev
aws dynamodb get-item --table-name Orders \
  --key '{"customerId":{"S":"c-1"},"orderId":{"S":"o-1"}}' \
  --profile dev
```

If it has to be an IAM user — a CI system that can't assume a role, which is rare now — attach the policy to a **group**, not the user directly. Users come and go. Groups stay.

Fine-grained access is worth knowing. `dynamodb:LeadingKeys` in a condition can restrict a Cognito identity to rows matching their own partition key, so multi-tenant isolation is enforced by IAM, not only by application code:

```json
{
  "Effect": "Allow",
  "Action": ["dynamodb:GetItem", "dynamodb:Query"],
  "Resource": "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
  "Condition": {
    "ForAllValues:StringEquals": {
      "dynamodb:LeadingKeys": ["${cognito-identity.amazonaws.com:sub}"]
    }
  }
}
```

That's identity-based row filtering. We didn't need it for internal ECS services — those roles were already scoped to one table — but it's the answer if they ask about Cognito identities hitting DynamoDB directly from a mobile app.

I'd check the policy in the IAM Policy Simulator before deploying, and later use Access Analyzer to tighten it from actual CloudTrail activity rather than guessing up front.

```bash
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::123456789012:role/order-service-task \
  --action-names dynamodb:Query dynamodb:Scan \
  --resource-arns arn:aws:dynamodb:us-east-1:123456789012:table/Orders/index/byStatus
```

If `Scan` comes back implicitDeny, good — we never granted it. If `Query` on the GSI is denied, I forgot the index ARN.

On our order platform, no human and no service used long-lived keys to talk to DynamoDB. Task role for the app, Identity Center for people. That's the whole answer, with the GSI ARN as the detail that shows you've done it.
