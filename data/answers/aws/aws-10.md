If I'm running unit tests against a real database on EC2 or RDS, I hit several concrete problems — and they're exactly why I reach for Testcontainers instead.

The CI runner is outside my VPC, so it can't reach an RDS instance in a private subnet. The test passes on a developer laptop connected to VPN and fails in the pipeline every time. That's the most frustrating kind of flaky test because it looks like an environment problem, not a code problem.

Tests need credentials, which means either hard-coding them in the test harness or building secret injection into CI. Both are bad — hard-coded credentials end up in Git history, and secret injection adds complexity to the pipeline for something that should be simple.

Shared mutable state makes tests order-dependent and flaky. Test A inserts three orders, Test B asserts "there are zero orders," Test C inserts two more — now Test B fails depending on run order. A test asserting "there are 3 orders" breaks the moment someone adds a fourth in a different test class.

Network round trips turn a 50-millisecond test into 500 milliseconds. A suite of 500 tests that should take 25 seconds takes four minutes instead. That kills the feedback loop — developers stop running the full suite locally and push broken code.

My approach separates two kinds of test.

**True unit tests** mock the repository. No database, runs in milliseconds, works everywhere, no network dependency. This is what `@WebMvcTest` and `@MockBean` are for — test the controller and service logic in isolation.

**Integration tests** use Testcontainers, which starts a real database in a throwaway Docker container with a guaranteed clean state:

```java
@Container
static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.0")
        .withDatabaseName("orders_test");

@DynamicPropertySource
static void configure(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", mysql::getJdbcUrl);
    registry.add("spring.datasource.username", mysql::getUsername);
    registry.add("spring.datasource.password", mysql::getPassword);
}
```

Every test class gets a fresh database. Flyway or Liquibase runs the migrations, the test runs, the container is destroyed. No shared state, no cleanup scripts, no ordering dependencies.

I'd prefer Testcontainers over H2 because H2 is a different database engine. MySQL-specific functions, JSON columns, or `ON DUPLICATE KEY UPDATE` may work in H2 and fail in production RDS. Testcontainers gives me the same engine I'm running in prod.

If I genuinely must test against a shared real database — a post-deployment smoke test, for example — I'd keep it completely out of the unit test suite. Run it as a separate pipeline stage after deployment, with its own isolated schema or a dedicated test database that gets truncated before each run.
