The trouble is that **a "unit test" that connects to a real database is not a unit test** — it is an integration test, and treating it as one causes a specific set of problems.

**The problems, concretely:**

**1. It will not run in CI.** The Jenkins agent or GitHub Actions runner is outside your VPC, so it cannot reach an RDS instance in a private subnet. The test passes on a developer's laptop connected to the VPN and fails in the pipeline — the worst possible failure mode, because it erodes trust in the build.

**2. Credentials.** The test needs database credentials, which means either hard-coding them (a security incident waiting to happen), or committing them to the repository, or building secret injection into the test harness. On EC2 you would use an instance profile, but a CI runner has no such identity.

**3. Shared mutable state, so tests are not isolated.** If two developers or two parallel CI jobs run against the same database, they interfere: one test's inserted row breaks another's count assertion. Tests become order-dependent and **flaky** — passing and failing without code changes — which is corrosive, because people start re-running builds instead of investigating failures.

**4. Slowness.** Network round trips to RDS turn a 50-millisecond unit test into a 500-millisecond one. A suite of 500 such tests takes minutes instead of seconds, and slow tests stop being run locally, which defeats their purpose.

**5. No clean starting state.** Assertions depend on existing data. A test asserting "there are 3 orders" breaks the moment someone adds a fourth. You end up writing brittle tests or complex cleanup logic.

**6. Security group and networking friction.** The EC2 instance's security group must allow the database, the database's must allow the source, and the test environment must be in the right subnet. That is infrastructure coupling inside your test suite.

**7. Cost and blast radius.** A shared test database is another running instance to pay for, and a test with a bug can truncate a table other people depend on — or, catastrophically, be pointed at the wrong environment.

**8. Connection exhaustion.** Parallel test execution can open more connections than the database allows, causing failures that look like application bugs.

**The correct approach — separate the two kinds of test:**

**True unit tests: mock the data layer.** No database at all, milliseconds to run, works everywhere.

```java
@ExtendWith(MockitoExtension.class)
class OrderServiceTest {

    @Mock  OrderRepository repository;
    @InjectMocks OrderServiceImpl service;

    @Test
    void cancellingAShippedOrderIsRejected() {
        when(repository.findById(1L))
                .thenReturn(Optional.of(Order.builder().id(1L).status(SHIPPED).build()));

        assertThatThrownBy(() -> service.cancel(1L))
                .isInstanceOf(IllegalOrderStateException.class);

        verify(repository, never()).save(any());
    }
}
```

**Integration tests: use Testcontainers.** This is the answer that solves every problem above. Testcontainers starts a **real database in a throwaway Docker container** for the test run, so you test against the actual engine — real SQL dialect, real constraints, real transaction behaviour — with a guaranteed clean state and no shared infrastructure.

```java
@SpringBootTest
@Testcontainers
class OrderRepositoryIT {

    @Container
    static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.0");

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", mysql::getJdbcUrl);
        registry.add("spring.datasource.username", mysql::getUsername);
        registry.add("spring.datasource.password", mysql::getPassword);
    }

    @Test
    @Transactional      // rolled back after the test, so state stays clean
    void findsOrdersByStatus() { }
}
```

**Why Testcontainers beats the older H2 approach**, which is worth stating because H2 is the common suggestion: H2 is a *different database*. Its SQL dialect differs from MySQL and PostgreSQL, so a query using a MySQL-specific function, a `JSON` column, or window function syntax may work in H2 and fail in production — or the reverse. H2 is acceptable for fast repository smoke tests, but it gives false confidence about anything dialect-specific. Testcontainers runs the same engine and version as production.

**The test pyramid I would describe:**

| Layer | Data | Speed | Count |
| --- | --- | --- | --- |
| **Unit** | Mocked repositories | Milliseconds | Hundreds — the bulk of the suite |
| **Integration (`@DataJpaTest`, repository)** | Testcontainers | Seconds | Dozens |
| **Integration (API, `@SpringBootTest`)** | Testcontainers + WireMock for external HTTP | Seconds | Dozens |
| **End-to-end** | A real deployed environment | Minutes | A handful of critical paths |

**And the release valve to mention:** `@Transactional` on integration tests so each rolls back, `@Sql` scripts or Flyway migrations for deterministic seed data, and `@ActiveProfiles("test")` so the test configuration is explicit. If you genuinely must test against a shared real database — for example verifying a production-specific configuration — keep it out of the unit test suite entirely, run it as a separate post-deployment smoke test stage in the pipeline, and give it its own isolated schema.
