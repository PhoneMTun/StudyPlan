@@@ dp-01 @@@

I frame this around patterns I actually touched in the project, not a textbook list.

**Singleton** — every Spring bean is a singleton by default, so the container manages one shared instance of each service and repository. I have also written one by hand for a config holder.

**Factory** — used to pick an implementation at runtime. In our notification service a `NotificationFactory` returns an email, SMS or push sender based on the user's preference, so the calling code has no `if/else` chain.

**Builder** — for objects with many optional fields. I used it for request and response DTOs, and Lombok's `@Builder` generates it. `RestTemplateBuilder` and `Stream.Builder` in the JDK are the same idea.

**Dependency Injection / Strategy** — injecting an interface and letting Spring supply the implementation is textbook strategy, and it is what makes the services unit testable with Mockito.

**Proxy** — Spring AOP creates proxies to apply `@Transactional` and `@Cacheable`. Understanding that is what explains why calling an annotated method from inside the same class does not trigger the aspect.

**Template Method** — `JdbcTemplate` and `RestTemplate` are named after it: the framework runs the fixed algorithm and calls back into your code for the varying part.

**API Gateway** and **Circuit Breaker** — architectural patterns in our microservices. Spring Cloud Gateway fronted the services and Resilience4j wrapped downstream calls.

**Observer** — event-driven messaging with RabbitMQ, and Spring's `ApplicationEventPublisher` for in-process events.

**DAO / Repository** — separating persistence from business logic, which Spring Data gives us directly.

If pressed for one to go deep on, I pick Singleton or Factory, since those are the two that always get the follow-up questions.

@@@ dp-02 @@@

Singleton is a creational pattern that guarantees a class has exactly one instance for the lifetime of the JVM, and provides a global access point to it.

It requires three things:

1. A `private` constructor, so nobody else can call `new`.
2. A `private static` field holding the single instance.
3. A `public static` accessor that returns it.

```java
public class ConfigManager {
    private static final ConfigManager INSTANCE = new ConfigManager();
    private final Properties properties = load();

    private ConfigManager() { }                     // nobody outside can instantiate

    public static ConfigManager getInstance() {     // the single access point
        return INSTANCE;
    }
}
```

**When it is appropriate:** a single shared resource where multiple instances would be wrong or wasteful — a connection pool, a cache, a logging facility, a configuration registry.

**JDK examples:** `Runtime.getRuntime()`, `Desktop.getDesktop()`, and the enum-based singletons in `java.time`.

**The criticisms**, which I would raise myself because it shows judgement:

- It is effectively global state, which makes dependencies invisible and hurts testability — you cannot easily substitute a mock.
- It can hide a violation of single responsibility, since the class manages both its lifecycle and its actual job.
- Getting thread safety right requires care (see the double-checked locking discussion).

**In Spring you rarely write one.** The default bean scope is singleton, so the container guarantees one instance per application context and injects it wherever needed — with all the testability benefits of dependency injection. One important distinction: the GoF singleton is one instance **per class loader**, whereas a Spring singleton is one instance **per application context**, so two contexts in the same JVM each get their own.

@@@ dp-03 @@@

There are five implementations worth knowing, from naive to best.

**1. Eager initialization** — the instance is created when the class loads.

```java
public class EagerSingleton {
    private static final EagerSingleton INSTANCE = new EagerSingleton();

    private EagerSingleton() { }

    public static EagerSingleton getInstance() { return INSTANCE; }
}
```
Thread safe for free, because class initialisation is guaranteed to happen once by the JVM. The downside is that the object is built even if it is never used, which matters if construction is expensive.

**2. Lazy initialization (not thread safe)** — created on first use.

```java
public class LazySingleton {
    private static LazySingleton instance;

    private LazySingleton() { }

    public static LazySingleton getInstance() {
        if (instance == null) {                 // two threads can both see null here
            instance = new LazySingleton();     // and both create an instance
        }
        return instance;
    }
}
```
This is the version interviewers want you to identify as broken under concurrency.

**3. Synchronized accessor** — correct but slow, because every call pays for the lock even after initialisation.

```java
public static synchronized LazySingleton getInstance() {
    if (instance == null) instance = new LazySingleton();
    return instance;
}
```

**4. Double-checked locking** — lazy, thread safe, and only locks on the first call. Note the `volatile`, which is mandatory.

