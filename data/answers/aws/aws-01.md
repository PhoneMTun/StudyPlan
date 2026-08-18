So Route 53 is AWS's managed DNS service — the name comes from port 53, which is the DNS port. The way I think about it is that it translates human-readable names like `api.example.com` into IP addresses or AWS resources, and it also handles health checks and domain registration.

What makes it more than plain DNS is **alias records**. With a normal CNAME you can't point a zone apex like `example.com` at a load balancer — CNAMEs aren't allowed at the apex. Alias records solve that. I can point directly at an ALB, CloudFront distribution, S3 website endpoint, or API Gateway, and AWS doesn't charge for alias queries the way it would for a regular DNS lookup. That's the feature I reach for most often in practice.

Routing policies are where Route 53 gets interesting in interviews. **Simple routing** is the default — one record, one target. **Weighted routing** lets me split traffic between targets, which is how we'd do a canary deployment at the DNS level — 90% to the old ALB, 10% to the new one. **Latency-based routing** sends users to the region with the lowest latency from their location. **Failover** pairs a primary and secondary record with a health check — if primary fails, traffic goes to secondary. **Geolocation** routes based on the user's country or continent, which comes up for compliance when data has to stay in a region. **Multivalue answer** returns multiple healthy records and Route 53 picks one at random — simpler than weighted when you just want basic load spreading.

On our ECS platform, `api.example.com` was an alias record pointing at the ALB in front of our services. `www.example.com` pointed at CloudFront, which served the Angular SPA from S3. Health checks on the ALB target groups fed into Route 53 failover for our DR setup in a second region.

Health checks themselves are worth mentioning — Route 53 can probe an endpoint on HTTP, HTTPS, or TCP and mark it unhealthy if it fails. That health status drives failover routing. But I'd always caveat this: DNS failover is limited by TTL and client-side caching. Even with a 60-second TTL, some clients cache longer, so failover is measured in minutes, not seconds. For fast failover within a region, an ALB across multiple AZs is the right tool. Route 53 is what I'd use for cross-region disaster recovery.

Here's what I'd actually configure for a failover record in CloudFormation:

```yaml
PrimaryRecord:
  Type: AWS::Route53::RecordSet
  Properties:
    HostedZoneId: !Ref HostedZone
    Name: api.example.com
    Type: A
    AliasTarget:
      DNSName: !GetAtt PrimaryALB.DNSName
      HostedZoneId: !GetAtt PrimaryALB.CanonicalHostedZoneID
    SetIdentifier: primary
    Failover: PRIMARY
    HealthCheckId: !Ref PrimaryHealthCheck
```

And it's a global service, not regional — there's no region selector when you create a hosted zone. That distinction comes up constantly in interviews because most AWS services are regional. Route 53 health checks do run from specific AWS regions though, so I'd pick a region close to the endpoint being checked.

Private hosted zones are another piece — I can create a Route 53 zone associated with my VPC so internal services resolve each other by name like `order-service.internal` without hard-coding IPs. We used that for service-to-service calls that didn't go through the ALB.
