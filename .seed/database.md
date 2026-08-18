@@@ db-01 @@@

SQL injection is when user input is concatenated into a SQL string, so an attacker can inject SQL syntax and change the meaning of the query.

```java
// Vulnerable
String sql = "SELECT * FROM users WHERE username = '" + username + "' AND password = '" + password + "'";
```

If the attacker types `' OR '1'='1' --` as the username, the query becomes:

```sql
SELECT * FROM users WHERE username = '' OR '1'='1' --' AND password = ''
```

`'1'='1'` is always true and `--` comments out the password check, so it returns every user and logs them in as the first one. A worse payload, `'; DROP TABLE users; --`, destroys data.

**The primary fix is parameterised queries.** With a `PreparedStatement` the SQL structure is sent to the database and compiled *before* the values are supplied, so a value can never be parsed as SQL syntax.

```java
String sql = "SELECT * FROM users WHERE username = ? AND password = ?";
try (PreparedStatement statement = connection.prepareStatement(sql)) {
    statement.setString(1, username);        // treated strictly as data
    statement.setString(2, hashedPassword);
    ResultSet rs = statement.executeQuery();
}
```

Now `' OR '1'='1' --` is looked up literally as a username, finds nothing, and fails.

With JPA and Hibernate, use named parameters — and note that Spring Data's derived query methods and `@Query` with parameters are parameterised for you:

```java
// Safe
@Query("SELECT u FROM User u WHERE u.username = :username")
Optional<User> findByUsername(@Param("username") String username);

// Unsafe even in JPA — string concatenation is still string concatenation
entityManager.createQuery("SELECT u FROM User u WHERE u.username = '" + username + "'");
```

**Defence in depth**, which is what separates a good answer from a complete one:

1. **Parameterised queries or an ORM** — the real fix.
2. **Input validation and allow-lists** — especially for things that cannot be parameterised, like a dynamic `ORDER BY` column. Validate it against a fixed set of permitted column names rather than interpolating it.
3. **Least privilege** — the application's database user should not own the schema or have `DROP` rights.
4. **Stored procedures**, provided they do not themselves build dynamic SQL internally.
5. **Never expose raw database errors** to the client; a stack trace with the SQL statement helps the attacker map your schema.
6. **A WAF** such as AWS WAF as an outer layer, and static analysis in CI to catch concatenation.

@@@ db-02 @@@

| | Statement | PreparedStatement |
| --- | --- | --- |
| SQL | Built as a complete string each time | Precompiled with `?` placeholders |
| SQL injection | **Vulnerable** | **Safe** — parameters are always data |
| Performance on repeat | Parsed and planned every execution | Parsed once, plan reused |
| Batch support | Awkward | `addBatch()` / `executeBatch()` |
| Binary and dates | Manual string formatting | Typed setters: `setDate`, `setBytes`, `setBigDecimal` |
| Use for | Static DDL with no user input | Everything else |

```java
// Statement: recompiled every call, and vulnerable if any part comes from a user
try (Statement statement = connection.createStatement()) {
    ResultSet rs = statement.executeQuery("SELECT * FROM employee WHERE id = " + id);
}

// PreparedStatement: compiled once, parameters bound safely
String sql = "SELECT * FROM employee WHERE department = ? AND salary > ?";
try (PreparedStatement statement = connection.prepareStatement(sql)) {
    statement.setString(1, department);
    statement.setBigDecimal(2, minimumSalary);
    ResultSet rs = statement.executeQuery();
}
```

The performance benefit is real for repeated execution. The database parses the SQL, builds an execution plan, and caches it against the statement text. Because a `PreparedStatement` has the same text every time (only the bound values change), the plan is reused. With `Statement`, every distinct string is a cache miss.

Batching is the other big win:

```java
try (PreparedStatement statement = connection.prepareStatement("INSERT INTO employee (name, salary) VALUES (?, ?)")) {
    for (Employee employee : employees) {
        statement.setString(1, employee.getName());
        statement.setBigDecimal(2, employee.getSalary());
        statement.addBatch();
    }
    int[] results = statement.executeBatch();     // one round trip instead of N
}
```

My rule: always `PreparedStatement`, even when there is no user input, because the habit removes a whole class of vulnerability.

@@@ db-03 @@@

A JDBC statement is the object that carries SQL to the database and returns results. There are three types, forming an inheritance chain: `Statement` → `PreparedStatement` → `CallableStatement`.

**1. `Statement`** — for static SQL with no parameters. Created with `connection.createStatement()`. Appropriate for one-off DDL.

```java
try (Statement statement = connection.createStatement()) {
    statement.executeUpdate("CREATE TABLE audit (id INT PRIMARY KEY, note VARCHAR(255))");
}
```

**2. `PreparedStatement`** — for parameterised SQL, precompiled. This is what you use for essentially all application queries, because it is injection-safe and reuses the execution plan.

```java
try (PreparedStatement statement =
             connection.prepareStatement("UPDATE employee SET salary = ? WHERE id = ?")) {
    statement.setBigDecimal(1, newSalary);
    statement.setLong(2, id);
    int rowsAffected = statement.executeUpdate();
}
```

**3. `CallableStatement`** — for calling stored procedures and functions, including `OUT` parameters.

```java
try (CallableStatement statement = connection.prepareCall("{call give_raise(?, ?, ?)}")) {
    statement.setLong(1, employeeId);
    statement.setBigDecimal(2, percentage);
    statement.registerOutParameter(3, Types.DECIMAL);   // OUT parameter
    statement.execute();
    BigDecimal newSalary = statement.getBigDecimal(3);
}
```

The three execution methods, which are a common follow-up:

| Method | Returns | Use for |
| --- | --- | --- |
| `executeQuery()` | `ResultSet` | `SELECT` |
| `executeUpdate()` | `int` row count | `INSERT`, `UPDATE`, `DELETE`, DDL |
| `execute()` | `boolean` (true if a `ResultSet` follows) | Unknown or multiple result types, stored procedures |

The full JDBC flow, for completeness: load the driver (automatic since JDBC 4 via the service loader), get a `Connection`, create a statement, execute, iterate the `ResultSet`, then close everything — which try-with-resources does for you in reverse order.

@@@ db-04 @@@

`JdbcTemplate` is Spring's central class for JDBC access. It is an implementation of the Template Method pattern: it runs the fixed, error-prone parts of the JDBC workflow and calls back into your code for the part that varies.

The contrast makes the case:

```java
// Plain JDBC: about 20 lines, most of it ceremony
public Employee findById(Long id) {
    Connection connection = null;
    PreparedStatement statement = null;
    ResultSet rs = null;
    try {
        connection = dataSource.getConnection();
        statement = connection.prepareStatement("SELECT * FROM employee WHERE id = ?");
        statement.setLong(1, id);
        rs = statement.executeQuery();
        if (rs.next()) {
            Employee employee = new Employee();
            employee.setId(rs.getLong("id"));
            employee.setName(rs.getString("name"));
            return employee;
        }
        return null;
    } catch (SQLException e) {
        throw new RuntimeException(e);
    } finally {
        // close rs, statement, connection — each in its own try/catch
    }
}

// JdbcTemplate: one line
public Employee findById(Long id) {
    return jdbcTemplate.queryForObject(
            "SELECT * FROM employee WHERE id = ?",
            new BeanPropertyRowMapper<>(Employee.class),
            id);
}
```

**Advantages over plain JDBC:**

1. **No boilerplate** — it opens and closes the connection, statement and result set for you, correctly, every time. Connection leaks simply cannot happen.
2. **Unchecked, translated exceptions** — `SQLException` (checked, and vendor-specific error codes) becomes Spring's `DataAccessException` hierarchy. So `DuplicateKeyException` and `DataIntegrityViolationException` mean the same thing whether you are on MySQL or Oracle, and you are not forced to catch them.
3. **Row mapping** — `RowMapper` and `BeanPropertyRowMapper` turn rows into objects declaratively.
4. **Transaction integration** — it participates in Spring's `@Transactional` automatically, using the connection bound to the current transaction.
5. **Named parameters** via `NamedParameterJdbcTemplate`, which is far more readable than positional `?` for a query with eight parameters.
6. **Batch support** with `batchUpdate`.

The API I use most:

```java
// Single object
Employee employee = jdbcTemplate.queryForObject(sql, rowMapper, id);

// List
List<Employee> employees = jdbcTemplate.query("SELECT * FROM employee", rowMapper);

// Scalar
int count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM employee", Integer.class);

// Insert, update, delete
int rows = jdbcTemplate.update("UPDATE employee SET salary = ? WHERE id = ?", salary, id);

// Named parameters
namedJdbcTemplate.query("SELECT * FROM employee WHERE dept = :dept AND salary > :min",
        Map.of("dept", "Engineering", "min", 50_000), rowMapper);

// Batch
jdbcTemplate.batchUpdate("INSERT INTO employee (name, salary) VALUES (?, ?)",
        employees.stream().map(e -> new Object[]{ e.getName(), e.getSalary() }).toList());
```

When I choose it over JPA: complex reporting queries, bulk operations, and anywhere I want exact control over the SQL. JPA for standard entity CRUD.

@@@ db-05 @@@

By default a JDBC connection is in **auto-commit** mode, so every statement commits immediately. To control a transaction manually you turn that off, run your statements, then commit or roll back.

