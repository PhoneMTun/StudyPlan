**Intrinsic functions** are built-in CloudFormation functions that let a template compute values at **stack creation or update time**, rather than requiring everything to be hard-coded. They are what make a template reusable across environments — the difference between a template and a script.

They can be written in full form (`Fn::Ref`) or, in YAML, short form (`!Ref`).

**The ones you use constantly:**

| Function | Purpose |
| --- | --- |
| **`!Ref`** | Reference a parameter's value, or a resource's default identifier (its physical ID) |
| **`!GetAtt`** | Get a specific **attribute** of a resource — an ARN, a DNS name, an endpoint address |
| **`!Sub`** | String substitution with variables — the cleanest way to build strings |
| **`!Join`** | Concatenate a list with a delimiter |
| **`!ImportValue`** | Import a value **exported by another stack** — how you share a VPC id or subnet across stacks |
| **`!FindInMap`** | Look up a value in the `Mappings` section, typically per-environment or per-region settings |
| **`!If`, `!Equals`, `!Not`, `!And`, `!Or`** | Conditional logic, used with the `Conditions` section |
| **`!Select`, `!Split`** | Pick an element from a list; split a string into one |
| **`!GetAZs`** | Return the availability zones for a region |
| **`!Base64`** | Base64-encode a value, required for EC2 `UserData` |
| **`!Cidr`** | Generate CIDR blocks for subnets |

**A template showing them working together:**

```yaml
Parameters:
  Environment:
    Type: String
    AllowedValues: [dev, uat, prod]

Mappings:
  EnvConfig:
    dev:  { InstanceType: t3.small,  MinSize: 1, MultiAZ: false }
    prod: { InstanceType: m5.large,  MinSize: 3, MultiAZ: true }

Conditions:
  IsProd: !Equals [!Ref Environment, prod]

Resources:
  OrderTable:
    Type: AWS::DynamoDB::Table
    Properties:
      # !Sub builds a name from a parameter and a pseudo parameter
      TableName: !Sub "${Environment}-orders-${AWS::Region}"
      BillingMode: !If [IsProd, PAY_PER_REQUEST, PROVISIONED]

  OrderService:
    Type: AWS::ECS::Service
    Properties:
      Cluster: !ImportValue                      # from the shared networking stack
        Fn::Sub: "${Environment}-cluster-name"
      TaskDefinition: !Ref OrderTaskDefinition   # !Ref on a resource gives its ARN here
      DesiredCount: !FindInMap [EnvConfig, !Ref Environment, MinSize]

  OrderTaskRole:
    Type: AWS::IAM::Role
    Properties:
      Policies:
        - PolicyName: dynamo-access
          PolicyDocument:
            Statement:
              - Effect: Allow
                Action: [dynamodb:GetItem, dynamodb:PutItem]
                # !GetAtt reaches into a resource for a specific attribute
                Resource: !GetAtt OrderTable.Arn

Outputs:
  TableName:
    Value: !Ref OrderTable
    Export:
      Name: !Sub "${Environment}-order-table"    # exported for !ImportValue elsewhere
```

**The distinctions interviewers probe:**

**`!Ref` versus `!GetAtt`.** `!Ref` returns the resource's *default* identifier, and what that is depends on the resource type — for an S3 bucket it is the bucket name, for an EC2 instance the instance id, for a parameter its value. `!GetAtt` returns a **named attribute**, so `!GetAtt OrderTable.Arn` gets the ARN and `!GetAtt Database.Endpoint.Address` gets the hostname. When you need something specific, you need `!GetAtt`.

**`!Sub` versus `!Join`.** Both build strings, but `!Sub` is far more readable:

```yaml
# !Join — nested and hard to read
!Join ["", ["arn:aws:s3:::", !Ref Bucket, "/*"]]
# !Sub — the same thing
!Sub "arn:aws:s3:::${Bucket}/*"
```

I would use `!Sub` almost always.

**Pseudo parameters** are worth naming alongside these, because they pair with `!Sub` constantly: `AWS::Region`, `AWS::AccountId`, `AWS::StackName`, `AWS::Partition` and `AWS::NoValue`. They make a template portable across accounts and regions without parameterising everything. `AWS::NoValue` with `!If` is the idiom for *omitting* a property conditionally, which is not otherwise expressible.

**The implicit dependency point**, which shows real understanding: using `!Ref` or `!GetAtt` on another resource creates an **implicit dependency**, so CloudFormation orders creation correctly without you writing `DependsOn`. You only need `DependsOn` for dependencies CloudFormation cannot infer — which is rarer than people think, and over-using it slows stack creation by serialising things that could run in parallel.