```java
public class DclSingleton {
    private static volatile DclSingleton instance;   // volatile is essential

    private DclSingleton() { }

    public static DclSingleton getInstance() {
        if (instance == null) {                       // first check, no lock
            synchronized (DclSingleton.class) {
                if (instance == null) {               // second check, with lock
                    instance = new DclSingleton();
                }
            }
        }
        return instance;
    }
}
```
Without `volatile`, another thread can observe a non-null but partially constructed object, because the JVM is allowed to reorder the write to `instance` before the constructor finishes.

**5. Bill Pugh holder idiom** — the best lazy implementation, with no synchronisation at all.

```java
public class HolderSingleton {
    private HolderSingleton() { }

    private static class Holder {                     // not loaded until first referenced
        private static final HolderSingleton INSTANCE = new HolderSingleton();
    }

    public static HolderSingleton getInstance() {
        return Holder.INSTANCE;
    }
}
```
The nested class is only initialised when `getInstance()` first touches it, and the JVM's class initialisation lock makes that thread safe with zero runtime cost.

**Best overall: an enum**, because it also defeats reflection and serialization attacks.

```java
public enum EnumSingleton {
    INSTANCE;

    public void doWork() { }
}
```

@@@ dp-04 @@@

Not automatically — it depends entirely on the implementation, and there are two separate questions hiding here.

**Is the creation thread safe?** For eager initialization and the holder idiom, yes, because the JVM guarantees class initialisation happens once. For naive lazy initialization, **no**:

```java
public static LazySingleton getInstance() {
    if (instance == null) {              // Thread A and Thread B both see null
        instance = new LazySingleton();  // both construct — two "singletons" exist
    }
    return instance;
}
```

Both threads pass the null check before either assigns, so you get two instances and each thread keeps the one it created. With a connection pool or a cache, that is a real production bug.

**Is the singleton's state thread safe?** This is the part people miss. Even a perfectly created singleton is not safe to use concurrently if it holds mutable state, because by definition every thread shares it:

```java
public class CounterSingleton {
    private static final CounterSingleton INSTANCE = new CounterSingleton();
    private int count = 0;                 // shared mutable state

    public void increment() { count++; }   // race condition, regardless of how INSTANCE was created
}
```

So the complete answer is: singleton creation can be made thread safe, but the singleton's *state* must be made thread safe separately — by keeping it immutable, or using atomics and concurrent collections, or synchronising the methods.

This is exactly the same point as "is a Spring singleton bean thread safe?" The container guarantees one instance; it guarantees nothing about your fields. That is why Spring services should be stateless.

@@@ dp-05 @@@

**For eager initialization it is already thread safe** and needs nothing extra. The JVM specification guarantees that static initialisers run exactly once, under a class initialisation lock, before any thread can observe the class:

```java
public class EagerSingleton {
    private static final EagerSingleton INSTANCE = new EagerSingleton();  // JVM guarantees once
    private EagerSingleton() { }
    public static EagerSingleton getInstance() { return INSTANCE; }
}
```

**For lazy initialization there are three options**, in increasing order of quality.

*Option 1 — synchronize the accessor.* Correct but the lock is paid on every call forever, even though it is only needed once.

```java
public static synchronized LazySingleton getInstance() {
    if (instance == null) instance = new LazySingleton();
    return instance;
}
```

*Option 2 — double-checked locking with `volatile`.* Locks only during the first initialisation.

```java
private static volatile LazySingleton instance;

public static LazySingleton getInstance() {
    if (instance == null) {                          // fast path, unsynchronized
        synchronized (LazySingleton.class) {
            if (instance == null) {                  // re-check under the lock
                instance = new LazySingleton();
            }
        }
    }
    return instance;
}
```

The `volatile` is the detail that matters. `instance = new LazySingleton()` is not atomic — it allocates memory, runs the constructor, and assigns the reference. Without `volatile`, the JVM may reorder the assignment before the constructor completes, so a second thread taking the fast path sees a non-null reference to a half-built object. `volatile` forbids that reordering and guarantees visibility across threads.

*Option 3 — the Bill Pugh holder idiom.* Lazy, thread safe, and no synchronisation on any call. This is what I would write.

