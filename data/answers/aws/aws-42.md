By creating a **role or policy** with the specific DynamoDB permissions and attaching it to the principal — and the distinction that matters is whether the principal is a **human** or an **application**.

**For an application — an IAM role, always.** This is the answer to give first.

```yaml
OrderServiceTaskRole:
  Type: AWS::IAM::Role
  Properties:
    AssumeRolePolicyDocument:
      Statement:
        - Effect: Allow
          Principal: { Service: ecs-tasks.amazonaws.com }
          Action: sts:AssumeRole
    Policies:
      - PolicyName: orders-table-access
        PolicyDocument:
          Version: "2012-10-17"
          Statement:
            - Effect: Allow
              Action:
                - dynamodb:GetItem
                - dynamodb:PutItem
                - dynamodb:UpdateItem
                - dynamodb:Query
              Resource:
                - !GetAtt OrdersTable.Arn
                - !Sub "${OrdersTable.Arn}/index/*"     # GSIs need their own ARN
```

Attach that as the `taskRoleArn` on the task definition, and the SDK picks up temporary credentials automatically. No keys anywhere.

**For a human user** — ideally not an IAM user at all, but a permission set in **IAM Identity Center** that grants a role they assume with MFA. If it must be an IAM user, attach a policy to a **group** rather than the user, so access is managed by group membership:

```bash
aws iam create-group --group-name DynamoReadOnly
aws iam put-group-policy --group-name DynamoReadOnly \
  --policy-name orders-read --policy-document file://policy.json
aws iam add-user-to-group --group-name DynamoReadOnly --user-name analyst.name
```

**The details that make this a good answer rather than a generic one:**

**1. The GSI ARN is separate.** A policy granting `dynamodb:Query` on the table ARN alone will fail with `AccessDenied` when querying a **global secondary index**, because a GSI has its own ARN (`table/Orders/index/byStatus`). This catches people out constantly, and mentioning it demonstrates hands-on experience.

**2. Name specific actions, not `dynamodb:*`.** The read/write split is the useful boundary:

| Purpose | Actions |
| --- | --- |
| Read-only | `GetItem`, `BatchGetItem`, `Query`, `Scan`, `DescribeTable` |
| Read-write | the above plus `PutItem`, `UpdateItem`, `DeleteItem`, `BatchWriteItem` |
| Streams consumer | `GetRecords`, `GetShardIterator`, `DescribeStream`, `ListStreams` |
| Admin | `CreateTable`, `DeleteTable`, `UpdateTable` — separate from application access |

Note that `Scan` is worth withholding from application roles where you can, since a full table scan is both slow and expensive.

**3. Fine-grained access down to the item and attribute level**, which is the genuinely advanced part of DynamoDB IAM and worth showing:

```json
{
  "Effect": "Allow",
  "Action": ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem"],
  "Resource": "arn:aws:dynamodb:us-east-1:123456789012:table/Orders",
  "Condition": {
    "ForAllValues:StringEquals": {
      "dynamodb:LeadingKeys": ["${cognito-identity.amazonaws.com:sub}"],
      "dynamodb:Attributes": ["customerId", "orderId", "status", "total"]
    }
  }
}
```

`dynamodb:LeadingKeys` restricts access to items whose **partition key matches the caller's own identity**, so a multi-tenant table can be accessed directly by clients with each user seeing only their own rows — enforced by IAM, not by application code. `dynamodb:Attributes` restricts which attributes can be read or written. This is a genuinely useful pattern for mobile and web clients using Cognito identities.

**4. Read-only for analysts, write for the service.** Separate roles rather than one shared role, so an analyst cannot accidentally modify production data.

**5. Do not forget KMS.** If the table uses a customer-managed KMS key, the role also needs `kms:Decrypt` and `kms:GenerateDataKey` on that key. A role with perfect DynamoDB permissions still fails without it, and the error points at DynamoDB rather than KMS — a confusing failure.

**How I would verify it**, which is a good closing note: the **IAM Policy Simulator** to test a policy before deploying, `--dry-run` where supported, **IAM Access Analyzer** to flag overly permissive policies and to generate a least-privilege policy from observed CloudTrail activity, and CloudTrail itself to confirm what the role is actually doing in practice. Writing a least-privilege policy by guessing is hard; generating one from real usage is reliable.
