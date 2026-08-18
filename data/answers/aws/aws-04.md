I'd scale EC2 through an **Auto Scaling Group** with a scaling policy, an ALB in front, and health checks driving replacement of unhealthy instances. That's the whole pattern — launch template, ASG, policy, load balancer.

The launch template defines what a new instance looks like — AMI, instance type, security groups, IAM instance profile, user data script. The ASG holds min, desired, and max capacity across multiple AZs. If an instance fails its health check, the ASG terminates it and launches a replacement, independently of whether we're scaling up or down.

For the scaling policy, **target tracking** is my default. I give AWS a target like 60% CPU and it adds or removes capacity to hold that target automatically. Step scaling is for aggressive response to large spikes — add four instances when CPU hits 90%. Scheduled scaling handles predictable patterns like scaling up at 8am when the office opens.

The metric matters more than the policy type. CPU is the default but it's often wrong for a Java web service sitting idle between requests. For the web tier I'd use `ALBRequestCountPerTarget` — requests per instance behind the load balancer. For a worker fleet processing SQS messages, queue depth is the right signal. For anything latency-sensitive, p95 response time from the ALB.

Two details that make this answer credible from experience. First, set `EstimatedInstanceWarmup` because Spring Boot takes 30 to 60 seconds to start. Without it, the ASG thinks the new instance is ready immediately and may scale in before it's actually serving traffic. Second, scale in slowly — a longer cooldown on scale-in than scale-out — to avoid thrashing where instances are added and removed every few minutes.

The application must be stateless for horizontal scaling to work. No local session state, no files written to the instance disk. Sessions in Redis or JWT tokens, files in S3, cache in ElastiCache. That's the same requirement whether you're on EC2, ECS, or anywhere else.

```mermaid
flowchart LR
  CW["CloudWatch: CPU > 70%"] --> ASG["Auto Scaling Group"]
  ASG --> Launch["Launch from template"]
  Launch --> TG["Register with ALB target group"]
  TG --> Health["Health check passes → traffic"]
```

Here's what I'd actually put in CloudFormation for target tracking:

```yaml
WebAsg:
  Type: AWS::AutoScaling::AutoScalingGroup
  Properties:
    MinSize: 2
    MaxSize: 12
    DesiredCapacity: 2
    VPCZoneIdentifier:
      - !Ref PrivateSubnetA
      - !Ref PrivateSubnetB
    LaunchTemplate:
      LaunchTemplateId: !Ref WebLaunchTemplate
      Version: !GetAtt WebLaunchTemplate.LatestVersionNumber
    TargetGroupARNs:
      - !Ref WebTargetGroup
    HealthCheckType: ELB
    HealthCheckGracePeriod: 120

CpuTracking:
  Type: AWS::AutoScaling::ScalingPolicy
  Properties:
    AutoScalingGroupName: !Ref WebAsg
    PolicyType: TargetTrackingScaling
    TargetTrackingConfiguration:
      PredefinedMetricSpecification:
        PredefinedMetricType: ASGAverageCPUUtilization
      TargetValue: 60
      EstimatedInstanceWarmup: 90
```

`HealthCheckType: ELB` is the important line. The ASG then uses the ALB health check, not just "is the instance reachable by ping." An instance that boots but can't reach RDS gets replaced, not left in the group serving 500s.

The ALB health check is what actually gates traffic. The ASG health check determines whether to replace the instance. In practice I'd align them — both checking `/actuator/health` — so an instance that can't serve traffic gets replaced, not just one where the OS is unresponsive.

A couple of CLI commands I use when scaling looks wrong:

```bash
aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names order-web-asg
aws autoscaling describe-scaling-activities --auto-scaling-group-name order-web-asg --max-items 10
```

Scaling activities tell you *why* it added or removed instances. If you see it oscillating, cooldown or warmup is almost always the cause.

On ECS the equivalent is service autoscaling on the same CloudWatch metrics — CPU, ALB request count, or a custom metric like queue depth. Same idea, different resource. On our order platform the web tier scaled on request count per target, and the worker tier scaled on SQS `ApproximateNumberOfMessagesVisible`.