```java
private static class Holder {
    private static final LazySingleton INSTANCE = new LazySingleton();
}

public static LazySingleton getInstance() {
    return Holder.INSTANCE;      // Holder loads on first access; JVM makes that safe
}
```

And the summary I would end on: use an `enum` if you want laziness, thread safety, and protection from reflection and serialization all at once.

@@@ dp-06 @@@

There are three attacks that can produce a second instance, and each has a defence.

**1. Reflection** — the private constructor can be made accessible.

```java
Constructor<Singleton> constructor = Singleton.class.getDeclaredConstructor();
constructor.setAccessible(true);              // bypasses private
Singleton second = constructor.newInstance(); // a second instance
```

Defence: throw from the constructor if an instance already exists.

```java
private Singleton() {
    if (INSTANCE != null) {
        throw new IllegalStateException("Use getInstance()");
    }
}
```

**2. Serialization** — deserializing a serialised singleton creates a fresh object, because `readObject` does not go through the constructor.

Defence: implement `readResolve()`, which the deserialization machinery calls and whose return value replaces the newly created object.

```java
private Object readResolve() {
    return INSTANCE;      // discard the deserialized copy, return the real singleton
}
```

**3. Cloning** — if the class implements `Cloneable`, `clone()` produces a copy.

Defence: override `clone()` and refuse.

```java
@Override
protected Object clone() throws CloneNotSupportedException {
    throw new CloneNotSupportedException("Singleton cannot be cloned");
    // or: return INSTANCE;
}
```

Putting all three together:

```java
public class Singleton implements Serializable, Cloneable {
    private static final Singleton INSTANCE = new Singleton();

    private Singleton() {
        if (INSTANCE != null) throw new IllegalStateException("Use getInstance()");
    }

    public static Singleton getInstance() { return INSTANCE; }

    private Object readResolve() { return INSTANCE; }

    @Override
    protected Object clone() throws CloneNotSupportedException {
        throw new CloneNotSupportedException();
    }
}
```

**The better answer: use an enum.** The JVM handles all three cases for you — reflection on an enum constructor throws `IllegalArgumentException`, enums have built-in serialization that resolves to the existing constant, and enums are not cloneable.

```java
public enum Singleton {
    INSTANCE;
    public void doWork() { }
}
```

Joshua Bloch makes exactly this argument in *Effective Java*: a single-element enum is the best way to implement a singleton.

@@@ dp-07 @@@

The Factory pattern moves object creation into a dedicated method or class, so the caller asks for *what* it needs and never knows *which* concrete class it gets.

**Why use it:**

- **Decoupling** — callers depend on an interface, not on concrete implementations, which is Dependency Inversion in practice.
- **Removes conditional sprawl** — the `if/else` or `switch` on type lives in one place instead of being duplicated at every call site.
- **Open/Closed** — adding a new type means adding a class and one factory entry, not editing existing business logic.
- **Encapsulates construction** — if creating an object needs validation, config lookups or several collaborators, the factory hides that.

**How I used it.** Our notification service had to send emails, SMS messages and push notifications depending on the user's saved preference. Without a factory, that choice would be duplicated in every service that sends notifications:

```java
// The problem: this switch would be copy-pasted everywhere
if (preference == EMAIL) { new EmailSender().send(...); }
else if (preference == SMS) { new SmsSender().send(...); }
```

With Spring, the cleanest version injects all implementations and lets the factory index them, so adding a channel requires no change to the factory at all:

```java
public interface NotificationSender {
    Channel channel();                        // each implementation declares its own key
    void send(Notification notification);
}

@Component
class EmailSender implements NotificationSender {
    public Channel channel() { return Channel.EMAIL; }
    public void send(Notification notification) { /* SES call */ }
}

@Component
public class NotificationFactory {
    private final Map<Channel, NotificationSender> senders;

    // Spring injects every NotificationSender bean it finds
    public NotificationFactory(List<NotificationSender> discovered) {
        this.senders = discovered.stream()
                .collect(Collectors.toMap(NotificationSender::channel, Function.identity()));
    }

    public NotificationSender forChannel(Channel channel) {
        NotificationSender sender = senders.get(channel);
        if (sender == null) throw new IllegalArgumentException("Unsupported channel: " + channel);
        return sender;
    }
}

// Calling code knows nothing about implementations
notificationFactory.forChannel(user.preferredChannel()).send(notification);
```