```java
Connection connection = null;
try {
    connection = dataSource.getConnection();
    connection.setAutoCommit(false);          // 1. begin the transaction

    try (PreparedStatement debit = connection.prepareStatement(
            "UPDATE account SET balance = balance - ? WHERE id = ?")) {
        debit.setBigDecimal(1, amount);
        debit.setLong(2, fromId);
        debit.executeUpdate();
    }

    try (PreparedStatement credit = connection.prepareStatement(
            "UPDATE account SET balance = balance + ? WHERE id = ?")) {
        credit.setBigDecimal(1, amount);
        credit.setLong(2, toId);
        credit.executeUpdate();
    }

    connection.commit();                      // 2. both succeeded: make it permanent

} catch (SQLException e) {
    if (connection != null) {
        try {
            connection.rollback();            // 3. anything failed: undo everything
        } catch (SQLException rollbackFailure) {
            e.addSuppressed(rollbackFailure);
        }
    }
    throw new DataAccessException("transfer failed", e);
} finally {
    if (connection != null) {
        try {
            connection.setAutoCommit(true);   // 4. restore before returning to the pool
            connection.close();
        } catch (SQLException ignored) { }
    }
}
```

The `finally` block matters more than it looks: connections come from a pool, so leaving `autoCommit` false would poison the next user of that connection.

**Savepoints** give partial rollback within a transaction:

```java
Savepoint afterDebit = connection.setSavepoint("afterDebit");
try {
    applyFee(connection);
} catch (SQLException e) {
    connection.rollback(afterDebit);   // undo only the fee, keep the debit
}
connection.commit();
```

**Isolation level** can be set per transaction:

```java
connection.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
```

In a Spring application I would not write any of this. `@Transactional` does exactly the same thing declaratively, and correctly:

```java
@Transactional
public void transfer(Long fromId, Long toId, BigDecimal amount) {
    accountRepository.debit(fromId, amount);
    accountRepository.credit(toId, amount);      // any RuntimeException rolls both back
}
```

@@@ db-06 @@@

ORM stands for Object-Relational Mapping. It maps Java classes to database tables, fields to columns, and object references to foreign keys, so you work with objects instead of writing SQL and manually converting rows.

The mismatch it solves is real: Java has objects, inheritance, references and collections; a relational database has tables, rows and foreign keys. ORM bridges that.

```java
@Entity
@Table(name = "employee")
public class Employee {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;                        // -> id column, primary key

    @Column(name = "full_name", nullable = false)
    private String name;                    // -> full_name column

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "department_id")
    private Department department;           // -> department_id foreign key
}
```

**Benefits:**

1. **Far less boilerplate.** `repository.save(employee)` replaces writing the INSERT, binding each parameter and reading back the generated key.
2. **Database portability.** Hibernate generates SQL per dialect, so moving from MySQL to PostgreSQL is largely a configuration change.
3. **Caching.** A first-level cache per session, and an optional second-level cache across sessions, which can remove a lot of repeated reads.
4. **Lazy loading.** Associated collections load only when touched, rather than joining everything up front.
5. **Transaction and dirty-checking support.** Change a managed entity's field and Hibernate issues the UPDATE at flush time; you never write it.
6. **Type safety and refactorability.** Renaming a field is a compiler-checked change; renaming it inside a SQL string is not.
7. **Automatic schema generation** for development, and integration with migration tools like Flyway or Liquibase for production.
8. **Relationship management** through object graphs, plus cascading operations.

**Drawbacks I would acknowledge**, because it shows balance:

- **The N+1 select problem** — the most common performance bug in ORM code. Solved with `JOIN FETCH`, an entity graph, or batch fetching.
- **Generated SQL can be inefficient** for complex reporting; sometimes native SQL or `JdbcTemplate` is simply the right tool.
- **A learning curve** around entity states, session lifecycle and lazy initialisation.
- **Leaky abstraction** — you still need to understand the SQL it produces, and read it in logs with `spring.jpa.show-sql=true`.

The implementations: **JPA** is the specification (`jakarta.persistence`), and **Hibernate** is the most common implementation and Spring Boot's default. Others are EclipseLink and OpenJPA. MyBatis is a middle ground that maps results but leaves you writing the SQL.

@@@ db-07 @@@

Hibernate is the most widely used JPA implementation — an ORM framework that maps Java objects to relational tables, generates the SQL, and manages caching, lazy loading and transactions.

**Configuration.** Historically it was `hibernate.cfg.xml`; in a Spring Boot project it is just `application.yml`, and Boot autoconfigures the `DataSource`, `EntityManagerFactory` and `TransactionManager` for you.

```yaml
spring:
  datasource:
    url: jdbc:mysql://localhost:3306/employees
    username: app_user
    password: ${DB_PASSWORD}
    driver-class-name: com.mysql.cj.jdbc.Driver
    hikari:
      maximum-pool-size: 10
  jpa:
    database-platform: org.hibernate.dialect.MySQLDialect   # the dialect
    hibernate:
      ddl-auto: validate        # none/validate in production; never update or create
    show-sql: true
    properties:
      hibernate.format_sql: true
      hibernate.jdbc.batch_size: 25
      hibernate.default_batch_fetch_size: 16
```

The essential pieces are the JDBC URL, the driver class, credentials, the **dialect**, and the `ddl-auto` strategy. Then annotate entities with `@Entity` and `@Id`.

**Follow-up: migrating from MySQL to OracleDB — which one property besides url, driver, username and password?**

The **dialect**: `hibernate.dialect` / `spring.jpa.database-platform`. Change `org.hibernate.dialect.MySQLDialect` to `org.hibernate.dialect.OracleDialect`.

That is the whole point of the dialect. Hibernate needs to know the SQL flavour of the target database to generate correct SQL — pagination syntax (`LIMIT` versus `ROWNUM` or `FETCH FIRST`), identity and sequence generation, data type names, and available functions. Get the dialect wrong and Hibernate emits SQL the database cannot parse.

In recent Spring Boot versions Hibernate can usually detect the dialect from the JDBC metadata, so you may not need to set it explicitly — but for the interview, the dialect is the answer they are looking for.

**Follow-up: difference between dialect and driver class?**

| | Driver class | Dialect |
| --- | --- | --- |
| Belongs to | JDBC — the vendor's driver JAR | Hibernate / JPA |
| Example | `com.mysql.cj.jdbc.Driver` | `org.hibernate.dialect.MySQLDialect` |
| Responsibility | **How to talk** to the database: open the socket, speak the wire protocol, send bytes | **What to say**: which SQL syntax, types and functions to generate |
| Needed by | Any JDBC application | Only an ORM that generates SQL |

In one sentence: the driver is the transport, the dialect is the language. Plain JDBC needs only a driver, because you write the SQL yourself. Hibernate needs both, because it writes the SQL for you.

@@@ db-08 @@@

**`SessionFactory`** is a heavyweight, immutable, thread-safe factory created once per database at application startup. It parses the configuration and entity mappings, holds the connection pool and the second-level cache, and its only job is to produce `Session` objects. Creating one is expensive, so you create exactly one and share it — in Spring it is the `EntityManagerFactory` bean.

**`Session`** is a lightweight, short-lived, **single-threaded** unit of work. It wraps a JDBC connection, is the first-level cache, and provides `save`, `get`, `merge`, `delete` and query creation. You create one per request or per transaction and close it.

| | SessionFactory | Session |
| --- | --- | --- |
| Lifetime | Application lifetime | One unit of work / request |
| Instances | One per database | Many, created on demand |
| Thread safe | **Yes** | **No** |
| Cost | Expensive to create | Cheap |
| Holds | Config, mappings, connection pool, second-level cache | JDBC connection, first-level cache, persistence context |
| JPA equivalent | `EntityManagerFactory` | `EntityManager` |

```java
// Classic Hibernate
SessionFactory factory = new Configuration().configure().buildSessionFactory();  // once

try (Session session = factory.openSession()) {                                  // per request
    Transaction tx = session.beginTransaction();
    session.persist(employee);
    tx.commit();
}
```

**Follow-up: is Session thread safe?**

**No, and that is the important part of this answer.** A `Session` holds the persistence context — the map of managed entities for the current unit of work — and a JDBC connection. Sharing it across threads would mean two threads mutating the same entity map and interleaving statements on one connection, producing corrupted state and unpredictable failures.

The rule is one session per thread per unit of work. `SessionFactory` is thread safe precisely because it is immutable after construction.

This is why in Spring you inject the `EntityManager` with `@PersistenceContext` and get a **thread-bound proxy**: it looks like a shared field, but each thread's calls are routed to that thread's own `EntityManager`, bound to the current transaction. That is also why a Spring `@Repository` singleton is safe to share even though the underlying `EntityManager` is not.

```java
@Repository
public class EmployeeRepository {
    @PersistenceContext
    private EntityManager entityManager;   // a proxy, not a real EntityManager
}
```

@@@ db-09 @@@

Both return a Hibernate `Session`, but they differ in who owns its lifecycle.

| | getCurrentSession() | openSession() |
| --- | --- | --- |
| Creates a new session | Only if none is bound to the current context | **Always** |
| Bound to | The current transaction or thread | Nothing |
| Closing | Automatic, when the transaction commits or rolls back | **You must close it** |
| Flush before commit | Automatic | Manual |
| Requires configuration | Yes — `hibernate.current_session_context_class` | No |
| Risk | Fails if there is no active context | Connection leak if you forget to close |

```java
// getCurrentSession: participates in the ongoing transaction, closed for you
@Transactional
public void update(Employee employee) {
    Session session = sessionFactory.getCurrentSession();
    session.merge(employee);
    // no close, no commit — Spring's transaction manager handles both
}

// openSession: a brand new session that you own completely
public void batchImport(List<Employee> employees) {
    try (Session session = sessionFactory.openSession()) {     // must close
        Transaction tx = session.beginTransaction();
        for (Employee employee : employees) {
            session.persist(employee);
        }
        tx.commit();
    }
}
```

