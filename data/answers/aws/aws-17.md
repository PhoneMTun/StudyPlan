If I need complex inner joins in AWS, I'm reaching for a **relational database** — specifically RDS with PostgreSQL or MySQL, not DynamoDB. Complex inner joins are exactly what a relational database is built for. DynamoDB has no join operation at all — if I need to combine data from two tables, I either denormalise at write time or run two queries and join in application code.

**PostgreSQL** would be my default for complex querying. Best support for window functions, CTEs, lateral joins, and JSONB for semi-structured data within a relational model. If the team already runs MySQL, that's fine too — both handle complex joins well with proper indexing.

**Aurora** is worth mentioning when the workload warrants it. MySQL and PostgreSQL compatible, so no code change, but with up to 5x throughput, up to 15 read replicas sharing the same storage layer with typically under 100ms lag, and failover in under 30 seconds. For a read-heavy application where I'm joining across tables on every request, spreading reads across replicas is the biggest practical win.

The distinction I'd draw in the interview: if the joins are part of the transactional application — fetching an order with its line items and payment status — that's RDS or Aurora. If they're analytical — aggregating across millions of rows for a quarterly report — RDS is the wrong tool and the answer is **Redshift** for a data warehouse or **Athena** for ad-hoc SQL queries over files in S3.

```sql
-- Athena over S3, not RDS — that's the reporting path
SELECT region, product_category, COUNT(*) AS orders
FROM s3_order_export
WHERE year = 2026
GROUP BY region, product_category;
```

Athena is SQL over objects. We exported order events to S3 and let the reporting team query them without touching the transactional database. That's how you keep complex analytics off the primary.

**Aurora Serverless v2** fits when the load is genuinely variable — dev databases that sit idle overnight, or workloads with spiky traffic where a provisioned instance would be wrong-sized most of the time.

Even with a relational database, complex joins need care in production. I'd check query plans with `EXPLAIN ANALYZE` — a join without an index on the join column becomes a nested loop scan that gets slower as the table grows. Index the columns you're joining on. And beyond a certain complexity, a materialised view that pre-computes the join and refreshes periodically performs far better than joining five tables on every API request.

On our platform, orders with line items and customer details were fetched with joins in the Order Service against RDS MySQL. The reporting dashboard that aggregated order counts by region and product category ran against a read replica so it didn't compete with transactional queries. We never tried to do joins in DynamoDB — that table was keyed by order ID for point lookups only.

```java
@Query("""
    SELECT o FROM Order o
    JOIN FETCH o.lineItems
    JOIN FETCH o.customer
    WHERE o.id = :id
    """)
Optional<Order> findWithLinesAndCustomer(@Param("id") Long id);
```

That's a single round trip with `JOIN FETCH` so Hibernate doesn't N+1. The SQL is doing the join. That's the whole point of picking RDS.

If someone pushed "what about doing the join in application code with two DynamoDB queries?" — it works for simple cases, but you lose atomicity, you pay for two reads instead of one, and the application code gets complex fast. Use the right database for the access pattern.

Connection-wise, the ECS task never sat on the public internet to RDS. Private subnet, security group allowing 3306 only from the task security group, credentials from Secrets Manager. The task role didn't need DynamoDB-style IAM for RDS — RDS uses username/password (or IAM database auth if you turn that on). Different permission model, same principle: least privilege, nothing in Git.
