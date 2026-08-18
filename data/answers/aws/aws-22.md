S3 Replication automatically and asynchronously copies objects from a source bucket to one or more destination buckets. **Cross-Region Replication (CRR)** goes to a different region. **Same-Region Replication (SRR)** goes to a different bucket in the same region. Both require versioning enabled on source and destination — that's the first thing I check when replication isn't working.

I'd use CRR for disaster recovery. If us-east-1 goes down, data is already in us-west-2. The objects appear at the destination in seconds to minutes, not instantly — replication is asynchronous. For DR I'd also need the application infrastructure in the second region, not just the data. CRR handles the data piece; Route 53 failover or a manual DNS change handles routing traffic.

I'd use SRR for log aggregation — CloudTrail logs, ALB access logs, application logs exported from CloudWatch — into a central bucket in the same region. Or for copying production data to a test environment bucket with a lifecycle policy that expires copies after 30 days.

Our compliance requirement was a seven-year audit trail that couldn't be deleted, even by an administrator. We used SRR into a separate AWS account whose bucket had Object Lock in compliance mode and a Deep Archive lifecycle policy. Immutable copy, different account so a compromised production account couldn't reach it, at Deep Archive pricing for long-term storage.

Here's the replication configuration I'd actually ship:

```yaml
ReplicationConfiguration:
  Role: !GetAtt ReplicationRole.Arn
  Rules:
    - Status: Enabled
      Filter:
        Prefix: audit/
      Destination:
        Bucket: !Sub arn:aws:s3:::${DestinationBucket}
        Account: "210987654321"
        StorageClass: DEEP_ARCHIVE
      DeleteMarkerReplication:
        Status: Disabled
```

The IAM role that does the copying needs a specific set of actions. Missing any one of them looks like "replication just isn't happening" with no loud error on the source bucket:

```json
{
  "Effect": "Allow",
  "Action": [
    "s3:GetReplicationConfiguration",
    "s3:ListBucket",
    "s3:GetObjectVersionForReplication",
    "s3:GetObjectVersionAcl",
    "s3:GetObjectVersionTagging",
    "s3:ReplicateObject",
    "s3:ReplicateDelete",
    "s3:ReplicateTags"
  ],
  "Resource": [
    "arn:aws:s3:::source-bucket",
    "arn:aws:s3:::source-bucket/*",
    "arn:aws:s3:::dest-bucket",
    "arn:aws:s3:::dest-bucket/*"
  ]
}
```

The trust policy on that role allows `s3.amazonaws.com` to assume it. And if objects are KMS-encrypted, the role also needs `kms:Decrypt` on the source key and `kms:Encrypt` on the destination key. Missing KMS permissions cause silent replication failure — objects just don't appear at the destination.

Constraints worth mentioning from hands-on experience. Replication is asynchronous — don't design a system that reads from the destination immediately after writing to the source. Only new objects replicate by default after you enable it. Existing objects need **S3 Batch Replication** to backfill, and that costs per object. CRR costs cross-region data transfer, which is the significant charge — roughly $0.02 per GB between US regions.

Replication Time Control is an optional SLO — AWS guarantees 99.9% of objects replicated within 15 minutes for an additional charge. For most use cases the default latency is fine, but for DR where minutes matter, it's worth knowing the option exists.

```bash
aws s3api get-bucket-replication --bucket mycompany-order-uploads-prod
aws cloudwatch get-metric-statistics --namespace AWS/S3 \
  --metric-name ReplicationLatency \
  --dimensions Name=SourceBucket,Value=mycompany-order-uploads-prod \
  --start-time 2026-08-18T00:00:00Z --end-time 2026-08-18T12:00:00Z \
  --period 300 --statistics Average
```

I'd alarm on `ReplicationLatency` exceeding a threshold so I know about replication problems before I need the data in the DR region.

If someone asks "why not just use cross-region snapshots for RDS instead?" — that's a different mechanism for databases. S3 replication is for objects. RDS has its own cross-region read replica and snapshot copy. They solve different problems and often you'd use both in a comprehensive DR strategy.
