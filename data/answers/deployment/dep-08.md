Five strategies, and the answer should cover what each does, its trade-offs, and which one you actually used.

```mermaid
flowchart TD
  subgraph bb ["1 Big Bang"]
    B1["v1 all instances"] --> B2["STOP · downtime"] --> B3["v2 all instances"]
  end
  subgraph bg ["2 Blue-Green"]
    LB1["Load Balancer"] --> Blue["BLUE · v1 · live"]
    LB1 -.->|"switch all at once"| Green["GREEN · v2 · idle then live"]
  end
  subgraph can ["3 Canary"]
    LB2["Load Balancer"] -->|"95%"| C1["v1"]
    LB2 -->|"5% then 25% then 100%"| C2["v2"]
  end
  subgraph roll ["4 Rolling"]
    R1["v2"] --- R2["v2"] --- R3["v1 replacing"] --- R4["v1"]
  end
  subgraph ab ["5 A/B Testing"]
    LB3["Router by user attribute"] --> A1["Variant A"]
    LB3 --> A2["Variant B"]
  end
```

**1. Big Bang (recreate).** Stop the old version everywhere, deploy the new version everywhere.

- **Pros:** simplest possible; no version coexistence, so no backward-compatibility constraints; cheapest in infrastructure.
- **Cons:** **downtime**, and rollback means another full deployment. All the risk lands at once.
- **Use for:** internal tools, batch systems, breaking database migrations, or anything with an agreed maintenance window.

**2. Blue-Green.** Two identical production environments. Blue serves live traffic; you deploy to green, test it fully, then switch all traffic at once by repointing the load balancer or DNS.

- **Pros:** **zero downtime**, and **instant rollback** — switch back to blue, which is still running and warm. You can test the new version in a real production environment before any user reaches it.
- **Cons:** **double the infrastructure cost** during the deployment; database schema changes are the hard part, because both versions may need to work against one database; long-lived connections and in-flight sessions need draining.
- **Use for:** critical systems where instant rollback is worth the cost.

**3. Canary.** Route a small percentage of traffic to the new version, watch the metrics, then increase gradually — 5%, 25%, 50%, 100% — rolling back if error rates or latency degrade.

- **Pros:** **the lowest-risk strategy**, because problems are found with 5% of users affected rather than 100%. Real production traffic and real data validate the release. Automated analysis of error rate and latency can gate each step.
- **Cons:** slowest to complete; requires traffic-splitting infrastructure (ALB weighted target groups, a service mesh, or a feature-flag platform); both versions must coexist, so the API and schema must be **backward compatible**; needs good metrics to make the go/no-go decision meaningful.
- **Use for:** high-traffic user-facing services where a bad release is expensive.

**4. Rolling (ramped).** Replace instances a few at a time. Take some out of the load balancer, deploy the new version, wait for health checks, put them back, repeat.

- **Pros:** **zero downtime** with **no extra infrastructure** — the reason it is the default in Kubernetes and ECS. Simple and well supported.
- **Cons:** rollback is slow, because it is another rolling deployment; both versions serve traffic during the roll, so backward compatibility is required; reduced capacity while instances are cycling unless you over-provision.
- **Use for:** the everyday default. This is what most teams do most of the time.

**5. A/B testing.** Two versions run simultaneously, with users routed by attribute — geography, account type, a cohort hash — and the comparison is of **business metrics**, not error rates.

- **Pros:** measures real user behaviour; supports data-driven product decisions.
- **Cons:** it is **not really a deployment strategy** — it is a product experimentation technique that happens to use the same traffic-splitting machinery. It needs analytics, statistical significance and a large enough user base.
- **Use for:** deciding whether a new checkout flow converts better, not for de-risking a release.

**The comparison table:**

| Strategy | Downtime | Rollback speed | Extra cost | Risk | Version coexistence |
| --- | --- | --- | --- | --- | --- |
| Big Bang | **Yes** | Slow | None | High | No |
| Blue-Green | No | **Instant** | **2x** | Low | Briefly |
| Canary | No | Fast | Small | **Lowest** | Yes, extended |
| Rolling | No | Slow | None | Medium | Yes |
| A/B | No | Fast | Small | Low | Yes, by design |

**What I would say we used:**

> "**Rolling deployments** for most services, because that is the ECS and Kubernetes default and it gives zero downtime with no extra infrastructure. **Blue-green** for the two most critical services, because instant rollback was worth the doubled cost during a deployment. We used **canary** for one high-traffic service via weighted ALB target groups. And **feature flags** underneath all of it — which in practice was the most useful tool of the lot, because it decouples deploying code from releasing a feature. You can deploy at any time with the flag off, enable it for internal users, then a percentage, and turn it off instantly without a deployment if something is wrong."

**The constraint that ties all of it together**, and the point worth ending on: every zero-downtime strategy requires the new and old versions to coexist, which means **backward-compatible changes**. Practically: add columns, never rename or drop them in the same release; make new columns nullable or defaulted; deploy the schema change before the code that uses it; and remove old fields only in a later release once nothing reads them. This is the **expand-contract** pattern, and it is the piece candidates most often miss — the deployment strategy is the easy part, and database compatibility is what actually makes zero downtime possible.