That is the answer I would give, because it shows both the pattern and how it interacts with the framework. Adding a Slack channel is a new `@Component` and nothing else — no existing file changes.

**JDK examples** to cite: `Calendar.getInstance()`, `NumberFormat.getInstance()`, `DriverManager.getConnection()`, and `List.of()`.

@@@ dp-08 @@@

A complete Factory Method example. The pattern has four participants: a product interface, concrete products, a factory, and the client.

```java
// 1. Product interface — what the client depends on
public interface PaymentProcessor {
    PaymentResult charge(BigDecimal amount, String accountRef);
}

// 2. Concrete products
public class CreditCardProcessor implements PaymentProcessor {
    @Override
    public PaymentResult charge(BigDecimal amount, String accountRef) {
        // call the card gateway
        return PaymentResult.approved("card-" + accountRef, amount);
    }
}

public class PayPalProcessor implements PaymentProcessor {
    @Override
    public PaymentResult charge(BigDecimal amount, String accountRef) {
        return PaymentResult.approved("pp-" + accountRef, amount);
    }
}

public class BankTransferProcessor implements PaymentProcessor {
    @Override
    public PaymentResult charge(BigDecimal amount, String accountRef) {
        return PaymentResult.pending("ach-" + accountRef, amount);
    }
}

// 3. The factory — the only place that knows the concrete types
public class PaymentProcessorFactory {

    public static PaymentProcessor create(PaymentMethod method) {
        return switch (method) {
            case CREDIT_CARD   -> new CreditCardProcessor();
            case PAYPAL        -> new PayPalProcessor();
            case BANK_TRANSFER -> new BankTransferProcessor();
        };
    }
}

// 4. Client — depends only on the interface
public class CheckoutService {

    public PaymentResult checkout(Order order) {
        PaymentProcessor processor = PaymentProcessorFactory.create(order.paymentMethod());
        return processor.charge(order.total(), order.accountRef());   // no idea which class this is
    }
}
```

A registry-based variant avoids editing the switch when a type is added, which is closer to Open/Closed:

```java
public class PaymentProcessorFactory {
    private static final Map<PaymentMethod, Supplier<PaymentProcessor>> REGISTRY =
            new EnumMap<>(Map.of(
                PaymentMethod.CREDIT_CARD, CreditCardProcessor::new,
                PaymentMethod.PAYPAL, PayPalProcessor::new,
                PaymentMethod.BANK_TRANSFER, BankTransferProcessor::new));

    public static void register(PaymentMethod method, Supplier<PaymentProcessor> supplier) {
        REGISTRY.put(method, supplier);
    }

    public static PaymentProcessor create(PaymentMethod method) {
        return Optional.ofNullable(REGISTRY.get(method))
                .orElseThrow(() -> new IllegalArgumentException("Unsupported: " + method))
                .get();
    }
}
```

In Spring I would inject `List<PaymentProcessor>` and build the map from the beans, so the container does the discovery.

@@@ dp-09 @@@

Both hide construction behind an abstraction. The difference is the level: a Factory produces **one product**, an Abstract Factory produces a **family of related products** that must be used together.

| | Factory Method | Abstract Factory |
| --- | --- | --- |
| Creates | One product type | A family of related products |
| Structure | One factory, many products | A factory *interface* with several implementations |
| Level of indirection | One | Two — a factory of factories |
| Selection | Pick a product | Pick a whole family, then get products from it |
| Grows by | Adding a product class | Adding a factory implementation |

**Factory Method** — one decision, one object:

```java
PaymentProcessor processor = PaymentProcessorFactory.create(PaymentMethod.PAYPAL);
```

**Abstract Factory** — the classic case is cross-database support, where the connection, the dialect and the query builder must all come from the same vendor. Mixing a MySQL connection with an Oracle dialect is a bug, and the abstract factory makes that combination impossible to express:

```java
// A family of products
public interface Connection { }
public interface Dialect { }
public interface QueryBuilder { }

// The abstract factory: creates a consistent family
public interface DatabaseFactory {
    Connection createConnection();
    Dialect createDialect();
    QueryBuilder createQueryBuilder();
}

public class MySqlFactory implements DatabaseFactory {
    public Connection createConnection()     { return new MySqlConnection(); }
    public Dialect createDialect()            { return new MySqlDialect(); }
    public QueryBuilder createQueryBuilder()  { return new MySqlQueryBuilder(); }
}

public class OracleFactory implements DatabaseFactory {
    public Connection createConnection()     { return new OracleConnection(); }
    public Dialect createDialect()            { return new OracleDialect(); }
    public QueryBuilder createQueryBuilder()  { return new OracleQueryBuilder(); }
}

// Client picks the family once; everything after that is guaranteed consistent
public class Repository {
    private final Connection connection;
    private final Dialect dialect;

    public Repository(DatabaseFactory factory) {
        this.connection = factory.createConnection();
        this.dialect = factory.createDialect();     // cannot accidentally be Oracle
    }
}
```

The trade-off: an Abstract Factory makes it easy to add a new *family* (write one more factory) but hard to add a new *product* to the family (every factory implementation must change).

JDK example: `DocumentBuilderFactory` and `TransformerFactory` in the XML APIs, and `Connection` in JDBC, which acts as a factory for `Statement`, `PreparedStatement` and `CallableStatement`.

@@@ dp-10 @@@

Builder constructs a complex object step by step. It solves the "telescoping constructor" problem — a class with many optional fields where you would otherwise need a dozen overloads and callers would pass a confusing row of arguments.

```java
public class Employee {
    private final String firstName;      // required
    private final String lastName;       // required
    private final String email;          // optional
    private final String department;     // optional
    private final BigDecimal salary;     // optional
    private final LocalDate hiredOn;     // optional

    // Private: the builder is the only way in
    private Employee(Builder builder) {
        this.firstName = builder.firstName;
        this.lastName = builder.lastName;
        this.email = builder.email;
        this.department = builder.department;
        this.salary = builder.salary;
        this.hiredOn = builder.hiredOn;
    }

    public static Builder builder(String firstName, String lastName) {
        return new Builder(firstName, lastName);      // required fields in the entry point
    }

    public static class Builder {
        private final String firstName;
        private final String lastName;
        private String email;
        private String department;
        private BigDecimal salary;
        private LocalDate hiredOn = LocalDate.now();  // sensible default

        private Builder(String firstName, String lastName) {
            this.firstName = Objects.requireNonNull(firstName);
            this.lastName = Objects.requireNonNull(lastName);
        }

        public Builder email(String email)            { this.email = email; return this; }
        public Builder department(String department)  { this.department = department; return this; }
        public Builder salary(BigDecimal salary)      { this.salary = salary; return this; }
        public Builder hiredOn(LocalDate hiredOn)     { this.hiredOn = hiredOn; return this; }

        public Employee build() {
            if (salary != null && salary.signum() < 0) {    // validate the whole object here
                throw new IllegalArgumentException("salary cannot be negative");
            }
            return new Employee(this);
        }
    }
}
```

Usage reads as self-documenting, and only sets what it needs:

```java
Employee employee = Employee.builder("Ada", "Lovelace")
        .email("ada@example.com")
        .department("Engineering")
        .salary(new BigDecimal("120000"))
        .build();
```

Each setter returning `this` is what enables the chaining — that is method chaining, or a fluent interface.

The benefits I would list: no argument-order mistakes, optional parameters without constructor explosion, the object can be immutable because everything is set before construction, and `build()` gives one place to validate cross-field invariants.

In practice **Lombok generates all of this**:

```java
@Builder
@Getter
public class Employee {
    private String firstName;
    private String lastName;
    private String email;
}
```

JDK and framework examples worth citing: `StringBuilder`, `Stream.Builder`, `Calendar.Builder`, `HttpRequest.newBuilder()`, and Spring's `RestTemplateBuilder` and `UriComponentsBuilder`.

@@@ dp-11 @@@

An API Gateway is a single entry point that sits in front of all your microservices. Clients talk only to the gateway, and it routes each request to the right service.

```mermaid
flowchart LR
  Web["Web app"] --> GW["API Gateway"]
  Mobile["Mobile app"] --> GW
  GW -->|"/api/employees/**"| Emp["Employee Service"]
  GW -->|"/api/orders/**"| Ord["Order Service"]
  GW -->|"/api/payments/**"| Pay["Payment Service"]
  GW --> Auth["Auth Service: validate JWT"]
  Emp --> Reg["Service Registry / Eureka"]
  Ord --> Reg
  Pay --> Reg
  GW --> Reg
```