`getCurrentSession()` is what you want in a normal Spring service, because it enlists in the transaction that `@Transactional` started. That is what makes multiple repository calls in one service method share a single transaction and a single persistence context.

`openSession()` is for cases that must be isolated from the ambient transaction — a batch job, a background thread, or writing an audit record that should persist even if the main transaction rolls back.

The JPA equivalents map cleanly: an injected `@PersistenceContext EntityManager` behaves like `getCurrentSession()`, while `entityManagerFactory.createEntityManager()` behaves like `openSession()`.

@@@ db-10 @@@

Every Hibernate entity is in one of three states, defined by whether it has a database identity and whether the current session is tracking it. Some sources list a fourth, removed.

```mermaid
stateDiagram-v2
  [*] --> Transient: new Employee()
  Transient --> Persistent: persist() or save()
  Persistent --> Detached: close(), evict(), clear()
  Detached --> Persistent: merge() or update()
  Persistent --> Removed: remove() or delete()
  Removed --> [*]: on commit, DELETE runs
  Persistent --> Persistent: dirty checking issues UPDATE on flush
```

**1. Transient** — a plain new object. It has no primary key value, the session knows nothing about it, and it has no row in the database. If it goes out of scope it is simply garbage collected.

```java
Employee employee = new Employee("Ada");   // transient
```

**2. Persistent (managed)** — associated with an open session and mapped to a database row. This is the state that gives Hibernate its magic: the session dirty-checks the entity, so **changing a field is enough** — Hibernate issues the UPDATE automatically at flush time. You never call `save` again.

```java
Employee employee = session.get(Employee.class, 1L);   // persistent
employee.setName("Ada Lovelace");                       // no save() call needed
// on flush/commit Hibernate emits: UPDATE employee SET full_name = ? WHERE id = ?
```

**3. Detached** — it has a database identity, but the session that managed it is closed, cleared, or it was evicted. Changes are no longer tracked. To make it managed again, `merge()` it into a new session.

```java
session.close();
employee.setName("changed");            // not tracked; nothing will happen

Employee managed = newSession.merge(employee);   // returns a managed copy
```

Note the subtlety of `merge`: it copies the detached state onto a managed instance and returns *that*. The object you passed in stays detached, which is why you must use the return value.

**4. Removed** — scheduled for deletion. Still associated with the session until the DELETE is flushed at commit.

```java
session.remove(employee);   // removed state; DELETE issued on commit
```

The practical relevance: a detached entity is exactly what causes `LazyInitializationException`. You load an entity in a transactional service, the transaction ends, the entity becomes detached, and then the controller or view touches an uninitialised lazy collection — with no session left to load it.

@@@ db-11 @@@

Both fetch an entity by primary key. The difference is *when* the database is hit and what happens when the row does not exist.

| | get() | load() |
| --- | --- | --- |
| Database hit | **Immediately** | **Deferred** — returns a proxy |
| Returns | The entity, or `null` | A proxy; never `null` |
| Row missing | Returns `null` | Throws `ObjectNotFoundException` when the proxy is first used |
| Eager or lazy | Eager | Lazy |
| JPA equivalent | `entityManager.find()` | `entityManager.getReference()` |
| Use when | You are not sure the row exists, or you need the data now | You only need the row to set a foreign key |

```java
// get: SELECT runs right here
Employee employee = session.get(Employee.class, 1L);
if (employee == null) {                     // safe null check
    throw new ResourceNotFoundException("Employee", 1L);
}

// load: no SQL yet, just a proxy with the id populated
Employee proxy = session.load(Employee.class, 1L);
System.out.println(proxy.getId());          // still no SELECT — id came from the proxy
System.out.println(proxy.getName());        // NOW the SELECT fires
```

The case where `load()` genuinely wins is setting up an association without needing the associated row's data:

```java
// Only the foreign key matters, so there is no reason to SELECT the department
Department reference = session.load(Department.class, departmentId);
employee.setDepartment(reference);
session.persist(employee);       // INSERT ... department_id = ?  — one statement, no extra SELECT
```

