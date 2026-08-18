**Route 53** is AWS's managed **DNS** service. The name comes from port 53, the DNS port. It does three things: domain registration, DNS routing (translating a name like `api.example.com` into an IP address or an AWS resource), and health checking.

Three features make it more than a plain DNS server:

**1. Alias records.** An AWS-specific extension to DNS that points a record directly at an AWS resource — an ALB, CloudFront distribution, S3 website or API Gateway. Unlike a CNAME, an alias record works at the **zone apex** (`example.com` with no subdomain), which plain DNS forbids, and AWS does not charge for alias queries.

**2. Health checks with DNS failover.** Route 53 can poll an endpoint and stop returning its IP if it becomes unhealthy, which gives you cross-region failover at the DNS layer.

**3. Routing policies** — this is the part interviewers ask about:

| Policy | Behaviour |
| --- | --- |
| **Simple** | One record, one or more IPs returned at random |
| **Weighted** | Split traffic by percentage — how you do canary or blue-green at the DNS level |
| **Latency-based** | Route each user to the region with the lowest latency for them |
| **Failover** | Primary/secondary; switches to secondary when the primary health check fails |
| **Geolocation** | Route by the user's country or continent, for compliance or localisation |
| **Geoproximity** | Route by geographic distance, with a bias you can adjust |
| **Multivalue answer** | Return several healthy IPs; a simple client-side load balancing option |

**How we used it:** `api.example.com` as an alias record pointing at the ALB, `www.example.com` as an alias to the CloudFront distribution in front of the S3-hosted SPA, weighted records when we needed a DNS-level traffic split, and health checks with a failover policy for the disaster-recovery region.

**The caveat worth mentioning:** DNS-based failover is limited by **TTL and client caching**. Even with a 60-second TTL, some resolvers and JVMs cache longer, so failover is measured in minutes rather than seconds. For fast failover within a region you want an ALB across availability zones, not DNS. Route 53 failover is the right tool for *cross-region* disaster recovery, not for handling a single unhealthy instance.

Route 53 is also a **global** service, not regional, which matters when the interviewer asks which AWS services are global.