**The problem it solves.** Without a gateway, every client has to know the address of every service, handle authentication against each one, and make several round trips to compose a screen. Cross-cutting concerns get duplicated in every service.

**What the gateway takes on:**

- **Routing** — path or host based, to the correct service instance.
- **Authentication and authorisation** — validate the JWT once at the edge, so downstream services can trust the request. This is exactly where I put token validation.
- **Rate limiting and throttling** — protect services from abuse.
- **Load balancing** — with a service registry like Eureka, distribute across healthy instances.
- **SSL termination** — one place to manage certificates.
- **Request and response transformation**, plus **aggregation** of several service calls into one client response.
- **Logging, correlation ids and metrics** — a natural place to stamp a trace id that flows through every downstream call.
- **Circuit breaking** — fail fast when a service is unhealthy.

**Implementations:** Spring Cloud Gateway (what I would use in a Spring stack, reactive and non-blocking), Netflix Zuul (older, blocking), AWS API Gateway, Kong, and NGINX.

A minimal Spring Cloud Gateway route:

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: employee-service
          uri: lb://employee-service        # lb: = load balanced via the registry
          predicates:
            - Path=/api/employees/**
          filters:
            - StripPrefix=1
            - name: CircuitBreaker
              args:
                name: employeeCircuitBreaker
                fallbackUri: forward:/fallback/employees
```

**Trade-offs to acknowledge:** the gateway is one more hop (added latency) and a potential single point of failure, so it must be deployed with multiple replicas behind a load balancer. It can also become a bottleneck for team autonomy if every route change needs a gateway deployment.

**Is it necessary?** For two or three services, no. Once you have many services plus multiple client types, the duplicated auth and routing logic makes it worth it.

@@@ dp-12 @@@

A circuit breaker wraps a remote call and stops making it when the dependency is clearly failing. Instead of every request waiting for a timeout, the breaker fails fast and returns a fallback, which prevents one sick service from exhausting the caller's threads and cascading through the system.

It works exactly like an electrical breaker, with three states:

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: failure rate exceeds threshold
  Open --> HalfOpen: after waitDurationInOpenState
  HalfOpen --> Closed: trial calls succeed
  HalfOpen --> Open: trial calls still failing
  Closed --> Closed: calls pass through normally
  Open --> Open: calls rejected immediately, fallback returned
```

| State | Behaviour |
| --- | --- |
| **CLOSED** | Normal. Requests pass through; failures are counted. |
| **OPEN** | Tripped. Requests are rejected immediately without touching the dependency, and the fallback runs. |
| **HALF_OPEN** | After a wait period, a limited number of trial requests are allowed. Success closes the breaker; failure opens it again. |

Resilience4j with Spring Boot, which is the current standard now that Hystrix is in maintenance:

```java
@Service
public class InventoryClient {

    @CircuitBreaker(name = "inventory", fallbackMethod = "fallbackStock")
    @Retry(name = "inventory")
    @TimeLimiter(name = "inventory")
    public CompletableFuture<StockLevel> getStock(String sku) {
        return CompletableFuture.supplyAsync(() ->
                restTemplate.getForObject("/inventory/" + sku, StockLevel.class));
    }

    // Signature must match, plus the Throwable parameter
    private CompletableFuture<StockLevel> fallbackStock(String sku, Throwable error) {
        log.warn("inventory unavailable for {}, serving cached value", sku, error);
        return CompletableFuture.completedFuture(StockLevel.unknown(sku));
    }
}
```

```yaml
resilience4j:
  circuitbreaker:
    instances:
      inventory:
        slidingWindowSize: 20
        failureRateThreshold: 50          # trip at 50% failures
        waitDurationInOpenState: 30s      # then try again
        permittedNumberOfCallsInHalfOpenState: 3
        slowCallDurationThreshold: 2s     # slow calls count as failures too
```

**Why it matters — the cascading failure story.** Suppose the payment service starts taking 30 seconds instead of 200 ms. Every order-service thread waiting on it is blocked. The order service's thread pool fills, so it stops answering unrelated requests, and the gateway then backs up behind the order service. One slow service takes down the whole chain. The breaker cuts that at the source: after the failure threshold, payment calls return instantly with a fallback, and the order service keeps serving everything else.

The related patterns I would mention alongside it are bulkhead (isolate thread pools per dependency), retry with exponential backoff and jitter, and timeouts — a circuit breaker without a timeout is much less useful.

@@@ dp-13 @@@

Proxy provides a stand-in object with the same interface as the real one, controlling access to it. The client cannot tell the difference, which lets the proxy add behaviour before or after delegating.

```mermaid
flowchart LR
  Client --> Interface["Subject interface"]
  Interface --> Proxy
  Proxy -->|"delegates when appropriate"| Real["RealSubject"]
  Proxy --> Extra["adds: lazy loading, access check, caching, logging"]
```

The four common kinds:

- **Virtual proxy** — defers creating an expensive object until it is actually needed. This is Hibernate lazy loading.
- **Protection proxy** — enforces access control before delegating.
- **Remote proxy** — represents an object in another process or machine; the proxy handles the network call. This is how RMI and Feign clients work.
- **Caching proxy** — returns a stored result instead of calling through.

A virtual proxy, hand written:

```java
public interface Image {
    void display();
}

public class RealImage implements Image {
    private final String filename;

    public RealImage(String filename) {
        this.filename = filename;
        loadFromDisk();                       // expensive, happens in the constructor
    }

    private void loadFromDisk() { System.out.println("loading " + filename); }

    @Override
    public void display() { System.out.println("displaying " + filename); }
}

public class ImageProxy implements Image {
    private final String filename;
    private RealImage delegate;               // not created yet

    public ImageProxy(String filename) { this.filename = filename; }

    @Override
    public void display() {
        if (delegate == null) {
            delegate = new RealImage(filename);   // load on first actual use
        }
        delegate.display();
    }
}

Image image = new ImageProxy("large.png");   // nothing loaded
image.display();                              // now it loads and displays
```

**Where this matters in Spring**, which is the answer that earns credit:

Spring AOP is built on proxies. When you annotate a method with `@Transactional`, `@Cacheable`, `@Async` or `@PreAuthorize`, Spring does not modify your class — it wraps the bean in a proxy (a JDK dynamic proxy if the bean implements an interface, otherwise a CGLIB subclass). The proxy opens the transaction, calls your method, then commits or rolls back.

That explains a bug people hit constantly:

```java
@Service
public class OrderService {

    public void process(Order order) {
        save(order);          // self-invocation: bypasses the proxy, so NO transaction
    }

    @Transactional
    public void save(Order order) { ... }
}
```

Because the internal call goes directly to `this.save(...)` rather than through the proxy, the annotation has no effect. The same reasoning explains why `@Transactional` on a `private` or `final` method does not work.

Hibernate uses the same idea: `session.load(Employee.class, id)` returns a proxy, and the SQL only fires when you touch a property — which is also the origin of `LazyInitializationException` when the session has already closed.

**Proxy versus similar patterns:** Proxy controls *access* to the same interface; Decorator *adds behaviour* to it; Adapter *changes* the interface; Facade *simplifies* a subsystem.

@@@ dp-14 @@@

Observer defines a one-to-many dependency: when the subject's state changes, all registered observers are notified automatically. It is the foundation of event-driven design.

```mermaid
flowchart LR
  Subject["Subject / Publisher"] -->|"notify()"| O1["Observer: EmailService"]
  Subject -->|"notify()"| O2["Observer: AuditService"]
  Subject -->|"notify()"| O3["Observer: InventoryService"]
  O1 -.->|"subscribe / unsubscribe"| Subject
```

Hand written:

```java
public interface OrderObserver {
    void onOrderPlaced(Order order);
}

public class OrderService {
    private final List<OrderObserver> observers = new CopyOnWriteArrayList<>();  // safe for concurrent notify

    public void subscribe(OrderObserver observer)   { observers.add(observer); }
    public void unsubscribe(OrderObserver observer) { observers.remove(observer); }

    public void placeOrder(Order order) {
        repository.save(order);
        observers.forEach(observer -> observer.onOrderPlaced(order));   // notify all
    }
}

// Adding a new reaction requires no change to OrderService
public class EmailNotifier implements OrderObserver {
    public void onOrderPlaced(Order order) { emailService.sendConfirmation(order); }
}

public class InventoryUpdater implements OrderObserver {
    public void onOrderPlaced(Order order) { inventoryService.reserve(order.items()); }
}
```

**In Spring** you get this without writing the plumbing, using the application event mechanism:

```java
public record OrderPlacedEvent(Long orderId, BigDecimal total) { }

@Service
public class OrderService {
    private final ApplicationEventPublisher publisher;

    @Transactional
    public void placeOrder(Order order) {
        repository.save(order);
        publisher.publishEvent(new OrderPlacedEvent(order.getId(), order.getTotal()));
    }
}

@Component
public class EmailListener {
    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)   // only if the tx committed
    public void on(OrderPlacedEvent event) {
        emailService.sendConfirmation(event.orderId());
    }
}
```

The `AFTER_COMMIT` phase is a detail worth mentioning: it prevents sending a confirmation email for an order whose transaction later rolled back.

**Other examples:** Java's `PropertyChangeListener` and every Swing/Android UI listener, RxJS `Observable`/`Subscriber` in Angular, and at the architecture level, publish-subscribe messaging with RabbitMQ fanout exchanges or Kafka topics — the same pattern across a network boundary.

**Benefits:** loose coupling (the subject knows only the interface), and Open/Closed — new observers require no change to the subject.

**Drawbacks:** notification order is not guaranteed, a slow synchronous observer blocks the publisher (hence `@Async`), memory leaks if observers never unsubscribe, and debugging is harder because control flow is indirect.

@@@ dp-15 @@@

Chain of Responsibility passes a request along a chain of handlers. Each handler decides whether to handle it, pass it on, or both. The sender does not know which handler will deal with it.

```mermaid
flowchart LR
  Request --> H1["AuthenticationHandler"]
  H1 -->|"pass"| H2["ValidationHandler"]
  H2 -->|"pass"| H3["RateLimitHandler"]
  H3 -->|"pass"| H4["BusinessHandler"]
  H1 -->|"reject"| Reject1["401 response"]
  H2 -->|"reject"| Reject2["400 response"]
```

```java
public abstract class RequestHandler {
    private RequestHandler next;

    public RequestHandler linkTo(RequestHandler next) {
        this.next = next;
        return next;                       // enables fluent chaining
    }

    public final void handle(Request request) {
        if (!process(request)) return;      // this handler stopped the chain
        if (next != null) next.handle(request);
    }

    protected abstract boolean process(Request request);   // true = keep going
}

public class AuthenticationHandler extends RequestHandler {
    @Override
    protected boolean process(Request request) {
        if (request.token() == null) {
            request.reject(401, "missing token");
            return false;                    // stop the chain
        }
        return true;
    }
}

public class ValidationHandler extends RequestHandler {
    @Override
    protected boolean process(Request request) {
        if (request.body().isBlank()) {
            request.reject(400, "empty body");
            return false;
        }
        return true;
    }
}
```

Assembling and using it:

```java
RequestHandler chain = new AuthenticationHandler();
chain.linkTo(new ValidationHandler())
     .linkTo(new RateLimitHandler())
     .linkTo(new BusinessHandler());

chain.handle(request);      // the caller has no idea how many handlers exist
```

**Where you have already seen it:**

- **Servlet filters and Spring Security's filter chain.** This is the canonical example, and worth naming because it connects to the JWT question: `JwtAuthenticationFilter` sits in the chain, and calling `chain.doFilter(request, response)` is exactly "pass to the next handler".

```java
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String token = extractToken(request);
        if (token != null && jwtService.isValid(token)) {
            SecurityContextHolder.getContext().setAuthentication(buildAuth(token));
        }
        chain.doFilter(request, response);    // hand off to the next filter
    }
}
```

- **Spring MVC `HandlerInterceptor`**, and Angular's HTTP interceptors, which are the same idea on the client.
- **Exception handling in Java**, conceptually: the JVM walks up the stack looking for a handler that matches.
- **Logging frameworks**, where a record passes through appenders and level filters.
- **AWS WAF rules and middleware pipelines** in general.

**Benefits:** each handler has a single responsibility, the chain can be reordered or extended at runtime, and the sender is decoupled from the handlers.

**Drawbacks:** no guarantee a request is handled at all if no handler claims it, and debugging a long chain can be tedious.