The trap with `load()` is that the exception surfaces far from the call site — potentially after the session has closed, in which case you get a `LazyInitializationException` instead of a useful "not found". That indirection is why I default to `get()` (or Spring Data's `findById`, which returns `Optional` and uses `find` semantics) and reach for `load`/`getReference` only for the foreign-key case.

@@@ db-12 @@@

All three move a detached entity's state into the database, but they behave very differently when a managed instance with the same id is already in the session.

| | update() | merge() | saveOrUpdate() |
| --- | --- | --- | --- |
| Input state | Detached only | Transient or detached | Transient or detached |
| Returns | `void` | **A managed copy** | `void` |
| Attaches the passed object | Yes, the same instance becomes managed | **No** — the argument stays detached | Yes |
| If a managed instance with that id already exists in the session | **Throws `NonUniqueObjectException`** | Works fine — copies state onto the existing managed instance | Throws, same as update |
| Decides insert vs update by | Always UPDATE | Presence of the id, and a SELECT if needed | Whether the identifier is null / matches the unsaved-value strategy |
| JPA standard | No (Hibernate-specific) | **Yes** | No (Hibernate-specific) |

```java
// update: reattaches this exact instance
session.update(detachedEmployee);       // detachedEmployee is now persistent

// merge: returns a different, managed instance
Employee managed = session.merge(detachedEmployee);
managed.setName("new");                  // tracked
detachedEmployee.setName("ignored");     // still detached, does nothing

// saveOrUpdate: INSERT if the id is null, UPDATE otherwise
session.saveOrUpdate(employee);
```

The failure that shows why `merge` is the safe default:

```java
Employee managed = session.get(Employee.class, 1L);   // id 1 is now in the session
Employee detached = new Employee(1L, "changed");       // a different object, same id

session.update(detached);   // NonUniqueObjectException: two objects with id 1
session.merge(detached);    // fine — copies the state onto the managed instance
```

`merge` also issues a SELECT first if the entity is not already loaded, so it costs one extra query. `update` skips that, which is why `update` is marginally faster when you are certain the entity is detached and not already in the session.

In practice, with Spring Data JPA, `save()` handles this for me: it calls `persist()` when the id is null and `merge()` otherwise. And note that `save`, `update` and `saveOrUpdate` are deprecated in Hibernate 6 in favour of the JPA methods `persist` and `merge`.

@@@ db-13 @@@

All three relate to the persistence context — the in-memory set of managed entities — and how it synchronises with the database.

**`flush()`** pushes pending SQL to the database *without* committing. The persistence context is emptied of pending changes but the transaction stays open, so everything is still rollback-able and other sessions cannot see it yet.

```java
session.persist(employee);
session.flush();                   // INSERT is sent to the DB now
// still inside the transaction: another session cannot see this row
```

Why you would call it explicitly:

- To get a database-generated id before commit.
- To make a subsequent query in the same transaction see your uncommitted change.
- In a batch loop, to send statements in chunks so the persistence context does not grow unboundedly and exhaust memory.

**`clear()`** detaches every entity from the persistence context, throwing away the first-level cache. Pending changes that have not been flushed are lost. Its main use is batch processing:

```java
for (int i = 0; i < employees.size(); i++) {
    session.persist(employees.get(i));
    if (i % 50 == 0) {
        session.flush();   // send this batch
        session.clear();   // release the 50 entities so memory stays flat
    }
}
```

Without the `flush`/`clear` pair, importing 100,000 rows keeps all 100,000 entities managed and dirty-checked, which is slow and eventually an `OutOfMemoryError`.

**`commit()`** ends the transaction and makes everything permanent and visible to others. It implicitly flushes first.

```mermaid
flowchart LR
  Change["entity modified in memory"] --> Flush["flush(): SQL sent, tx still open"]
  Flush --> Commit["commit(): permanent and visible"]
  Change --> Clear["clear(): detach all, unflushed changes lost"]
  Flush --> Rollback["rollback(): undone despite the flush"]
```

| | flush() | clear() | commit() |
| --- | --- | --- | --- |
| Sends SQL | Yes | No | Yes (flushes first) |
| Ends the transaction | No | No | **Yes** |
| Visible to other transactions | No | n/a | **Yes** |
| Can still roll back | Yes | n/a | No |
| Effect on the persistence context | Synchronises it | **Empties it** | Ends it |

The related detail: Hibernate flushes automatically before a query that might be affected by pending changes, and at commit. `FlushMode` controls this — `AUTO` is the default, `COMMIT` flushes only at commit, and `MANUAL` never flushes on its own.

@@@ db-14 @@@

A many-to-many needs a **join table**, because neither table can hold a single foreign key. In JPA you map it with `@ManyToMany` plus `@JoinTable` on the owning side, and `mappedBy` on the inverse side.

```java
@Entity
public class Employee {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;

    @ManyToMany(cascade = { CascadeType.PERSIST, CascadeType.MERGE })   // never CascadeType.ALL here
    @JoinTable(
        name = "employee_project",                                      // the join table
        joinColumns = @JoinColumn(name = "employee_id"),                 // FK to this side
        inverseJoinColumns = @JoinColumn(name = "project_id"))           // FK to the other side
    private Set<Project> projects = new HashSet<>();                     // Set, not List

    // Helper methods keep both sides of the relationship consistent
    public void addProject(Project project) {
        projects.add(project);
        project.getEmployees().add(this);
    }

    public void removeProject(Project project) {
        projects.remove(project);
        project.getEmployees().remove(this);
    }
}

@Entity
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String title;

    @ManyToMany(mappedBy = "projects")        // inverse side: Employee owns the mapping
    private Set<Employee> employees = new HashSet<>();
}
```

The generated schema:

```sql
CREATE TABLE employee_project (
    employee_id BIGINT NOT NULL,
    project_id  BIGINT NOT NULL,
    PRIMARY KEY (employee_id, project_id),
    FOREIGN KEY (employee_id) REFERENCES employee(id),
    FOREIGN KEY (project_id)  REFERENCES project(id)
);
```

The details that make this a good answer rather than a recited annotation:

1. **`mappedBy` marks the inverse side.** Only the owning side writes to the join table. Omit `mappedBy` and Hibernate treats them as two separate unidirectional relationships and creates two join tables.
2. **Use `Set`, not `List`.** With a `List`, removing one element makes Hibernate delete every join row for that owner and reinsert the remainder. A `Set` removes exactly one row. `Set` also needs `equals`/`hashCode` on a business key, not on the generated id.
3. **Never `CascadeType.ALL` or `REMOVE` on `@ManyToMany`.** Deleting an employee would delete the shared projects, which other employees still reference.
4. **Use helper methods** to update both sides, otherwise the in-memory object graph disagrees with the database until you reload.
5. **Fetch is LAZY by default** for `@ManyToMany`, which is correct — keep it that way and use `JOIN FETCH` when you need the collection.

**When the join table needs its own columns** — an assignment date, a role, an allocation percentage — the correct model is not `@ManyToMany`. Promote the join table to an entity with two `@ManyToOne` associations:

```java
@Entity
public class EmployeeProject {
    @EmbeddedId
    private EmployeeProjectId id;

    @ManyToOne @MapsId("employeeId") private Employee employee;
    @ManyToOne @MapsId("projectId")  private Project project;

    private LocalDate assignedOn;      // the extra column @ManyToMany cannot express
    private BigDecimal allocation;
}
```

@@@ db-15 @@@

`@ManyToOne` and `@OneToMany` are the two sides of the most common relationship: many employees belong to one department.

The rule that governs everything here: **the many side owns the relationship**, because that is the table that physically holds the foreign key.

```java
@Entity
@Table(name = "department")
public class Department {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;

    // Inverse side. mappedBy names the field in Employee that owns the mapping.
    @OneToMany(mappedBy = "department",
               cascade = CascadeType.ALL,       // department owns its employees' lifecycle
               orphanRemoval = true,            // removing from the list deletes the row
               fetch = FetchType.LAZY)          // LAZY is the default for @OneToMany
    private List<Employee> employees = new ArrayList<>();

    public void addEmployee(Employee employee) {
        employees.add(employee);
        employee.setDepartment(this);           // keep both sides in sync
    }

    public void removeEmployee(Employee employee) {
        employees.remove(employee);
        employee.setDepartment(null);
    }
}

@Entity
@Table(name = "employee")
public class Employee {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;

    // Owning side: this table has the department_id column
    @ManyToOne(fetch = FetchType.LAZY, optional = false)   // override the EAGER default
    @JoinColumn(name = "department_id", nullable = false)
    private Department department;
}
```

Resulting schema — one foreign key, no join table:

```sql
CREATE TABLE department (id BIGINT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(100));
CREATE TABLE employee (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100),
    department_id BIGINT NOT NULL,
    FOREIGN KEY (department_id) REFERENCES department(id)
);
```

Using it:

```java
Department engineering = new Department("Engineering");
engineering.addEmployee(new Employee("Ada"));
engineering.addEmployee(new Employee("Grace"));

departmentRepository.save(engineering);   // cascade saves both employees
```

Three points I would make explicitly, because they are where interviews go next:

**1. `@ManyToOne` is EAGER by default, `@OneToMany` is LAZY.** The eager default on `@ManyToOne` is a performance trap — loading 100 employees also loads their departments, and in a deeper graph that snowballs. I set `fetch = FetchType.LAZY` on `@ManyToOne` deliberately.

**2. The N+1 problem.** This loop issues 1 query for departments plus 1 per department for employees:

```java
// N+1: 1 + N queries
departments.forEach(d -> d.getEmployees().size());

// Fixed with a fetch join: 1 query
@Query("SELECT DISTINCT d FROM Department d LEFT JOIN FETCH d.employees")
List<Department> findAllWithEmployees();
```

**3. `orphanRemoval` versus `CascadeType.REMOVE`.** Cascade remove deletes children when the parent is deleted. `orphanRemoval` also deletes a child that is merely *removed from the collection*, which is what you want when children cannot exist independently.

I would also mention avoiding `toString`, `equals` and `hashCode` over a bidirectional association — Lombok's `@Data` on both entities produces infinite recursion. I exclude the association explicitly.

@@@ db-16 @@@

A fetching strategy decides **when** associated data is loaded from the database. Hibernate offers two, and the defaults differ by association type.

| Association | Default fetch |
| --- | --- |
| `@ManyToOne` | **EAGER** |
| `@OneToOne` | **EAGER** |
| `@OneToMany` | LAZY |
| `@ManyToMany` | LAZY |

**EAGER** loads the association immediately with the parent, usually as a join. **LAZY** returns a proxy and only issues the query when you first touch the association.

```java
@ManyToOne(fetch = FetchType.LAZY)     // I override the EAGER default deliberately
@JoinColumn(name = "department_id")
private Department department;
```

**Follow-up: what is lazy fetching?**

Lazy fetching defers loading an association until it is actually accessed. Hibernate substitutes a proxy — for a `@ManyToOne`, a subclass of the entity with only the id populated; for a collection, a `PersistentBag` or `PersistentSet` wrapper. The SQL fires on first access:

```java
Employee employee = repository.findById(1L).get();   // SELECT from employee only
System.out.println(employee.getName());               // no extra query
System.out.println(employee.getDepartment().getName()); // NOW: SELECT from department
```

The benefit is not loading data you never use. `LAZY` is the right default because the alternative — eagerly fetching an object graph — can pull half the database for one screen.

**Follow-up: what is LazyInitializationException?**

It is thrown when you touch a lazy association **after the Hibernate session has closed**. The proxy needs a session to run its query, and there is none, so it fails:

```java
@Service
public class EmployeeService {
    @Transactional
    public Employee find(Long id) {
        return repository.findById(id).orElseThrow();
    }   // transaction ends here, session closes, entity becomes detached
}

@RestController
public class EmployeeController {
    @GetMapping("/{id}")
    public String get(@PathVariable Long id) {
        Employee employee = service.find(id);
        return employee.getDepartment().getName();   // LazyInitializationException
        // "could not initialize proxy - no Session"
    }
}
```

**Follow-up: how to prevent it?**

Five options, best first:

**1. Fetch what you need in the query — `JOIN FETCH`.** My default fix. One query, correct data, no surprises.

```java
@Query("SELECT e FROM Employee e JOIN FETCH e.department WHERE e.id = :id")
Optional<Employee> findByIdWithDepartment(@Param("id") Long id);
```

**2. Entity graph** — the declarative equivalent, reusable across repository methods.

```java
@EntityGraph(attributePaths = { "department", "projects" })
Optional<Employee> findById(Long id);
```

**3. Map to a DTO inside the transaction.** The cleanest architectural answer: never let entities escape the service layer, so the controller cannot trigger lazy loads at all.

```java
@Transactional(readOnly = true)
public EmployeeDto find(Long id) {
    Employee employee = repository.findById(id).orElseThrow();
    return new EmployeeDto(employee.getId(), employee.getName(),
                           employee.getDepartment().getName());   // resolved while the session is open
}
```

**4. Initialise explicitly** inside the transaction with `Hibernate.initialize(employee.getDepartment())` or by calling a getter.

**5. Change the mapping to EAGER** — the option I would name and then advise against, because it fixes one screen and slows down every other query touching that entity.

And the anti-pattern to call out: `spring.jpa.properties.hibernate.enable_lazy_load_no_trans=true` makes the exception disappear by opening a new session per lazy access. It hides N+1 queries rather than fixing them. Similarly, `spring.jpa.open-in-view` (which is on by default in Spring Boot) keeps the session open for the whole request, which suppresses the error but scatters queries through view rendering — I turn it off and fetch explicitly.

@@@ db-17 @@@

Hibernate is preferred because it removes boilerplate and adds capabilities that you would otherwise hand-write, though it is not automatically the right choice for everything.

| | JDBC | Hibernate |
| --- | --- | --- |
| SQL | You write it all | Generated from mappings |
| Result mapping | Manual `ResultSet` reading, column by column | Automatic object mapping |
| Database portability | SQL is vendor specific | Dialect handles the differences |
| Caching | None | First-level, plus optional second-level and query cache |
| Lazy loading | Not possible | Built in via proxies |
| Relationships | Manual joins and manual object wiring | Object graph navigation |
| Transactions | Manual `setAutoCommit`, `commit`, `rollback` | Declarative with `@Transactional` |
| Exceptions | Checked `SQLException` with vendor codes | Unchecked, translated `DataAccessException` |
| Dirty checking | You write every UPDATE | Automatic on flush |
| Optimistic locking | Hand-rolled version column logic | `@Version` |
| Schema management | Manual | `ddl-auto`, plus Flyway/Liquibase integration |
| Boilerplate | High | Low |

The concrete comparison is the strongest argument — roughly 20 lines of JDBC for a `findById` versus:

```java
Optional<Employee> employee = repository.findById(id);   // and the department comes along lazily
```

Add relationships and it stops being close: fetching an employee with their department, projects and manager in JDBC means writing the join, then de-duplicating rows into an object graph by hand.

**But I would not claim Hibernate is always better**, and saying so is what makes the answer credible:

- **Complex reporting and analytics** — a query with window functions, CTEs and multiple aggregations is clearer and faster written as SQL. I use `JdbcTemplate` or a native query.
- **Bulk operations** — `UPDATE employee SET salary = salary * 1.1` as one statement beats loading a million entities. Hibernate can do it with `@Modifying`, but at that point you are writing SQL anyway.
- **Performance-critical hot paths** where I want to control exactly which columns are selected.
- **Legacy schemas** that do not map cleanly to objects.
- The **N+1 problem** and the learning curve around entity states are real costs.

So my actual position: Hibernate/JPA for entity CRUD and transactional business logic, which is most of an application, and `JdbcTemplate` or native SQL for reporting and bulk work. They coexist in the same project comfortably.

@@@ db-18 @@@

Both are ways to query with Hibernate, and they differ in whether the query is a string or built from objects.

**HQL (Hibernate Query Language)**, and its JPA standard equivalent **JPQL**, is a SQL-like language written against **entities and fields** rather than tables and columns.

```java
// HQL/JPQL: Employee and department are the entity and field names, not table/column names
String hql = "SELECT e FROM Employee e WHERE e.department.name = :dept AND e.salary > :min";
List<Employee> employees = session.createQuery(hql, Employee.class)
        .setParameter("dept", "Engineering")
        .setParameter("min", new BigDecimal("50000"))
        .getResultList();
```

It is database independent — Hibernate translates it to the dialect's SQL — and it understands inheritance, associations and polymorphic queries.

**Criteria API** builds the same query programmatically from objects instead of a string.

```java
CriteriaBuilder builder = entityManager.getCriteriaBuilder();
CriteriaQuery<Employee> query = builder.createQuery(Employee.class);
Root<Employee> employee = query.from(Employee.class);

query.select(employee)
     .where(builder.and(
         builder.equal(employee.get("department").get("name"), "Engineering"),
         builder.greaterThan(employee.get("salary"), new BigDecimal("50000"))));

List<Employee> employees = entityManager.createQuery(query).getResultList();
```

| | HQL / JPQL | Criteria API |
| --- | --- | --- |
| Form | String | Java objects |
| Readability | High — looks like SQL | Verbose |
| Compile-time checking | No, it is a string | Partial; full with the metamodel |
| Dynamic queries | Awkward string concatenation | **Its main strength** |
| Refactoring safety | Field renames break silently at runtime | Caught by the compiler with the metamodel |

**What "type safe" means here**, which is the third part of the question: a query is type safe when the compiler can verify it. A typo in an HQL string — `e.salery` — compiles fine and fails at runtime. The Criteria API with the **generated static metamodel** catches it at compile time:

```java
// Type safe: Employee_ is generated from the entity, so a renamed field is a compile error
query.select(employee).where(builder.greaterThan(employee.get(Employee_.salary), minimum));
```

Note that plain `employee.get("salary")` with a string literal is *not* type safe — you only get type safety by using the metamodel.

**How I choose in practice.** For fixed queries I use Spring Data derived methods or `@Query` with JPQL, because they are the most readable. For dynamic search — a filter screen where any subset of five criteria may be present — I use the Criteria API or, better, Spring Data `Specification`, which wraps Criteria in something far less verbose:

```java
public static Specification<Employee> inDepartment(String name) {
    return (root, query, builder) -> name == null ? null
            : builder.equal(root.get("department").get("name"), name);
}

repository.findAll(inDepartment(dept).and(salaryAbove(min)));   // nulls are ignored
```

Building that same query by concatenating HQL strings with conditional `AND` fragments is exactly the code that produces `WHERE AND` bugs. In a greenfield project I would also mention **QueryDSL**, which gives fluent, fully type-safe queries and is nicer than raw Criteria.

@@@ db-19 @@@

Hibernate has two cache levels, plus an optional query cache.

```mermaid
flowchart TD
  App["session.get(Employee, 1)"] --> L1["First-level cache: the Session / persistence context"]
  L1 -->|"hit"| Return["return the same instance"]
  L1 -->|"miss"| L2["Second-level cache: SessionFactory-wide, EhCache/Hazelcast/Redis"]
  L2 -->|"hit"| Hydrate["rebuild the entity, put it in L1, return"]
  L2 -->|"miss"| DB["SELECT from the database"]
  DB --> Store["store in L2, store in L1, return"]
```

**First-level cache (L1)** — mandatory, always on, and cannot be disabled. It is the `Session` / persistence context itself, scoped to one session.

```java
Employee first  = session.get(Employee.class, 1L);   // SELECT runs
Employee second = session.get(Employee.class, 1L);   // no SQL — served from L1
System.out.println(first == second);                  // true: the same instance
```

That identity guarantee is a consequence: within one session, one row is one object. It is also what makes dirty checking possible.

**Second-level cache (L2)** — optional, opt-in, and shared across all sessions from the same `SessionFactory`. It survives individual sessions and requires a provider: EhCache, Hazelcast, Infinispan, or Redis via a Hibernate integration.

```yaml
spring:
  jpa:
    properties:
      hibernate.cache.use_second_level_cache: true
      hibernate.cache.use_query_cache: true
      hibernate.cache.region.factory_class: org.hibernate.cache.jcache.JCacheRegionFactory
```

```java
@Entity
@Cacheable                                                          // JPA
@org.hibernate.annotations.Cache(usage = CacheConcurrencyStrategy.READ_WRITE)
public class Department { }
```

The concurrency strategies matter: `READ_ONLY` for reference data that never changes, `NONSTRICT_READ_WRITE` when a brief stale read is acceptable, `READ_WRITE` for data that changes and needs consistency, and `TRANSACTIONAL` for a JTA environment.

**Query cache** — a third, separate cache that stores the *identifiers* returned by a query, keyed by the query string and parameters. It needs L2 enabled to be useful, because it caches ids and then resolves each one through L2. It must be enabled per query:

```java
session.createQuery("FROM Employee WHERE department = :d", Employee.class)
       .setParameter("d", department)
       .setCacheable(true)          // opt in per query
       .getResultList();
```

| | First level | Second level |
| --- | --- | --- |
| Scope | One `Session` | The whole `SessionFactory` / application |
| Enabled | Always, cannot be turned off | Opt-in, needs a provider |
| Shared across sessions | No | Yes |
| Caches | Entity instances | Entity data (dehydrated state), collections, query ids |
| Thread safe | No, it is session-scoped | Yes |

**Follow-up: with the second-level cache enabled, what is the access order when fetching an entity?**

1. **First-level cache** — if the entity is already in this session's persistence context, return that instance. No SQL, no L2 lookup.
2. **Second-level cache** — on an L1 miss, check L2. On a hit, Hibernate hydrates a new entity instance from the cached state, puts it in L1, and returns it.
3. **Database** — on an L2 miss, issue the SELECT, then populate **both** L2 and L1 before returning.

So it is always L1 → L2 → DB, and results propagate back up the chain. If a query cache is involved, the query cache is consulted first for the list of ids, and each id then goes through this same L1 → L2 → DB path.

The caveat worth adding: L2 is easy to get wrong in a clustered deployment. If two instances cache the same entity and one updates it directly in the database (or via a bulk `@Modifying` query, which bypasses the cache), the other serves stale data. That is why it belongs on genuinely read-mostly reference data, and why bulk updates need explicit cache eviction.

@@@ db-20 @@@

ACID is the four guarantees a relational transaction provides.

**Atomicity** — all or nothing. Every statement in the transaction succeeds, or the whole thing is rolled back. The canonical case is a bank transfer: debiting one account and crediting another must not partially apply.

```java
@Transactional
public void transfer(Long from, Long to, BigDecimal amount) {
    accountRepository.debit(from, amount);
    accountRepository.credit(to, amount);   // if this throws, the debit is rolled back too
}
```

**Consistency** — a transaction moves the database from one valid state to another. All constraints hold at commit: primary and foreign keys, unique constraints, check constraints, and your own business invariants. A transfer cannot leave total money changed.

**Isolation** — concurrent transactions do not interfere; each behaves as if it ran alone. This is the one with knobs, because full isolation is expensive. The four standard levels and what they permit:

| Level | Dirty read | Non-repeatable read | Phantom read |
| --- | --- | --- | --- |
| READ UNCOMMITTED | Possible | Possible | Possible |
| READ COMMITTED (PostgreSQL, Oracle, SQL Server default) | Prevented | Possible | Possible |
| REPEATABLE READ (**MySQL default**) | Prevented | Prevented | Possible |
| SERIALIZABLE | Prevented | Prevented | Prevented |

- **Dirty read** — you read another transaction's uncommitted change, which may be rolled back.
- **Non-repeatable read** — you read the same row twice in one transaction and get different values, because someone committed an update in between.
- **Phantom read** — you run the same range query twice and get a different number of rows, because someone inserted or deleted matching rows.

```java
@Transactional(isolation = Isolation.REPEATABLE_READ)
public Report generate() { ... }
```

**Durability** — once committed, the data survives a crash or power loss. Achieved with write-ahead logging: the change is written to a durable transaction log (redo log in MySQL/InnoDB, WAL in PostgreSQL) and flushed to disk before the commit is acknowledged, so recovery can replay it.

The trade-off to mention: higher isolation means more locking and lower throughput. Most systems run READ COMMITTED or REPEATABLE READ and handle the remaining races with optimistic locking (`@Version`) rather than paying for SERIALIZABLE. And in distributed systems, ACID gives way to the CAP theorem and eventual consistency, which is why SAGA exists for cross-service transactions.

@@@ db-21 @@@

Assume `employee(id, department, salary)`.

**a. Number of employees in each department**

```sql
SELECT department, COUNT(*) AS employee_count
FROM employee
GROUP BY department;
```

Note `COUNT(*)` counts rows including nulls, whereas `COUNT(salary)` skips rows where salary is null.

**b. Highest salary per department**

```sql
SELECT department, MAX(salary) AS highest_salary
FROM employee
GROUP BY department;
```

**c. Employees who have the top salary in each department**

This is the interesting one, because (b) gives you the number but not *who*. You cannot just add `id` to the select list of (b) — that column is not in the GROUP BY and is not aggregated.

The correlated-subquery version, which works on any database:

```sql
SELECT e.id, e.department, e.salary
FROM employee e
WHERE e.salary = (SELECT MAX(e2.salary)
                  FROM employee e2
                  WHERE e2.department = e.department);
```

The window-function version, which is what I would write on a modern database. It also handles ties, returning every employee tied for the top:

```sql
SELECT id, department, salary
FROM (SELECT id, department, salary,
             RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk
      FROM employee) ranked
WHERE rnk = 1;
```

Use `RANK()` to include ties; `ROW_NUMBER()` would arbitrarily pick one employee per department.

A join-based alternative:

```sql
SELECT e.id, e.department, e.salary
FROM employee e
JOIN (SELECT department, MAX(salary) AS max_salary
      FROM employee GROUP BY department) m
  ON e.department = m.department AND e.salary = m.max_salary;
```

**d. All employees with the 3rd highest salary**

The wording matters: the *3rd highest distinct salary value*, and **all** employees earning it. `DENSE_RANK()` is the right function, because it does not skip ranks when there are ties:

```sql
SELECT id, department, salary
FROM (SELECT id, department, salary,
             DENSE_RANK() OVER (ORDER BY salary DESC) AS rnk
      FROM employee) ranked
WHERE rnk = 3;
```

Without window functions:

```sql
SELECT id, department, salary
FROM employee
WHERE salary = (SELECT DISTINCT salary
                FROM employee
                ORDER BY salary DESC
                LIMIT 1 OFFSET 2);      -- skip the top 2 distinct salaries
```

On Oracle or SQL Server, `LIMIT/OFFSET` becomes `OFFSET 2 ROWS FETCH NEXT 1 ROWS ONLY`.

For the 3rd highest *per department*, add the partition:

```sql
SELECT id, department, salary
FROM (SELECT id, department, salary,
             DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk
      FROM employee) ranked
WHERE rnk = 3;
```

The point I would make out loud while writing these: whether "3rd highest" means the 3rd distinct value or the 3rd row, and whether ties should all be returned, is a requirements question — and `RANK` versus `DENSE_RANK` versus `ROW_NUMBER` is exactly how you express the answer.

@@@ db-22 @@@

| | SQL (relational) | NoSQL (non-relational) |
| --- | --- | --- |
| Structure | Tables, rows, columns | Documents, key-value, wide-column, or graph |
| Schema | Fixed, defined up front | Flexible, per-record |
| Scaling | Vertical primarily; horizontal is hard | **Horizontal**, built for sharding |
| Joins | First-class | Usually none; you denormalise or join in the application |
| Transactions | Full ACID across tables | Often per-document; multi-document support is newer and more limited |
| Query language | Standard SQL | Vendor specific |
| Consistency | Strong | Often eventual (tunable) |
| Examples | MySQL, PostgreSQL, Oracle, SQL Server | MongoDB, DynamoDB, Cassandra, Redis, Neo4j |

**The four NoSQL families**, worth naming because "NoSQL" is not one thing:

- **Document** — MongoDB, DynamoDB. JSON-like documents, flexible nested structure.
- **Key-value** — Redis, Memcached. Fastest possible lookup by key; ideal for caching and sessions.
- **Wide-column** — Cassandra, HBase. Huge write throughput, queries designed around the access pattern.
- **Graph** — Neo4j. Relationship traversal, for social graphs and recommendations.

**Follow-up: when do you choose relational versus non-relational?**

**Relational when:**
- The data is highly structured with clear relationships, and you need joins.
- **Transactional integrity is non-negotiable** — money, orders, inventory. Anything where a partial write is unacceptable.
- The schema is stable and shared by multiple consumers.
- You need ad-hoc reporting and aggregation across entities.
- Data volume fits comfortably on a scaled-up instance, which covers most business applications.

**Non-relational when:**
- The schema varies per record or evolves fast — event payloads, user preferences, product catalogues where each category has different attributes.
- You need to scale writes horizontally beyond what one node can take.
- Access is by key and the whole object is read and written together, so joins are unnecessary.
- The data is naturally hierarchical or a document, and splitting it across five tables adds nothing.
- Very high write throughput with time-series or log data.
- Sub-millisecond reads for caching and sessions.

**And the answer I would actually give about my project**, because this question is really "why do you use both?":

We used both deliberately. PostgreSQL/MySQL held the transactional core — users, orders, payments — because those need ACID and joins, and an inconsistent payment record is not acceptable. MongoDB held product catalogue documents and audit events, where each product category has a different attribute set and forcing that into a fixed schema would have meant either dozens of nullable columns or an EAV table. We used Redis as a cache and for session and token storage, with a TTL.

That is polyglot persistence: pick the store that fits the access pattern of each service, which is much easier in a microservices architecture where each service owns its own database.

@@@ db-23 @@@

Joins combine rows from two tables based on a condition. The type determines which non-matching rows survive.

```mermaid
flowchart LR
  subgraph inner [INNER JOIN]
    I["only rows matching in BOTH tables"]
  end
  subgraph left [LEFT JOIN]
    L["ALL left rows + matching right, NULLs where no match"]
  end
  subgraph right [RIGHT JOIN]
    R["ALL right rows + matching left, NULLs where no match"]
  end
  subgraph full [FULL OUTER JOIN]
    F["ALL rows from both sides"]
  end
```

Given `employee(id, name, department_id)` and `department(id, name)`, where one employee has no department and one department has no employees:

**INNER JOIN** — only rows with a match on both sides. Employees without a department and empty departments are both excluded.

```sql
SELECT e.name, d.name AS department
FROM employee e
INNER JOIN department d ON e.department_id = d.id;
```

**LEFT JOIN (LEFT OUTER JOIN)** — every row from the left table, plus matches from the right. Where there is no match, the right columns are NULL. So the employee with no department appears, with `department = NULL`.

```sql
SELECT e.name, d.name AS department
FROM employee e
LEFT JOIN department d ON e.department_id = d.id;
```

**RIGHT JOIN** — the mirror image: every department, including the empty one, with NULL employee columns.

```sql
SELECT e.name, d.name AS department
FROM employee e
RIGHT JOIN department d ON e.department_id = d.id;
```

**FULL OUTER JOIN** — everything from both sides. Not supported by MySQL, where you emulate it with `UNION` of a LEFT and a RIGHT join.

Two idioms worth knowing beyond the definitions:

**Anti-join** — find rows with no match, using a LEFT JOIN plus a NULL check. This is a very common interview follow-up:

```sql
-- Departments with no employees
SELECT d.name
FROM department d
LEFT JOIN employee e ON e.department_id = d.id
WHERE e.id IS NULL;
```

**Self join** — join a table to itself, for hierarchies:

```sql
-- Each employee with their manager's name
SELECT e.name AS employee, m.name AS manager
FROM employee e
LEFT JOIN employee m ON e.manager_id = m.id;   -- LEFT so the CEO, with no manager, still appears
```

Also worth mentioning: `CROSS JOIN` produces the Cartesian product, and a missing `ON` clause accidentally does the same thing — a classic cause of a query that returns millions of rows. And a filter on the right table belongs in the `ON` clause of an outer join, not the `WHERE` clause, because putting it in `WHERE` silently turns the outer join back into an inner join.

@@@ db-24 @@@

A CTE (Common Table Expression) is a named temporary result set defined with the `WITH` keyword and referenced in the query that follows. It exists only for that statement.

Its main value is readability: it lets you name intermediate steps instead of nesting subqueries.

```sql
WITH department_stats AS (
    SELECT department,
           AVG(salary) AS avg_salary,
           COUNT(*)    AS headcount
    FROM employee
    GROUP BY department
)
SELECT e.name, e.salary, s.avg_salary
FROM employee e
JOIN department_stats s ON e.department = s.department
WHERE e.salary > s.avg_salary;          -- employees paid above their department average
```

Multiple CTEs chain, and a later one can reference an earlier one:

```sql
WITH high_earners AS (
    SELECT * FROM employee WHERE salary > 100000
),
by_department AS (
    SELECT department, COUNT(*) AS c FROM high_earners GROUP BY department
)
SELECT * FROM by_department WHERE c > 5;
```

**Recursive CTEs** are the capability you cannot easily replicate otherwise — walking a hierarchy of unknown depth:

```sql
WITH RECURSIVE org_chart AS (
    -- anchor: start at the top
    SELECT id, name, manager_id, 1 AS level
    FROM employee
    WHERE manager_id IS NULL

    UNION ALL

    -- recursive part: join back to the CTE itself
    SELECT e.id, e.name, e.manager_id, oc.level + 1
    FROM employee e
    JOIN org_chart oc ON e.manager_id = oc.id
)
SELECT level, name FROM org_chart ORDER BY level, name;
```

| | CTE | Subquery | Temp table |
| --- | --- | --- | --- |
| Readability | High, named steps | Degrades when nested | High |
| Reusable in the same query | Yes, reference it several times | No, must be repeated | Yes |
| Recursion | **Yes** | No | Manual looping |
| Lifetime | The single statement | The single statement | The session |

Availability: MySQL 8.0+, PostgreSQL, SQL Server, Oracle 11g R2+. Note that in PostgreSQL before version 12 a CTE was always materialised, which could hurt performance; from 12 onward it can be inlined, and you can force either behaviour with `MATERIALIZED` / `NOT MATERIALIZED`.

@@@ db-25 @@@

Both are code stored and executed inside the database, but they are invoked completely differently.

**A stored procedure** is a named, precompiled block of SQL that you call explicitly, and it can take IN and OUT parameters.

```sql
CREATE PROCEDURE give_raise(
    IN  p_employee_id BIGINT,
    IN  p_percentage  DECIMAL(5,2),
    OUT p_new_salary  DECIMAL(12,2))
BEGIN
    UPDATE employee
    SET salary = salary * (1 + p_percentage / 100)
    WHERE id = p_employee_id;

    SELECT salary INTO p_new_salary FROM employee WHERE id = p_employee_id;
END;

CALL give_raise(42, 10.00, @new_salary);
```

Called from Java with a `CallableStatement`:

```java
try (CallableStatement statement = connection.prepareCall("{call give_raise(?, ?, ?)}")) {
    statement.setLong(1, employeeId);
    statement.setBigDecimal(2, percentage);
    statement.registerOutParameter(3, Types.DECIMAL);
    statement.execute();
    BigDecimal newSalary = statement.getBigDecimal(3);
}
```

**A trigger** is a block that the database executes **automatically** in response to an INSERT, UPDATE or DELETE on a table. You never call it; you cannot call it.

```sql
CREATE TRIGGER employee_salary_audit
AFTER UPDATE ON employee
FOR EACH ROW
BEGIN
    IF OLD.salary <> NEW.salary THEN
        INSERT INTO salary_audit (employee_id, old_salary, new_salary, changed_at, changed_by)
        VALUES (OLD.id, OLD.salary, NEW.salary, NOW(), CURRENT_USER());
    END IF;
END;
```

| | Stored procedure | Trigger |
| --- | --- | --- |
| Invocation | Explicit, `CALL` | **Automatic**, on a table event |
| Parameters | IN, OUT, INOUT | None — uses `OLD` and `NEW` |
| Returns a value | Yes, via OUT parameters | No |
| Can be called from an application | Yes | No |
| Transaction control | Can commit and roll back | Runs inside the triggering transaction |
| Typical use | Encapsulated business operation, batch job | Auditing, enforcing invariants, maintaining derived columns |

**Timing options for triggers:** `BEFORE` or `AFTER`, on `INSERT`, `UPDATE` or `DELETE`, and `FOR EACH ROW` (row-level) or statement-level. `BEFORE` triggers can modify `NEW` values, which is how you default or normalise a column.

**My honest opinion, which is what interviewers are probing:**

Stored procedures have real uses — heavy set-based data manipulation where moving the data to the application would be wasteful, and legacy systems built around them. But I keep business logic in the application layer, because it is version controlled with the code, unit testable, debuggable in an IDE, reviewable in a pull request, and portable across databases. Logic split between Java and PL/SQL is hard to reason about and easy to forget about.

Triggers I am more cautious about still. They are invisible — a developer reading the application code has no indication that inserting a row also writes three other rows. They complicate debugging, hurt bulk-load performance, and can cascade unexpectedly. I would use one for a genuinely database-level concern like an audit trail that must capture changes regardless of which application made them, and prefer application-level events (or Hibernate's `@EntityListeners` / Spring's auditing) otherwise.

@@@ db-26 @@@

An index is a data structure, usually a B-tree, that lets the database find rows without scanning the whole table. The clustered/non-clustered distinction is about whether the index *is* the table's storage order or a separate structure pointing into it.

**Clustered index** — determines the **physical order of the rows on disk**. The leaf nodes of the B-tree *are* the data pages. Because the rows can only be stored in one order, a table can have **only one** clustered index. In InnoDB (MySQL) and SQL Server, the primary key is the clustered index by default.

**Non-clustered index** — a separate structure holding the indexed column values plus a pointer back to the row (the clustered key in InnoDB, or a row locator in SQL Server). A table can have **many**.

```mermaid
flowchart TD
  subgraph clustered [Clustered index on id]
    CRoot["B-tree root"] --> CLeaf["Leaf pages = THE ACTUAL ROWS, ordered by id"]
  end
  subgraph nonclustered [Non-clustered index on last_name]
    NRoot["B-tree root"] --> NLeaf["Leaf pages = last_name + pointer to clustered key"]
  end
  NLeaf -->|"extra lookup"| CLeaf
```

| | Clustered | Non-clustered |
| --- | --- | --- |
| Per table | **One** | Many (hundreds, in principle) |
| Stores the rows | **Yes**, leaves are the data | No, leaves hold a pointer |
| Extra storage | None beyond the table | Additional space per index |
| Range scan performance | **Excellent** — rows are physically adjacent | Slower, pointer chasing per row |
| Point lookup | One traversal | Two: index, then the table |
| Insert cost | Higher if inserts are not in key order (page splits) | Lower |

```sql
-- Clustered: implicit on the primary key in InnoDB
CREATE TABLE employee (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,     -- clustered
    last_name VARCHAR(100),
    department VARCHAR(50),
    salary DECIMAL(12,2)
);

-- Non-clustered
CREATE INDEX idx_employee_last_name ON employee(last_name);

-- Composite: column order matters — this helps WHERE department = ? ORDER BY salary
CREATE INDEX idx_dept_salary ON employee(department, salary);

-- Covering: includes every column the query needs, so no table lookup at all
CREATE INDEX idx_covering ON employee(department, salary, last_name);
```

The consequences worth mentioning:

**Why a sequential primary key matters.** Because the clustered index dictates physical order, inserting a random UUID as the primary key scatters writes across pages and causes page splits and fragmentation. An auto-increment key always appends. This is the main argument against UUID primary keys in InnoDB, and why UUIDv7 or an ordered UUID is preferred if you need one.

**Bookmark lookup.** A non-clustered index scan gives you the clustered key, then the engine looks up the actual row — two traversals. A **covering index**, which contains every column the query touches, avoids the second step entirely. That is often the single biggest win when tuning a slow query.

**Indexes are not free.** Each one must be maintained on every INSERT, UPDATE and DELETE, and consumes space. Over-indexing a write-heavy table is a real problem, so I add indexes based on actual slow queries in the execution plan rather than speculatively.

Note the vendor difference: PostgreSQL has no clustered index in this sense — all its indexes are secondary, and the `CLUSTER` command is a one-off physical reorder rather than a maintained property.

@@@ db-27 @@@

A window function performs a calculation across a set of rows related to the current row, **without collapsing them** into one row. That is the key distinction from `GROUP BY`: aggregation reduces many rows to one, a window function keeps every row and adds the computed value as an extra column.

```sql
-- GROUP BY: 3 departments in, 3 rows out — you lose the individual employees
SELECT department, AVG(salary) FROM employee GROUP BY department;

-- Window: 100 employees in, 100 rows out, each with its department average attached
SELECT name, department, salary,
       AVG(salary) OVER (PARTITION BY department) AS dept_avg,
       salary - AVG(salary) OVER (PARTITION BY department) AS diff_from_avg
FROM employee;
```

The syntax is `function() OVER (PARTITION BY ... ORDER BY ... ROWS BETWEEN ...)`. `PARTITION BY` divides the rows into groups, `ORDER BY` orders rows within each partition, and the frame clause bounds which rows participate.

**Follow-up: `rank()` versus `dense_rank()`?**

Both assign a rank within the partition. They differ in what happens after a tie:

- **`RANK()`** leaves gaps. If two rows tie for 1st, the next is 3rd.
- **`DENSE_RANK()`** leaves no gaps. Two rows tie for 1st, the next is 2nd.
- **`ROW_NUMBER()`** never ties at all — it assigns a unique sequential number, breaking ties arbitrarily.

```sql
SELECT name, salary,
       ROW_NUMBER() OVER (ORDER BY salary DESC) AS row_num,
       RANK()       OVER (ORDER BY salary DESC) AS rnk,
       DENSE_RANK() OVER (ORDER BY salary DESC) AS dense_rnk
FROM employee;
```

| name | salary | row_num | rank | dense_rank |
| --- | --- | --- | --- | --- |
| Ada | 150000 | 1 | 1 | 1 |
| Grace | 150000 | 2 | **1** | **1** |
| Alan | 120000 | 3 | **3** | **2** |
| Edsger | 100000 | 4 | 4 | 3 |

So: use `DENSE_RANK()` for "the 3rd highest *salary*", `RANK()` for "everyone in the top 3 positions including ties", and `ROW_NUMBER()` for pagination or de-duplication where you need exactly one row per group.

The other window functions I use:

```sql
SELECT name, department, salary,
       LAG(salary)  OVER (ORDER BY hired_on) AS previous_hire_salary,   -- previous row
       LEAD(salary) OVER (ORDER BY hired_on) AS next_hire_salary,       -- next row
       SUM(salary)  OVER (PARTITION BY department ORDER BY hired_on
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total,
       NTILE(4)     OVER (ORDER BY salary) AS quartile,
       FIRST_VALUE(name) OVER (PARTITION BY department ORDER BY salary DESC) AS top_earner
FROM employee;
```

A practical de-duplication idiom, which is the use I hit most often in real work:

```sql
-- Keep only the most recent record per employee
WITH ranked AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY employee_id ORDER BY updated_at DESC) AS rn
    FROM employee_snapshot
)
SELECT * FROM ranked WHERE rn = 1;
```

Note that you cannot reference a window function in a `WHERE` clause, because window functions are evaluated after `WHERE`. That is why these queries wrap the calculation in a CTE or subquery and filter on the outer level.

@@@ db-28 @@@

I would answer this as a process rather than a list of tricks, because the first step is always measurement.

**1. Find the actual slow queries.** From the monitoring side, that means the APM's slow-query view — Datadog Database Monitoring, CloudWatch Performance Insights for RDS — or the database's own tooling: MySQL's slow query log and `performance_schema`, PostgreSQL's `pg_stat_statements`. I want the queries with the worst total time, which is calls multiplied by mean latency, not just the single slowest execution.

**2. Read the execution plan.** `EXPLAIN ANALYZE` in PostgreSQL, `EXPLAIN` in MySQL. What I look for:

- A **full table scan** (`type: ALL`, `Seq Scan`) on a large table.
- **Rows examined** vastly exceeding rows returned.
- Whether the index I expected is being used, and the `key` chosen.
- `Using filesort` or `Using temporary` in MySQL, which mean an on-disk sort or temp table.
- Nested loop joins over large row counts where a hash join would be better.
- Estimated versus actual rows diverging badly, which points at stale statistics.

**3. Then apply the fix, in roughly this order of impact:**

**Indexing** — usually the biggest single win.

```sql
-- Index the columns in WHERE, JOIN and ORDER BY
CREATE INDEX idx_employee_dept_salary ON employee(department, salary);

-- Composite column order matters: leftmost prefix rule.
-- (department, salary) serves WHERE department = ? and WHERE department = ? AND salary > ?
-- but NOT WHERE salary > ? alone.

-- A covering index answers the query from the index alone, with no table lookup
CREATE INDEX idx_covering ON employee(department, salary, name);
```

**Rewrite the query.**
- Select only the columns you need; `SELECT *` prevents covering-index use and moves needless bytes.
- Avoid wrapping an indexed column in a function, which makes the index unusable: `WHERE YEAR(hired_on) = 2024` becomes `WHERE hired_on >= '2024-01-01' AND hired_on < '2025-01-01'`.
- Avoid a leading wildcard `LIKE '%text'`, which cannot use a B-tree index — that is a job for a full-text index.
- Replace a correlated subquery with a join or a window function.
- Prefer `EXISTS` over `IN` for large subqueries.
- Use `UNION ALL` instead of `UNION` when you do not need de-duplication, since `UNION` sorts.
- Use keyset pagination (`WHERE id > :lastId LIMIT 20`) instead of a deep `OFFSET 100000`, which has to count through all skipped rows.

**Fix the application-side patterns**, which in a Spring app is often the real culprit:
- **N+1 queries** — the single most common cause of a slow endpoint. Fix with `JOIN FETCH`, `@EntityGraph` or batch fetching.
- Add caching: Hibernate second-level cache, or Redis in front of read-heavy reference data.
- Batch inserts and updates rather than row-at-a-time.
- Check the connection pool — an exhausted HikariCP pool looks exactly like a slow database.

**Database and schema level:**
- `ANALYZE` to refresh statistics so the planner chooses correctly.
- Denormalise or add a materialised view for expensive aggregations.
- Partition very large tables by date or tenant.
- Move reporting to a read replica so analytics do not compete with transactional traffic.
- Right-size the instance and check for memory pressure, but only after the query itself is sound — scaling up to hide a missing index is expensive and temporary.

**4. Verify.** Re-run `EXPLAIN`, confirm the plan changed, and watch the metric in the dashboard afterwards. I would also mention adding an index concurrently (`CREATE INDEX CONCURRENTLY` in PostgreSQL, or an online DDL tool) so the migration does not lock a production table.

@@@ db-29 @@@

CAP is a theorem about distributed data stores. It says that in the presence of a network partition you can only guarantee two of these three:

- **C — Consistency** — every read sees the most recent write, or an error. (Note this is linearizability, not the C in ACID.)
- **A — Availability** — every request gets a non-error response, though possibly stale data.
- **P — Partition tolerance** — the system keeps working when messages between nodes are dropped or delayed.

```mermaid
flowchart TD
  P["Network partition happens (unavoidable in a distributed system)"] --> Choice{"You must choose"}
  Choice -->|"CP: refuse the request"| CP["Consistent but unavailable — return an error"]
  Choice -->|"AP: serve possibly stale data"| AP["Available but inconsistent — return old value"]
```

The practical framing that matters: **P is not optional**. In any system spanning a network, partitions will happen. So CAP is really a choice between C and A *during a partition*:

- **CP systems** refuse to answer rather than return possibly stale data. Choose this for money and inventory.
- **AP systems** answer with whatever they have. Choose this for feeds, catalogues and analytics, where a few seconds of staleness is harmless and downtime is not.

| Type | Examples |
| --- | --- |
| **CP** | MongoDB (default), HBase, Zookeeper, etcd, Redis in cluster mode |
| **AP** | Cassandra, DynamoDB (eventually consistent reads), CouchDB, Riak |
| **CA** | Only a single-node system, since it cannot experience a partition. Traditional single-instance RDBMS. |

**Follow-up: is MongoDB CP or AP?**

**CP by default.** A MongoDB replica set has one primary that accepts all writes. During a partition, the side without a majority cannot elect a primary, so it stops accepting writes and returns errors rather than diverging. Consistency is preserved, availability is sacrificed.

The nuance worth adding is that it is tunable, so the honest answer is "CP by default, and configurably closer to AP":

```javascript
// Stronger consistency: acknowledged by a majority, read from the primary
db.orders.insertOne(doc, { writeConcern: { w: "majority" } })
db.orders.find().readConcern("majority")

// More availability, weaker consistency: read from secondaries, which may lag
db.orders.find().readPref("secondaryPreferred")
```

Cassandra is the mirror image: AP by default, tunable toward consistency with quorum reads and writes. `R + W > N` gives you strong consistency on an AP-designed store.

**The extension I would mention:** PACELC refines CAP by asking what the system does when there is *no* partition — trade latency for consistency, or not. DynamoDB and Cassandra choose latency (EL); MongoDB and HBase choose consistency (EC). That is a more useful model day to day, because partitions are rare but the latency-consistency trade-off is constant.

@@@ db-30 @@@

The two locking types are **shared (read) locks** and **exclusive (write) locks**. That is the answer to the question as asked.

**Shared lock (S)** — taken for reading. Multiple transactions can hold a shared lock on the same row simultaneously, because concurrent reads do not conflict. It blocks writers.

**Exclusive lock (X)** — taken for writing (INSERT, UPDATE, DELETE). Only one transaction can hold it, and it blocks both readers and other writers.

The compatibility matrix is the whole idea:

| | Another S | Another X |
| --- | --- | --- |
| Holding S | Compatible | Blocked |
| Holding X | Blocked | Blocked |

```sql
-- Shared lock: others can read, nobody can write
SELECT * FROM employee WHERE id = 1 LOCK IN SHARE MODE;   -- MySQL
SELECT * FROM employee WHERE id = 1 FOR SHARE;            -- PostgreSQL

-- Exclusive lock: nobody else can read-lock or write
SELECT * FROM employee WHERE id = 1 FOR UPDATE;
```

The interviewer may instead mean **optimistic versus pessimistic** locking, which is the more commonly discussed pair in application code, so I would cover both.

**Pessimistic locking** assumes conflict is likely and locks the row up front, using a database lock:

```java
@Lock(LockModeType.PESSIMISTIC_WRITE)      // issues SELECT ... FOR UPDATE
@Query("SELECT a FROM Account a WHERE a.id = :id")
Account findByIdForUpdate(@Param("id") Long id);
```

**Optimistic locking** assumes conflict is rare, takes no lock, and detects collisions at write time using a version column:

```java
@Entity
public class Account {
    @Id private Long id;
    private BigDecimal balance;

    @Version
    private Long version;      // Hibernate increments and checks this
}
```

Hibernate then issues `UPDATE account SET balance = ?, version = 3 WHERE id = ? AND version = 2`. If another transaction already bumped the version, zero rows match and Hibernate throws `OptimisticLockException`, which the application catches and retries.

| | Pessimistic | Optimistic |
| --- | --- | --- |
| Mechanism | Database locks held for the transaction | Version column checked at update |
| Assumes | Conflicts are common | Conflicts are rare |
| Cost | Blocking, reduced concurrency, deadlock risk | Wasted work on retry |
| Best for | Short transactions on hot rows: inventory decrement, seat booking | Long or user-facing edits: a web form open for two minutes |

Other lock dimensions worth naming: **granularity** (row, page, table), **intent locks** used to coordinate granularity levels, and **gap** or **next-key locks** in InnoDB, which lock the range between index entries to prevent phantom reads under REPEATABLE READ. Deadlocks arise when two transactions take exclusive locks in opposite order, and the fix is the same as in Java — acquire in a consistent order and keep transactions short.
