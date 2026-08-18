@@@ sp-01 @@@

Spring Framework is the core dependency injection and infrastructure library. Spring Boot is an opinionated layer **on top of** Spring that removes the configuration work — it is not a replacement or a competitor.

| | Spring Framework | Spring Boot |
| --- | --- | --- |
| Configuration | Manual: XML or `@Configuration` classes for everything | **Autoconfiguration** based on the classpath |
| Dependencies | Pick and version each one yourself | **Starter POMs** with curated, compatible versions |
| Server | Deploy a WAR to external Tomcat/JBoss | **Embedded** Tomcat/Jetty/Undertow, runs as a JAR |
| Boilerplate | High — dispatcher servlet, view resolver, data source, transaction manager | Almost none |
| Production features | Add them yourself | Actuator: health, metrics, info endpoints |
| Getting started | Considerable setup | `main()` method and one annotation |

What Boot actually adds is four things:

**1. Autoconfiguration.** `@EnableAutoConfiguration` inspects the classpath and configures beans conditionally. If `spring-webmvc` and Tomcat are present, it configures a `DispatcherServlet` and an embedded server. If an H2 driver is present and no `DataSource` bean is defined, it configures an in-memory one. It is all driven by `@ConditionalOnClass` and `@ConditionalOnMissingBean`, which is why defining your own bean silently overrides the default.

**2. Starter dependencies.** One dependency pulls a coherent set:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-web</artifactId>
    <!-- brings spring-webmvc, jackson, validation, embedded Tomcat, with versions managed -->
</dependency>
```

**3. Embedded server and executable JAR.** `java -jar app.jar` runs the application, which is what makes containerising it trivial and is a large part of why Boot fits microservices.

**4. Actuator** for production readiness: `/actuator/health` for Kubernetes and ELB health checks, `/actuator/metrics` and `/actuator/prometheus` for monitoring.

The contrast in code is stark. Traditional Spring MVC needed a `web.xml`, a dispatcher servlet configuration, a view resolver, a component scan declaration and a data source bean. Spring Boot is:

```java
@SpringBootApplication
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }
}
```

The one-line summary I would give: Spring Boot is Spring with convention over configuration, an embedded server, and production tooling — you still write Spring, you just stop writing the setup.

@@@ sp-02 @@@

**Dependency injection** is a form of Inversion of Control where an object receives its dependencies from outside rather than creating them itself.

```java
// Without DI: the service creates its own dependency, so they are welded together
public class EmployeeService {
    private final EmployeeRepository repository = new JpaEmployeeRepository();  // hard coded
}

// With DI: the dependency is handed in
@Service
public class EmployeeService {
    private final EmployeeRepository repository;

    public EmployeeService(EmployeeRepository repository) {   // Spring supplies it
        this.repository = repository;
    }
}
```

**Why we need it:**

1. **Loose coupling** — the service depends on the `EmployeeRepository` interface, not a concrete class, so the implementation can change without touching the service. This is the Dependency Inversion principle in practice.
2. **Testability** — this is the most concrete benefit. With DI I can pass a mock:

```java
@ExtendWith(MockitoExtension.class)
class EmployeeServiceTest {
    @Mock  EmployeeRepository repository;
    @InjectMocks EmployeeService service;      // no database needed
}
```
Without DI, the service builds its own repository and you cannot substitute it, so a "unit" test needs a real database.

3. **Single instance management** — the container creates one repository and shares it, instead of every collaborator building its own.
4. **Lifecycle and cross-cutting concerns** — because the container creates the object, it can wrap it in a proxy to add transactions, caching and security.
5. **Configuration by environment** — inject a different implementation per profile without changing code.

**How the IoC container works:**

```mermaid
flowchart TD
  Start["SpringApplication.run()"] --> Scan["Component scan: find @Component, @Service, @Repository, @Controller"]
  Scan --> Defs["Build BeanDefinitions: class, scope, dependencies, init/destroy methods"]
  Defs --> Config["Process @Configuration classes and @Bean methods"]
  Config --> BFPP["BeanFactoryPostProcessors run: resolve @Value placeholders"]
  BFPP --> Instantiate["Instantiate beans: call the constructor, resolving constructor args first"]
  Instantiate --> Populate["Inject fields and setters (@Autowired)"]
  Populate --> Aware["Call *Aware interfaces"]
  Aware --> BPPBefore["BeanPostProcessor.postProcessBeforeInitialization"]
  BPPBefore --> Init["@PostConstruct, InitializingBean.afterPropertiesSet, init-method"]
  Init --> BPPAfter["postProcessAfterInitialization: AOP proxies created HERE"]
  BPPAfter --> Ready["Bean ready in the singleton registry"]
  Ready --> Destroy["On shutdown: @PreDestroy, DisposableBean.destroy"]
```

Concretely: the container scans for annotated classes, builds a `BeanDefinition` for each (a recipe holding the class, scope and dependencies), then instantiates them in dependency order, resolving each dependency by type and injecting it. Singletons are created eagerly at startup and cached in the singleton registry, which is why a missing dependency fails fast at boot rather than at first request.

The two container interfaces are `BeanFactory` (the basic contract) and `ApplicationContext` (which extends it and adds events, internationalisation and annotation support). Spring Boot uses an `ApplicationContext`.

The step to highlight, because it explains a lot of Spring behaviour, is `postProcessAfterInitialization`: that is where AOP proxies are created, which is why `@Transactional` and `@Cacheable` work on beans injected elsewhere but not on self-invocations within the same class.

@@@ sp-03 @@@

There are three injection styles: constructor, setter and field.

**1. Constructor injection — what I use.**

```java
@Service
public class EmployeeService {
    private final EmployeeRepository repository;      // can be final
    private final NotificationClient notifications;

    // @Autowired is optional since Spring 4.3 when there is exactly one constructor
    public EmployeeService(EmployeeRepository repository, NotificationClient notifications) {
        this.repository = repository;
        this.notifications = notifications;
    }
}
```

With Lombok that collapses to:

```java
@Service
@RequiredArgsConstructor        // generates a constructor for all final fields
public class EmployeeService {
    private final EmployeeRepository repository;
}
```

**2. Setter injection** — for genuinely optional dependencies.

```java
@Service
public class EmployeeService {
    private AuditClient audit;

    @Autowired(required = false)      // optional
    public void setAudit(AuditClient audit) { this.audit = audit; }
}
```

**3. Field injection** — concise but the worst option.

```java
@Service
public class EmployeeService {
    @Autowired
    private EmployeeRepository repository;    // cannot be final, invisible dependency
}
```

**Follow-up: setter versus constructor injection?**

| | Constructor | Setter |
| --- | --- | --- |
| Dependency is | **Mandatory** | Optional |
| Immutability | `final` fields possible | Fields must be mutable |
| Object always fully initialised | **Yes** | No — can exist half-configured |
| Circular dependencies | Fails fast at startup | Tolerated (Spring resolves them) |
| Reinjection later | No | Yes |
| Testability | Trivial — just call the constructor | Must remember every setter |
| Recommended by Spring | **Yes** | For optional dependencies only |

Constructor injection is preferred for four reasons: the object can never exist in a partially built state; the fields can be `final` so they are immutable and thread safe; a unit test can construct the object with `new` and no Spring at all; and a constructor with eight parameters is an honest, visible signal that the class does too much, whereas field injection hides that.

Field injection specifically hurts because you cannot instantiate the class outside a container — `new EmployeeService()` compiles and then NPEs — and the dependencies are invisible in the public API.

**Follow-up: how to make setter injection mandatory?**

Four ways:

```java
// 1. @Autowired defaults to required = true — the context fails to start if no bean matches
@Autowired
public void setRepository(EmployeeRepository repository) { this.repository = repository; }

// 2. @Required (deprecated as of Spring 5.1, but the classic textbook answer)
@Required
public void setRepository(EmployeeRepository repository) { this.repository = repository; }

// 3. Validate after the container has finished wiring
@PostConstruct
public void validate() {
    Objects.requireNonNull(repository, "repository must be injected");
}

// 4. Implement InitializingBean and assert there
@Override
public void afterPropertiesSet() {
    Assert.notNull(repository, "repository is required");
}
```

The honest answer is that if a dependency is mandatory, express it in the constructor — that is what a constructor is for. Forcing a setter to be mandatory is working against the design.

@@@ sp-04 @@@

There are three approaches, and modern Spring Boot uses the first two.

**1. Annotation-based with a component scan** — stereotype annotations on your own classes, discovered automatically.

```java
@Component      // generic
@Service        // business logic layer
@Repository     // persistence layer
@Controller     // web layer
@RestController // web layer, REST
public class EmployeeService { }
```

`@SpringBootApplication` implies `@ComponentScan` of its own package and everything below it, which is why the main class belongs in the root package.

**2. Java configuration with `@Bean`** — a factory method whose return value becomes a bean. This is how you register classes you do not own, since you cannot annotate a third-party class.

```java
@Configuration
public class AppConfig {

    @Bean
    public RestTemplate restTemplate(RestTemplateBuilder builder) {
        return builder
                .setConnectTimeout(Duration.ofSeconds(2))
                .setReadTimeout(Duration.ofSeconds(5))
                .build();
    }

    @Bean(name = "auditExecutor", initMethod = "start", destroyMethod = "shutdown")
    public TaskExecutor auditExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(4);
        return executor;
    }

    @Bean
    @ConditionalOnMissingBean          // only if the application has not defined its own
    @Profile("!test")                   // not in the test profile
    public CacheManager cacheManager() {
        return new CaffeineCacheManager();
    }
}
```

The bean name defaults to the method name, and dependencies are supplied as method parameters.

**3. XML configuration** — legacy, but worth knowing it exists.

```xml
<bean id="employeeService" class="com.example.EmployeeService">
    <constructor-arg ref="employeeRepository"/>
</bean>
```

| Approach | Use for |
| --- | --- |
| Stereotype annotations | Your own application classes — the default |
| `@Bean` in `@Configuration` | Third-party classes, or beans needing construction logic |
| XML | Legacy applications only |

Useful modifiers worth mentioning: `@Primary` to break a tie when several candidates match, `@Qualifier` to select by name, `@Profile` for environment-specific beans, `@Lazy` to defer creation until first use, `@Scope` to change from singleton, and `@ConfigurationProperties` to bind a whole block of `application.yml` onto a typed bean.

@@@ sp-05 @@@

Both are IoC containers. `ApplicationContext` **extends** `BeanFactory` and adds the enterprise features, which is why it is what you actually use.

| | BeanFactory | ApplicationContext |
| --- | --- | --- |
| Bean instantiation | **Lazy** — on first `getBean()` | **Eager** for singletons, at startup |
| Annotation support (`@Autowired`, `@Value`) | Needs manual post-processor registration | Built in |
| `BeanPostProcessor` / `BeanFactoryPostProcessor` | Must be registered manually | Detected and registered automatically |
| Event publishing | No | Yes — `ApplicationEventPublisher` |
| Internationalisation (`MessageSource`) | No | Yes |
| Resource loading | Basic | `ResourceLoader` with classpath, file and URL prefixes |
| AOP / declarative transactions | Manual wiring | Automatic |
| Environment and profiles | No | Yes |
| Memory footprint | Smaller | Larger |
| Used in | Almost never directly | **Everything** — Spring Boot uses this |

```java
// BeanFactory: nothing is created until you ask
BeanFactory factory = new XmlBeanFactory(new ClassPathResource("beans.xml"));
EmployeeService service = factory.getBean(EmployeeService.class);   // created here

// ApplicationContext: singletons created during refresh()
ApplicationContext context = new AnnotationConfigApplicationContext(AppConfig.class);
```

The eager-versus-lazy difference has a practical consequence worth stating: because `ApplicationContext` instantiates singletons at startup, a misconfiguration — a missing dependency, a bad property, an unresolvable ambiguity — **fails at boot rather than on the first user request**. That fail-fast behaviour is exactly what you want in a deployed service, and it is the main reason the eager default is right.

The common implementations: `AnnotationConfigApplicationContext` for Java config, `ClassPathXmlApplicationContext` for XML, `AnnotationConfigServletWebServerApplicationContext` which is what Spring Boot's `SpringApplication.run()` creates for a web application, and `WebApplicationContext` which adds the servlet context.

In short: `BeanFactory` is the bare DI contract, `ApplicationContext` is the production container. You would only mention `BeanFactory` in an answer to explain the hierarchy.

@@@ sp-06 @@@

Spring supports six scopes: two available anywhere, and four that need a web-aware context.

| Scope | Instances | Lifetime |
| --- | --- | --- |
| **singleton** (default) | One per application context | The whole application |
| **prototype** | A new one on every injection or `getBean()` | Caller-managed |
| **request** | One per HTTP request | The request |
| **session** | One per HTTP session | The session |
| **application** | One per `ServletContext` | The web application |
| **websocket** | One per WebSocket session | The session |

**Follow-up: singleton versus prototype?**

| | Singleton | Prototype |
| --- | --- | --- |
| Created | Eagerly at startup | On every request for the bean |
| Cached by the container | Yes | No |
| Destruction callbacks (`@PreDestroy`) | Called on shutdown | **Never called** — the container does not track it |
| Suitable for | Stateless services, repositories, controllers | Stateful objects |

That destruction point is a real gotcha: Spring instantiates and configures a prototype and then hands it over completely. If it holds a resource that needs closing, you must close it yourself.

**Follow-up: is a singleton bean thread safe?**

**No — not automatically, and this is the important one.** Spring guarantees one *instance*; it guarantees nothing about your state. Because one instance serves all concurrent requests, any mutable field is shared:

```java
@Service
public class BadCounter {
    private int count = 0;              // shared across every request thread

    public void handle() { count++; }   // race condition
}
```

The reason it usually works in practice is that well-written Spring services are **stateless** — they hold only injected collaborators, which are themselves immutable references, and all per-request data lives in method parameters and local variables, which are per-thread by definition.

If a singleton genuinely needs state, the options are: make it immutable, use `AtomicInteger`/`ConcurrentHashMap`, synchronise, use a `ThreadLocal` (remembering to `remove()`), or change the scope to request or prototype.

**Follow-up: what is the default scope?**

**Singleton.** One instance per application context. Worth distinguishing from the GoF singleton, which is one per class loader — two Spring contexts in the same JVM each get their own instance.

**Follow-up: how do you define the scope?**

```java
// Annotation, on a stereotype class
@Service
@Scope("prototype")
public class ReportBuilder { }

// Using the constants, which avoids typos
@Component
@Scope(ConfigurableBeanFactory.SCOPE_PROTOTYPE)
public class ReportBuilder { }

// On a @Bean method
@Bean
@Scope("prototype")
public ReportBuilder reportBuilder() { return new ReportBuilder(); }

// Web scopes usually need a proxy so they can be injected into a singleton
@Component
@RequestScope   // shorthand for @Scope(value = "request", proxyMode = TARGET_CLASS)
public class RequestContext { }

// XML
// <bean id="reportBuilder" class="com.example.ReportBuilder" scope="prototype"/>
```

@@@ sp-07 @@@

Injecting a singleton into a prototype is the **easy direction** — it just works, with no special handling.

```java
@Service                       // singleton, the default
public class AuditService {
    public void record(String event) { }
}

@Component
@Scope("prototype")            // a new B every time it is requested
public class ReportBuilder {
    private final AuditService auditService;      // singleton dependency

    public ReportBuilder(AuditService auditService) {
        this.auditService = auditService;
    }
}
```

**Behaviour:**

- `AuditService` (A) is created **once** at startup and cached in the singleton registry.
- Every time a `ReportBuilder` (B) is requested, Spring creates a **new** instance and injects the **same** `AuditService` reference into it.
- So a thousand prototype instances all share one singleton.

```java
ReportBuilder first  = context.getBean(ReportBuilder.class);
ReportBuilder second = context.getBean(ReportBuilder.class);

first == second                                  // false — new prototype each time
first.getAuditService() == second.getAuditService()  // true — the same singleton
```

It works cleanly because the lifecycles are compatible: the singleton outlives every prototype that references it, so the reference can never become stale.

The consequence to be aware of is the mirror of the thread-safety question: because that one `AuditService` is shared by every prototype and every thread, it must be stateless or thread safe. The prototype's own fields are safe, since each caller has its own instance.

Note also that Spring will not call `@PreDestroy` on the prototype, so if `ReportBuilder` holds a closeable resource, the code that obtained it is responsible for cleanup.

@@@ sp-08 @@@

This is the problematic direction and the reason the question is asked. The naive approach silently does the wrong thing.

**The problem:**

```java
@Component
@Scope("prototype")
public class ReportBuilder { }         // B: prototype

@Service                                // A: singleton
public class ReportService {
    private final ReportBuilder builder;

    public ReportService(ReportBuilder builder) {
        this.builder = builder;         // injected ONCE, at startup
    }

    public Report generate() {
        return builder.build();         // always the SAME instance, forever
    }
}
```

Injection happens once, when the singleton is created. Spring does create a fresh prototype at that moment, but that single instance is then held for the application's lifetime. **The prototype effectively becomes a singleton**, which defeats the point and is a bug if the builder holds per-call state.

**Four solutions, worst to best:**

**1. Method injection with `@Lookup`** — Spring overrides the method to return a new instance on each call.

```java
@Service
public abstract class ReportService {

    @Lookup
    protected abstract ReportBuilder newBuilder();   // Spring implements this via CGLIB

    public Report generate() {
        return newBuilder().build();                  // a fresh prototype every call
    }
}
```

**2. Inject an `ObjectProvider` (or `ObjectFactory`)** — the idiomatic modern approach, and my preference because it needs no abstract class.

```java
@Service
@RequiredArgsConstructor
public class ReportService {
    private final ObjectProvider<ReportBuilder> builderProvider;

    public Report generate() {
        return builderProvider.getObject().build();   // new prototype per call
    }
}
```

**3. Inject the `ApplicationContext`** — works, but couples your class to the container, which is the thing DI was meant to avoid.

```java
@Service
@RequiredArgsConstructor
public class ReportService {
    private final ApplicationContext context;

    public Report generate() {
        return context.getBean(ReportBuilder.class).build();
    }
}
```

**4. A scoped proxy on the prototype** — every method call on the injected proxy is routed to a new target instance.

```java
@Component
@Scope(value = "prototype", proxyMode = ScopedProxyMode.TARGET_CLASS)
public class ReportBuilder { }
```

**The answer I would actually give in the interview:** the direct injection compiles and runs but quietly gives you one shared instance, so if the prototype is stateful you get cross-request data leakage. I would use `ObjectProvider`. And I would add that most of the time the real fix is to question the design — if the object is per-call state, a plain `new` inside the method, or passing the state as a parameter, is simpler than involving the container at all.

The identical problem and the same solutions apply to injecting a **request-scoped** bean into a singleton, which is why `@RequestScope` defaults to creating a proxy.

@@@ sp-09 @@@

`@Autowired` asks the container to inject a matching bean. It can go on a constructor, setter, field or arbitrary method, and it defaults to `required = true`, so a missing bean fails the context at startup.

**How Spring decides which bean to inject** — the resolution order is what the question is really about:

1. **By type.** Spring looks for beans assignable to the target type. Exactly one match is injected.
2. **If several match, `@Primary` wins.** A bean marked `@Primary` is preferred.
3. **Then `@Qualifier`.** If a qualifier is present, it selects by that name or qualifier value.
4. **Then `@Priority`.** The highest-priority candidate wins.
5. **Then by field or parameter name.** Spring falls back to matching the variable name against bean names.
6. **Otherwise it fails** with `NoUniqueBeanDefinitionException`.

The ambiguity case and its three fixes:

```java
public interface PaymentGateway { }

@Component
public class StripeGateway implements PaymentGateway { }

@Component
public class PayPalGateway implements PaymentGateway { }

@Service
public class CheckoutService {
    // NoUniqueBeanDefinitionException: two candidates for PaymentGateway
    public CheckoutService(PaymentGateway gateway) { }
}
```

```java
// Fix 1: @Primary marks the default choice
@Component
@Primary
public class StripeGateway implements PaymentGateway { }

// Fix 2: @Qualifier selects explicitly at the injection point
public CheckoutService(@Qualifier("payPalGateway") PaymentGateway gateway) { }

// Fix 3: name the parameter after the bean — works, but fragile
public CheckoutService(PaymentGateway stripeGateway) { }
```

**`@Qualifier` usage.** It disambiguates by name, and the bean name defaults to the class name with a lowercase first letter. A custom qualifier annotation is cleaner than string literals, because a typo becomes a compile error:

```java
@Qualifier("stripe")
@Retention(RetentionPolicy.RUNTIME)
public @interface Stripe { }

@Component
@Stripe
public class StripeGateway implements PaymentGateway { }

@Service
public class CheckoutService {
    public CheckoutService(@Stripe PaymentGateway gateway) { }
}
```

Two more resolution features worth mentioning:

```java
// Inject every implementation — this is what makes the factory pattern clean
@Service
public class GatewayRegistry {
    private final List<PaymentGateway> allGateways;         // all of them
    private final Map<String, PaymentGateway> byBeanName;    // keyed by bean name
}

// Optional dependency: three equivalent ways
@Autowired(required = false) private AuditClient audit;
public Service(Optional<AuditClient> audit) { }
public Service(ObjectProvider<AuditClient> audit) { }
```

Finally, `@Autowired` versus `@Resource` versus `@Inject`: `@Autowired` is Spring's and resolves **by type first**; `@Resource` is from JSR-250 and resolves **by name first**; `@Inject` is JSR-330 and behaves like `@Autowired` but has no `required` attribute.

@@@ sp-10 @@@

A circular dependency is when two or more beans depend on each other, directly or through a chain, so neither can be constructed first.

```java
@Service
public class OrderService {
    public OrderService(PaymentService paymentService) { }     // needs PaymentService
}

@Service
public class PaymentService {
    public PaymentService(OrderService orderService) { }        // needs OrderService
}
```

**What Spring does depends on the injection type**, which is the crux of the answer:

- **Constructor injection: it fails.** Spring cannot construct either bean without the other already existing, so you get `BeanCurrentlyInCreationException` and the context does not start.
- **Setter or field injection: it works.** Spring can create both instances first (using their no-arg or partially-satisfied constructors), then wire them afterwards, because it exposes a not-yet-fully-initialised bean as an "early reference".

Note that **since Spring Boot 2.6 circular references are prohibited by default** even for setter injection. You can re-enable them, but that is a code smell waiting to be fixed:

```yaml
spring:
  main:
    allow-circular-references: true    # a temporary escape hatch, not a solution
```

**How to fix it properly, best first:**

**1. Refactor — extract the shared logic.** A cycle almost always means the responsibilities are wrong. Pull the common behaviour into a third bean that both depend on:

```java
@Service
public class OrderService {
    public OrderService(PricingService pricing) { }
}

@Service
public class PaymentService {
    public PaymentService(PricingService pricing) { }   // no cycle: both point to a third bean
}
```

**2. Use events to break the direction.** If `OrderService` only needs to *notify* `PaymentService`, publish an event instead of holding a reference:

```java
@Service
@RequiredArgsConstructor
public class OrderService {
    private final ApplicationEventPublisher publisher;

    public void place(Order order) {
        publisher.publishEvent(new OrderPlacedEvent(order.getId()));   // no dependency at all
    }
}
```

**3. `@Lazy` on one side** — injects a proxy, deferring the real resolution until first use. This makes the context start, and it is the quickest fix, but it hides the design problem rather than solving it:

```java
@Service
public class OrderService {
    public OrderService(@Lazy PaymentService paymentService) { }
}
```

**4. Setter injection on one side** — the legacy workaround, now blocked by default.

The answer I would give: I treat a circular dependency as a design signal rather than a configuration problem. It means two classes are too entangled, and the fix is to extract the shared responsibility or invert the relationship with an event. I would mention `@Lazy` as the escape hatch and note that Boot 2.6+ fails fast on purpose, which I think is the right default.

@@@ sp-11 @@@

`@SpringBootApplication` is a convenience annotation that combines three annotations, and it marks the entry point of a Spring Boot application.

```java
@SpringBootApplication
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }
}
```

It is equivalent to:

```java
@SpringBootConfiguration      // a specialised @Configuration
@EnableAutoConfiguration
@ComponentScan
public class Application { }
```

**1. `@SpringBootConfiguration`** — itself a `@Configuration`, marking this class as a source of bean definitions, so `@Bean` methods here are picked up. The Boot-specific variant also lets the test framework find the primary configuration class automatically, which is how `@SpringBootTest` locates your context without being told.

**2. `@EnableAutoConfiguration`** — the important one. It tells Boot to configure beans based on what is on the classpath, by loading the autoconfiguration classes listed in each JAR's `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`. Each is guarded by conditions:

```java
@ConditionalOnClass(DataSource.class)          // only if this class is present
@ConditionalOnMissingBean(DataSource.class)     // only if the app has not defined its own
@ConditionalOnProperty("spring.datasource.url")
```

That `@ConditionalOnMissingBean` is why defining your own `RestTemplate` or `ObjectMapper` bean silently replaces Boot's default — your bean wins.

**3. `@ComponentScan`** — scans the annotated class's package **and all sub-packages** for `@Component`, `@Service`, `@Repository`, `@Controller` and `@Configuration`.

That last point has a practical consequence I would state: the main class must live in the **root package**, above everything else. Put it in `com.example.app.web` and nothing in `com.example.app.service` is discovered.

```
com.example.app
├── Application.java          <- root package
├── controller/
├── service/
└── repository/
```

Customising it:

```java
@SpringBootApplication(
    scanBasePackages = { "com.example.app", "com.shared.library" },
    exclude = { DataSourceAutoConfiguration.class, SecurityAutoConfiguration.class })
public class Application { }
```

And what `SpringApplication.run()` does: creates the `ApplicationContext`, registers a shutdown hook, loads the environment and property sources, applies `ApplicationContextInitializer`s, refreshes the context (instantiating singletons), starts the embedded web server, and runs any `ApplicationRunner` or `CommandLineRunner` beans.

@@@ sp-12 @@@

All four are stereotype annotations that mark a class as a Spring-managed bean. `@Service`, `@Repository` and `@Controller` are all **specialisations of `@Component`** — they are annotated with it.

```java
@Component      // generic: a Spring-managed component
@Service        // business logic layer
@Repository     // data access layer
@Controller     // web layer, returns view names
@RestController // @Controller + @ResponseBody
```

| | Layer | Extra behaviour |
| --- | --- | --- |
| `@Component` | Any | None — the base annotation |
| `@Service` | Business logic | **None functionally** — semantic marker only |
| `@Repository` | Persistence | **Exception translation** into `DataAccessException` |
| `@Controller` | Web | Enables `@RequestMapping` handling by the `DispatcherServlet` |

**Follow-up: are they interchangeable, or do they provide particular functionality beyond being a notation device?**

This is the real question, and the answer is nuanced: **mostly interchangeable, with one significant exception.**

**`@Repository` does something concrete.** It triggers `PersistenceExceptionTranslationPostProcessor`, which wraps the bean in a proxy that converts vendor-specific persistence exceptions into Spring's unified `DataAccessException` hierarchy:

```java
@Repository
public class EmployeeRepository {
    public void save(Employee employee) {
        // A raw JPA PersistenceException or Hibernate ConstraintViolationException
        // becomes a Spring DataIntegrityViolationException / DuplicateKeyException.
    }
}
```

That matters because it means a unique-constraint violation looks the same whether you are on MySQL or Oracle, and because `DataAccessException` is unchecked, so callers are not forced to catch it. Swap `@Repository` for `@Component` and you lose that translation. (With Spring Data JPA the proxies apply translation anyway, so the practical difference is smaller than it used to be — but for a hand-written DAO it is real.)

**`@Controller` also does something concrete.** The `DispatcherServlet` only treats a bean as a request handler if it is annotated with `@Controller` (or `@RequestMapping`). Mark a controller `@Component` and its `@GetMapping` methods are simply never mapped — you get a 404 with no error at startup, which is a confusing bug.

**`@Service` is purely semantic.** Functionally it is identical to `@Component` today. Its value is documentation and intent, and the Spring documentation notes it is a candidate for additional behaviour in future versions.

So the practical rules: **`@Repository` and `@Controller` are not optional** where their behaviour is needed, and `@Service` versus `@Component` is a matter of expressing layering.

Why use the specific ones anyway, even where they are interchangeable:

1. **Readability** — the annotation tells you the layer at a glance.
2. **Targeted AOP** — you can write a pointcut like `@within(org.springframework.stereotype.Service)` to apply logging or metrics to exactly one layer.
3. **Architecture enforcement** — tools like ArchUnit can assert that controllers never call repositories directly.
4. **Future-proofing**, per the Spring docs.

@@@ sp-13 @@@

Declaratively, with `@Transactional`. Spring wraps the method in a proxy that begins a transaction before the call and commits or rolls back after.

```java
@Service
@RequiredArgsConstructor
public class TransferService {

    private final AccountRepository accounts;

    @Transactional
    public void transfer(Long fromId, Long toId, BigDecimal amount) {
        accounts.debit(fromId, amount);
        accounts.credit(toId, amount);
        // Commits if the method returns normally.
        // Any RuntimeException rolls both statements back.
    }
}
```

Spring Boot autoconfigures the transaction manager, so `@EnableTransactionManagement` is implied.

**The attributes that matter:**

```java
@Transactional(
    propagation = Propagation.REQUIRED,        // default
    isolation = Isolation.READ_COMMITTED,
    timeout = 30,                               // seconds
    readOnly = true,                            // optimisation for queries
    rollbackFor = Exception.class,               // also roll back on checked exceptions
    noRollbackFor = NotificationException.class)
public void process() { }
```

**Rollback rules — the most common source of bugs.** By default Spring rolls back on `RuntimeException` and `Error`, but **commits on checked exceptions**:

```java
@Transactional
public void save() throws IOException {
    repository.save(entity);
    throw new IOException("boom");      // COMMITS — surprising, but by design
}

@Transactional(rollbackFor = Exception.class)
public void save() throws IOException {
    repository.save(entity);
    throw new IOException("boom");      // now it rolls back
}
```

Equally important: **catching an exception silently prevents the rollback**, because the proxy never sees it.

**Propagation** defines how a transactional method behaves when one is already running:

| Propagation | Behaviour when a transaction exists |
| --- | --- |
| `REQUIRED` (default) | Join it |
| `REQUIRES_NEW` | Suspend it and start an independent one |
| `SUPPORTS` | Join it if present, otherwise run non-transactionally |
| `MANDATORY` | Throw if none exists |
| `NOT_SUPPORTED` | Suspend it and run without a transaction |
| `NEVER` | Throw if one exists |
| `NESTED` | Use a savepoint inside the existing transaction |

`REQUIRES_NEW` is the one with a real use case — writing an audit record that must survive even if the main transaction rolls back:

```java
@Transactional(propagation = Propagation.REQUIRES_NEW)
public void audit(String event) {
    auditRepository.save(new AuditEntry(event));   // commits independently
}
```

**The three traps I would mention**, because they are what separates knowing the annotation from having debugged it:

**1. Self-invocation does not work.** Because `@Transactional` is proxy-based, an internal call bypasses the proxy:

```java
public void outer() {
    inner();          // NO transaction — goes straight to this.inner()
}

@Transactional
public void inner() { }
```
Fix: move `inner` to another bean, or self-inject the proxy.

**2. It only works on `public` methods.** With the default proxy mode, `private`, `protected` and package-private methods are not intercepted, and `final` methods cannot be proxied by CGLIB.

**3. `readOnly = true` matters.** For query methods it lets Hibernate skip dirty checking and can route to a read replica, which is a genuine performance win:

```java
@Transactional(readOnly = true)
public List<EmployeeDto> findAll() { }
```

Programmatic control is available when you need finer scope than a method:

```java
@RequiredArgsConstructor
public class ManualService {
    private final TransactionTemplate transactionTemplate;

    public void run() {
        transactionTemplate.execute(status -> {
            repository.save(entity);
            if (somethingWrong) status.setRollbackOnly();
            return null;
        });
    }
}
```

@@@ sp-14 @@@

Spring MVC is Spring's web framework, built on the front controller pattern. Every request enters through a single servlet — the **`DispatcherServlet`** — which orchestrates the rest.

```mermaid
sequenceDiagram
  participant C as Client
  participant DS as DispatcherServlet
  participant HM as HandlerMapping
  participant HA as HandlerAdapter
  participant Ctl as Controller
  participant VR as ViewResolver
  participant V as View
  C->>DS: HTTP request
  DS->>HM: which handler for this URL?
  HM-->>DS: HandlerExecutionChain (controller + interceptors)
  DS->>HA: invoke the handler
  HA->>Ctl: call the @GetMapping method
  Ctl-->>HA: ModelAndView, or an object for @ResponseBody
  HA-->>DS: result
  DS->>VR: resolve the logical view name
  VR-->>DS: View instance
  DS->>V: render(model)
  V-->>DS: HTML
  DS-->>C: HTTP response
```

**The components, in the order they participate:**

1. **`DispatcherServlet`** — the front controller. Every request goes through it, which is what makes centralised handling of routing, exceptions and view resolution possible. Spring Boot registers it automatically, mapped to `/`.
2. **`HandlerMapping`** — maps the URL and HTTP method to a handler. `RequestMappingHandlerMapping` reads your `@GetMapping` and `@PostMapping` annotations.
3. **`HandlerAdapter`** — actually invokes the handler, resolving method arguments (`@PathVariable`, `@RequestBody`, `@RequestParam`) and converting the return value.
4. **`Controller`** — your code. Returns a view name plus model, or an object to be serialised.
5. **`HandlerInterceptor`** — optional pre- and post-processing hooks around the handler.
6. **`ViewResolver`** — turns a logical view name like `"employees"` into an actual template, such as `/templates/employees.html`.
7. **`View`** — renders the model into the response, using Thymeleaf, JSP or another engine.
8. **`HandlerExceptionResolver`** — handles exceptions thrown by the handler; this is what dispatches to `@ExceptionHandler` and `@ControllerAdvice`.
9. **`HttpMessageConverter`** — for REST, converts objects to and from JSON using Jackson.

**The REST path is shorter**, and worth pointing out because it is what we actually build:

```java
@RestController
@RequestMapping("/api/employees")
@RequiredArgsConstructor
public class EmployeeController {
    private final EmployeeService service;

    @GetMapping("/{id}")
    public ResponseEntity<EmployeeDto> getById(@PathVariable Long id) {
        return ResponseEntity.ok(service.findById(id));
    }
}
```

With `@RestController`, the return value goes through an `HttpMessageConverter` and is written directly as JSON. The `ViewResolver` and `View` steps are skipped entirely — there is no view to resolve.

If asked about the reactive alternative I would add that Spring WebFlux replaces `DispatcherServlet` with `DispatcherHandler` on a non-blocking event loop.

@@@ sp-15 @@@

A `ViewResolver` maps the **logical view name** a controller returns onto an actual view implementation that can render the response. It is the indirection that keeps controllers free of file paths and template technology.

```java
@Controller
public class EmployeeController {

    @GetMapping("/employees")
    public String list(Model model) {
        model.addAttribute("employees", service.findAll());
        return "employee-list";        // a logical name, not a file path
    }
}
```

The resolver turns `"employee-list"` into `/templates/employee-list.html` (Thymeleaf) or `/WEB-INF/views/employee-list.jsp` (JSP), by applying a prefix and suffix:

```yaml
spring:
  mvc:
    view:
      prefix: /WEB-INF/views/
      suffix: .jsp
```

```java
@Bean
public ViewResolver viewResolver() {
    InternalResourceViewResolver resolver = new InternalResourceViewResolver();
    resolver.setPrefix("/WEB-INF/views/");
    resolver.setSuffix(".jsp");
    resolver.setOrder(1);                     // several resolvers can be chained by order
    return resolver;
}
```

Common implementations: `ThymeleafViewResolver`, `InternalResourceViewResolver` (JSP), `FreeMarkerViewResolver`, `ContentNegotiatingViewResolver` (picks the view by the `Accept` header) and `BeanNameViewResolver`.

You can chain them with `setOrder`; the `DispatcherServlet` asks each in order until one returns a non-null `View`.

**The point I would make to show I understand where this fits:** `ViewResolver` is only relevant for **server-side rendered** applications. In a REST service with `@RestController`, there is no view — the return value is serialised to JSON by an `HttpMessageConverter`, and the `ViewResolver` step of the `DispatcherServlet` flow is skipped entirely.

So in our architecture, where Angular or React renders the UI and Spring Boot serves JSON, we configure no view resolver at all. I would mention this because it is a good way to show the distinction between `@Controller` and `@RestController` rather than reciting configuration we do not use.

@@@ sp-16 @@@

`@RestController` is `@Controller` plus `@ResponseBody` applied to every method. That single difference determines whether the return value is treated as a view name or as the response body.

```java
@Target(ElementType.TYPE)
@Controller
@ResponseBody
public @interface RestController { }     // this is literally its definition
```

| | @Controller | @RestController |
| --- | --- | --- |
| Return value means | A **logical view name** | The **response body** |
| Serialisation | Via `ViewResolver` and a template engine | Via `HttpMessageConverter` to JSON/XML |
| Needs `@ResponseBody` | Yes, per method | No, it is implied |
| Built for | Server-side rendered HTML (Thymeleaf, JSP) | REST APIs |

```java
// @Controller: "employee-list" is resolved to a template
@Controller
public class WebController {

    @GetMapping("/employees")
    public String list(Model model) {
        model.addAttribute("employees", service.findAll());
        return "employee-list";                 // -> /templates/employee-list.html
    }

    @GetMapping("/api/employees")
    @ResponseBody                                // opt in per method
    public List<Employee> apiList() {
        return service.findAll();                // serialised to JSON
    }
}

// @RestController: every method returns data
@RestController
@RequestMapping("/api/employees")
public class EmployeeApiController {

    @GetMapping
    public List<EmployeeDto> list() {
        return service.findAll();                // JSON automatically
    }
}
```

The failure mode is worth describing because it is a memorable bug: return `"employee-list"` from a `@RestController` and the client receives the literal string `employee-list` as the response body, because Spring serialises it rather than looking for a template.

Two practical notes I would add:

**Prefer `ResponseEntity<T>`** over a bare return type, because it lets you control the status code and headers explicitly, which matters for a well-behaved REST API:

```java
@PostMapping
public ResponseEntity<EmployeeDto> create(@Valid @RequestBody CreateEmployeeRequest request) {
    EmployeeDto created = service.create(request);
    return ResponseEntity
            .created(URI.create("/api/employees/" + created.id()))   // 201 + Location header
            .body(created);
}
```

**A mixed application is fine.** You can have `@Controller` classes serving server-rendered pages and `@RestController` classes serving an API in the same Spring Boot application.

@@@ sp-17 @@@

`RestTemplate` is Spring's synchronous HTTP client for calling other services. It is a Template Method implementation, like `JdbcTemplate` — it handles connection management, serialisation and error translation, and you supply the URL and types.

```java
@Configuration
public class ClientConfig {

    @Bean
    public RestTemplate restTemplate(RestTemplateBuilder builder) {
        return builder
                .setConnectTimeout(Duration.ofSeconds(2))    // always set timeouts
                .setReadTimeout(Duration.ofSeconds(5))
                .build();
    }
}
```

The methods I use:

```java
@Service
@RequiredArgsConstructor
public class EmployeeClient {
    private final RestTemplate restTemplate;

    // GET, deserialised into an object
    public EmployeeDto getById(Long id) {
        return restTemplate.getForObject("http://employee-service/api/employees/{id}",
                                         EmployeeDto.class, id);
    }

    // GET a list — needs ParameterizedTypeReference because of generic type erasure
    public List<EmployeeDto> getAll() {
        return restTemplate.exchange("http://employee-service/api/employees",
                HttpMethod.GET, null, new ParameterizedTypeReference<List<EmployeeDto>>() {})
                .getBody();
    }

    // POST, with the full response so you can read the status and headers
    public ResponseEntity<EmployeeDto> create(CreateEmployeeRequest request) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(tokenProvider.token());        // propagate the JWT downstream
        return restTemplate.postForEntity("http://employee-service/api/employees",
                new HttpEntity<>(request, headers), EmployeeDto.class);
    }
}
```

The main methods are `getForObject`, `getForEntity`, `postForObject`, `postForEntity`, `put`, `delete`, and `exchange`, which is the general-purpose one that lets you set the method, headers and body explicitly.

**Two points that make this a strong answer:**

**1. `RestTemplate` is in maintenance mode as of Spring 5.** It is not deprecated and is still widely used, but new development should prefer `WebClient` (reactive and non-blocking, usable in a blocking style with `.block()`) or, in Spring 6, `RestClient`, which gives a modern fluent API with synchronous semantics:

```java
// WebClient — non-blocking
EmployeeDto employee = webClient.get()
        .uri("/api/employees/{id}", id)
        .retrieve()
        .bodyToMono(EmployeeDto.class)
        .block();

// RestClient (Spring 6) — synchronous with a fluent API
EmployeeDto employee = restClient.get()
        .uri("/api/employees/{id}", id)
        .retrieve()
        .body(EmployeeDto.class);
```

**2. In a microservices architecture I would usually use a declarative client instead**, because it removes the boilerplate entirely and integrates with service discovery and circuit breakers:

```java
@FeignClient(name = "employee-service", fallback = EmployeeClientFallback.class)
public interface EmployeeClient {

    @GetMapping("/api/employees/{id}")
    EmployeeDto getById(@PathVariable Long id);
}
```

With `@LoadBalanced` on the `RestTemplate` bean, or with Feign, the URL becomes the logical service name and Spring Cloud LoadBalancer resolves it through the registry — which is how `http://employee-service/...` works without a hard-coded host.

@@@ sp-18 @@@

They work in opposite directions on the same conversion machinery: `@RequestBody` deserialises the incoming request, `@ResponseBody` serialises the outgoing response. Both are handled by `HttpMessageConverter`, which for JSON means Jackson.

| | @RequestBody | @ResponseBody |
| --- | --- | --- |
| Direction | Request → Java object | Java object → Response |
| Applied to | A method **parameter** | A method or class |
| Conversion | Deserialise (JSON → object) | Serialise (object → JSON) |
| Driven by | `Content-Type` header | `Accept` header |
| Implied by | Nothing | `@RestController` |

```java
@RestController
@RequestMapping("/api/employees")
public class EmployeeController {

    @PostMapping
    public ResponseEntity<EmployeeDto> create(
            @Valid @RequestBody CreateEmployeeRequest request) {   // JSON body -> object
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
    }

    @GetMapping("/{id}")
    @ResponseBody                                                  // redundant in @RestController
    public EmployeeDto getById(@PathVariable Long id) {             // object -> JSON body
        return service.findById(id);
    }
}
```

So this request:

```json
POST /api/employees
Content-Type: application/json

{ "name": "Ada Lovelace", "department": "Engineering", "salary": 120000 }
```

is bound to:

```java
public record CreateEmployeeRequest(
        @NotBlank String name,
        @NotBlank String department,
        @Positive BigDecimal salary) { }
```

Three details worth adding:

**Combine `@RequestBody` with `@Valid`** so Jackson binds the JSON and Bean Validation checks it, producing a 400 with field-level messages through `MethodArgumentNotValidException`.

**Only one `@RequestBody` per method** — there is a single request body to consume, so a second parameter cannot bind to it.

**`@RequestBody` versus `@RequestParam` versus `@PathVariable`:** the body carries a structured payload, `@RequestParam` reads query string or form fields, `@PathVariable` reads a URL path segment.

Also worth noting that returning `ResponseEntity<T>` supersedes `@ResponseBody`, since it carries the body plus the status and headers — which is why in practice I write `@RestController` and `ResponseEntity` and rarely type `@ResponseBody` at all.

@@@ sp-19 @@@

Both extract values from the URL, but from different parts of it.

**`@PathVariable`** reads a value from the **URL path** itself. It is used to identify a specific resource, so it is normally required.

**`@RequestParam`** reads a value from the **query string** (or a form body). It is used for filtering, sorting and pagination — parameters that modify a request rather than identify a resource.

```java
// GET /api/employees/42/projects/7?sort=name&page=0&size=20&active=true
@GetMapping("/api/employees/{employeeId}/projects/{projectId}")
public ProjectDto get(
        @PathVariable Long employeeId,                                  // 42
        @PathVariable("projectId") Long id,                              // 7, name differs
        @RequestParam(defaultValue = "name") String sort,                // "name"
        @RequestParam(defaultValue = "0") int page,                      // 0
        @RequestParam(required = false) Boolean active,                  // true, or null
        @RequestParam Optional<String> filter,                           // absent-safe
        @RequestParam Map<String, String> allParams) { }                 // everything
```

| | @PathVariable | @RequestParam |
| --- | --- | --- |
| Reads from | URL path segment | Query string or form data |
| Example | `/employees/42` | `/employees?department=IT` |
| Typically | Required | Often optional, with a default |
| `required = false` support | Yes, but then the mapping needs two paths | Yes, naturally |
| `defaultValue` | Not supported | Supported |
| Semantics | **Identifies** a resource | **Filters or modifies** a request |
| Caching and bookmarking | Cleaner URLs, better for SEO | Fine, but noisier |

The RESTful design guidance is the part worth articulating:

```
GET /api/employees/42                       - a specific employee: path variable
GET /api/employees?department=IT&page=0     - a filtered collection: query params
GET /api/departments/5/employees            - a nested resource: path variables
```

Use a path variable when the value is part of the resource's identity, and a query parameter when it is a modifier. `GET /api/employees?id=42` works but is poor REST design, because the id identifies the resource and belongs in the path.

Two related annotations for completeness: `@RequestHeader` reads a header (which is how you would pull an `Authorization` or correlation-id header), and `@CookieValue` reads a cookie.

@@@ sp-20 @@@

Spring Data JPA generates the implementation for you. You declare an interface and the framework creates a proxy at startup that implements it — you write no DAO code.

```java
public interface EmployeeRepository extends JpaRepository<Employee, Long> {
}
```

That alone gives you `save`, `saveAll`, `findById`, `findAll`, `findAllById`, `count`, `existsById`, `delete`, `deleteById`, `flush`, plus pagination and sorting.

**The repository hierarchy**, which is a common follow-up:

```mermaid
flowchart TD
  Repository["Repository&lt;T, ID&gt;: marker interface"] --> Crud["CrudRepository: save, findById, delete, count"]
  Crud --> Paging["PagingAndSortingRepository: findAll(Pageable), findAll(Sort)"]
  Paging --> Jpa["JpaRepository: flush, saveAndFlush, deleteInBatch, getReferenceById"]
  Repository --> Spec["JpaSpecificationExecutor: dynamic Criteria queries"]
```

**Derived query methods** — Spring parses the method name into a query, so the name *is* the query:

```java
public interface EmployeeRepository extends JpaRepository<Employee, Long> {

    Optional<Employee> findByEmail(String email);
    List<Employee> findByDepartmentAndSalaryGreaterThan(String department, BigDecimal salary);
    List<Employee> findByNameContainingIgnoreCase(String fragment);
    List<Employee> findTop5ByOrderBySalaryDesc();
    boolean existsByEmail(String email);
    long countByDepartment(String department);
    void deleteByDepartment(String department);
    Page<Employee> findByDepartment(String department, Pageable pageable);
}
```

The supported keywords include `And`, `Or`, `Between`, `LessThan`, `GreaterThan`, `Like`, `Containing`, `StartingWith`, `In`, `IsNull`, `IsNotNull`, `OrderBy`, `Distinct`, `IgnoreCase` and `Top`/`First`.

**`@Query` for anything more complex**, in JPQL or native SQL:

```java
@Query("SELECT e FROM Employee e JOIN FETCH e.department WHERE e.salary > :min")
List<Employee> findWithDepartmentEarningMoreThan(@Param("min") BigDecimal min);

@Query(value = "SELECT * FROM employee WHERE MATCH(bio) AGAINST(:term)", nativeQuery = true)
List<Employee> search(@Param("term") String term);

// Projection straight into a DTO — avoids loading whole entities
@Query("SELECT new com.example.dto.EmployeeSummary(e.id, e.name, d.name) " +
       "FROM Employee e JOIN e.department d")
List<EmployeeSummary> findSummaries();

// Modifying queries need @Modifying and a transaction
@Modifying
@Transactional
@Query("UPDATE Employee e SET e.salary = e.salary * :factor WHERE e.department = :dept")
int applyRaise(@Param("dept") String dept, @Param("factor") BigDecimal factor);
```

**Pagination**, which is what you use for any list endpoint:

```java
Page<Employee> page = repository.findByDepartment("IT",
        PageRequest.of(0, 20, Sort.by("salary").descending()));

page.getContent();          // the rows
page.getTotalElements();     // total across all pages
page.getTotalPages();
```

**Adding custom behaviour** when derived queries and `@Query` are not enough — you define a fragment interface and its implementation, and Spring composes them:

```java
public interface EmployeeRepositoryCustom {
    List<Employee> search(SearchCriteria criteria);
}

public class EmployeeRepositoryImpl implements EmployeeRepositoryCustom {   // the Impl suffix matters
    @PersistenceContext private EntityManager entityManager;

    @Override
    public List<Employee> search(SearchCriteria criteria) { /* Criteria API */ }
}

public interface EmployeeRepository extends JpaRepository<Employee, Long>, EmployeeRepositoryCustom { }
```

The two performance points I would volunteer: use `@EntityGraph` or `JOIN FETCH` to avoid N+1 selects, and use DTO projections rather than entities for read-only endpoints.

@@@ sp-21 @@@

The HTTP methods, and the two properties that classify them — **safe** (does not modify state) and **idempotent** (the same request repeated has the same effect as once).

| Method | Purpose | Safe | Idempotent | Body | Cacheable |
| --- | --- | --- | --- | --- | --- |
| **GET** | Retrieve a resource | Yes | Yes | No | Yes |
| **POST** | Create a resource, or a non-idempotent action | No | **No** | Yes | Rarely |
| **PUT** | Replace a resource entirely | No | **Yes** | Yes | No |
| **PATCH** | Partially update a resource | No | **Not required** | Yes | No |
| **DELETE** | Remove a resource | No | **Yes** | Optional | No |
| **HEAD** | Like GET, headers only | Yes | Yes | No | Yes |
| **OPTIONS** | Supported methods; CORS preflight | Yes | Yes | No | No |

```java
@RestController
@RequestMapping("/api/employees")
public class EmployeeController {

    @GetMapping                       public List<EmployeeDto> list() { }
    @GetMapping("/{id}")              public EmployeeDto get(@PathVariable Long id) { }
    @PostMapping                      public ResponseEntity<EmployeeDto> create(@RequestBody CreateRequest r) { }
    @PutMapping("/{id}")              public EmployeeDto replace(@PathVariable Long id, @RequestBody UpdateRequest r) { }
    @PatchMapping("/{id}")            public EmployeeDto patch(@PathVariable Long id, @RequestBody Map<String, Object> fields) { }
    @DeleteMapping("/{id}")           public ResponseEntity<Void> delete(@PathVariable Long id) { }
}
```

**Follow-up: POST versus PUT versus PATCH?**

| | POST | PUT | PATCH |
| --- | --- | --- | --- |
| Intent | **Create** a new resource | **Replace** a resource completely | **Update part** of a resource |
| Idempotent | **No** | **Yes** | Not necessarily |
| Target URL | The collection: `/employees` | The specific resource: `/employees/42` | The specific resource: `/employees/42` |
| Body | The new resource | The **complete** new representation | Only the fields to change |
| Server assigns the id | Yes | No, the client supplies it in the URL | No |
| Typical status | 201 Created + `Location` | 200 OK, or 204 No Content | 200 OK |

The idempotency difference is the crux and is easiest to show concretely:

```
POST /api/employees  { "name": "Ada" }     called 3 times -> THREE employees created
PUT  /api/employees/42  { "name": "Ada", "department": "IT", "salary": 120000 }
                                            called 3 times -> ONE employee, same final state
```

That is why a retry on a network timeout is safe for PUT and dangerous for POST — and why real payment APIs require an idempotency key on POST.

**PUT replaces, PATCH merges**, which is a source of production bugs:

```
Current: { "name": "Ada", "department": "IT", "salary": 120000 }

PUT   /employees/42  { "name": "Ada Lovelace" }
      -> department and salary are now NULL: PUT means "this is the whole resource"

PATCH /employees/42  { "name": "Ada Lovelace" }
      -> only the name changes
```

`PUT` can also be used to create a resource at a client-specified URL, which is legal and is why it is not purely an "update" method. And note that PATCH is *not required* to be idempotent — `{"op": "increment", "field": "salary"}` is a valid PATCH that is not idempotent, though a field-merge PATCH usually is.

@@@ sp-22 @@@

SOAP is a **protocol**; REST is an **architectural style**. That distinction explains most of the differences.

| | SOAP | REST |
| --- | --- | --- |
| What it is | A strict protocol | An architectural style |
| Message format | **XML only** | JSON, XML, plain text, anything |
| Transport | HTTP, SMTP, TCP, JMS | **HTTP only** |
| Contract | **WSDL**, formal and machine-readable | OpenAPI/Swagger, by convention |
| Envelope | Required SOAP envelope with header and body | The payload is the body |
| Statefulness | Can be stateful | **Stateless** |
| Built-in standards | WS-Security, WS-AtomicTransaction, WS-ReliableMessaging | Relies on HTTPS, OAuth, JWT |
| Error handling | SOAP Fault element | HTTP status codes |
| Payload size | Verbose | Lightweight |
| Caching | Not cacheable | GET responses are cacheable |
| Performance | Slower — XML parsing plus envelope overhead | Faster |

A SOAP request carries the envelope overhead:

```xml
<?xml version="1.0"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">
  <soap:Header>
    <auth:Credentials xmlns:auth="http://example.com/auth">
      <auth:Token>abc123</auth:Token>
    </auth:Credentials>
  </soap:Header>
  <soap:Body>
    <GetEmployee xmlns="http://example.com/employees">
      <EmployeeId>42</EmployeeId>
    </GetEmployee>
  </soap:Body>
</soap:Envelope>
```

The REST equivalent:

```
GET /api/employees/42
Authorization: Bearer eyJhbGciOi...
Accept: application/json
```

**When SOAP is still the right choice**, which is what makes this answer credible rather than dismissive:

- **Formal contracts** with strict typing that clients can generate stubs from, in environments where that rigidity is a feature.
- **WS-Security** for message-level security — signing or encrypting *part* of a message, and end-to-end security across intermediaries, which HTTPS (transport-level) cannot provide.
- **Distributed transactions** across services via WS-AtomicTransaction.
- **Guaranteed delivery and reliable messaging** built into the standard.
- **Legacy enterprise integration** — banking, insurance, telecom and government systems, which is where I would expect to actually meet SOAP.

**When REST is the right choice:** public APIs, mobile and browser clients, microservice-to-microservice calls, and anywhere you want lightweight payloads and HTTP caching. That covers essentially all new development, which is why our services are REST.

I would close by mentioning the third option now common in microservices: **gRPC**, which uses Protocol Buffers over HTTP/2 and gives strong contracts and much better performance than either for internal service-to-service traffic, while REST remains the choice at the public edge. **GraphQL** is a fourth, when clients need to shape their own queries.

@@@ sp-23 @@@

Yes — statelessness is one of the mandatory REST constraints. Each request must contain everything the server needs to process it, and the server keeps no client context between requests.

Concretely, that means no server-side session. Any state the server needs must arrive with the request:

```
GET /api/employees/42
Authorization: Bearer eyJhbGciOiJIUzI1NiJ9...    <- identity travels with every request
```

**Stateless does not mean "no state at all"** — this is the distinction interviewers look for. There are two kinds of state:

- **Application state** (who is logged in, what page they are on) — belongs to the **client**, and REST requires the server not to hold it.
- **Resource state** (the employee records in the database) — belongs to the **server** and is obviously persisted.

REST forbids the server from keeping *session* state, not from having a database.

**Why it matters — the practical payoff:**

1. **Horizontal scalability.** Any instance can serve any request, so you can put a load balancer in front of ten identical pods with no sticky sessions and no session replication. This is the main reason it matters for microservices.
2. **Resilience.** If an instance dies mid-traffic, the next request goes elsewhere and nothing is lost.
3. **Simplicity.** No session expiry, no session store, no cluster-wide session synchronisation.
4. **Cacheability.** A self-contained request can be cached or replayed.

```mermaid
flowchart LR
  Client -->|"request 1 + JWT"| LB["Load Balancer"]
  Client -->|"request 2 + JWT"| LB
  Client -->|"request 3 + JWT"| LB
  LB --> P1["Pod 1"]
  LB --> P2["Pod 2"]
  LB --> P3["Pod 3"]
  P1 --> DB[("Database: resource state")]
  P2 --> DB
  P3 --> DB
```

**How we achieve it with Spring Security** — this is exactly why JWT is used instead of a session cookie:

```java
@Bean
public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
    return http
        .csrf(csrf -> csrf.disable())                                 // no session, no CSRF cookie
        .sessionManagement(session ->
            session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))   // no HttpSession
        .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
}
```

`SessionCreationPolicy.STATELESS` tells Spring Security never to create an `HttpSession` and never to read one. Every request is authenticated from the token alone.

**The honest caveat.** Statelessness has costs, and mentioning them shows depth: you cannot revoke a JWT before it expires without introducing server-side state (a token blocklist in Redis), and the token must be re-validated on every request. The common compromise is short-lived access tokens plus refresh tokens, which keeps the API stateless while limiting the damage from a leaked token.

@@@ sp-24 @@@

REST has six constraints, defined by Roy Fielding. Five are required and one is optional.

**1. Client-Server** — separate the user interface from data storage. They evolve independently, which is what lets an Angular front end and a Spring back end be developed and deployed separately.

**2. Stateless** — every request carries all the context needed. The server holds no session state, which is what makes horizontal scaling straightforward.

**3. Cacheable** — responses declare whether they can be cached, so clients and intermediaries can reuse them.

```java
return ResponseEntity.ok()
        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(10)).cachePublic())
        .eTag(employee.version().toString())
        .body(employee);
```

**4. Uniform Interface** — the central constraint, with four parts:
- **Resource identification through URIs** — nouns, not verbs: `/api/employees/42`.
- **Manipulation through representations** — the client sends a JSON representation, not a command.
- **Self-descriptive messages** — the `Content-Type`, method and status code tell you how to interpret the exchange.
- **HATEOAS** (Hypermedia As The Engine Of Application State) — responses include links to related actions, so a client can discover what it can do next.

**5. Layered System** — the client cannot tell whether it is talking to the origin server. This is what allows a gateway, load balancer, CDN and cache to sit in the path transparently.

**6. Code on Demand (optional)** — the server may send executable code, such as JavaScript.

**Applied as concrete API design rules**, which is what I would actually say:

```
Resources are nouns, and plural:
  GET    /api/employees            list
  GET    /api/employees/42         one
  POST   /api/employees            create
  PUT    /api/employees/42         replace
  PATCH  /api/employees/42         partial update
  DELETE /api/employees/42         delete

Nested resources express relationships:
  GET    /api/departments/5/employees

Query parameters filter, sort and page — they are not part of identity:
  GET    /api/employees?department=IT&sort=salary,desc&page=0&size=20

Not RESTful:
  GET    /api/getEmployee?id=42      verb in the URL
  POST   /api/employees/42/delete    action encoded as a path segment
```

Use HTTP methods for semantics and HTTP status codes for outcomes: 200 OK, 201 Created with a `Location` header, 204 No Content, 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 409 Conflict, 422 Unprocessable Entity, 500 Internal Server Error.

**HATEOAS**, since it is the constraint most APIs skip and therefore the one worth showing you know:

```json
{
  "id": 42,
  "name": "Ada Lovelace",
  "_links": {
    "self":       { "href": "/api/employees/42" },
    "department": { "href": "/api/departments/5" },
    "projects":   { "href": "/api/employees/42/projects" }
  }
}
```

Spring HATEOAS provides `EntityModel` and `WebMvcLinkBuilder` for this. I would be honest that most APIs I have worked on — including ours — are at Richardson Maturity Model level 2 (resources plus HTTP verbs) rather than level 3 (hypermedia), which is a pragmatic and very common choice.

I would also add versioning as a practical concern: `/api/v1/employees`, or a version in the `Accept` header, so the contract can evolve without breaking existing clients.

@@@ sp-25 @@@

With **Bean Validation** (JSR-380 / Jakarta Validation, implemented by Hibernate Validator): annotate the DTO with constraints and put `@Valid` on the `@RequestBody` parameter.

Spring Boot includes it via `spring-boot-starter-validation`.

```java
public record CreateEmployeeRequest(

        @NotBlank(message = "name is required")
        @Size(min = 2, max = 100, message = "name must be 2-100 characters")
        String name,

        @NotBlank
        @Email(message = "must be a valid email address")
        String email,

        @NotNull
        @Positive(message = "salary must be positive")
        @DecimalMax(value = "1000000.00")
        BigDecimal salary,

        @Past(message = "birth date must be in the past")
        LocalDate birthDate,

        @Pattern(regexp = "^\\+?[0-9]{10,15}$", message = "invalid phone number")
        String phone,

        @NotNull
        @Valid                                   // cascade validation into the nested object
        AddressRequest address,

        @NotEmpty
        List<@NotBlank String> skills) { }        // validate collection elements
```

```java
@PostMapping
public ResponseEntity<EmployeeDto> create(@Valid @RequestBody CreateEmployeeRequest request) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.create(request));
}
```

Without a `BindingResult` parameter, a violation throws `MethodArgumentNotValidException`, which I convert into a clean 400 response in the global handler:

```java
@RestControllerAdvice
public class ValidationExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handle(MethodArgumentNotValidException e) {
        Map<String, String> fieldErrors = e.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(FieldError::getField,
                                          FieldError::getDefaultMessage,
                                          (first, second) -> first));
        return ResponseEntity.badRequest().body(Map.of(
                "status", 400,
                "error", "Validation failed",
                "fields", fieldErrors));
    }
}
```

The common annotations: `@NotNull`, `@NotEmpty`, `@NotBlank`, `@Size`, `@Min`, `@Max`, `@Positive`, `@Negative`, `@Email`, `@Pattern`, `@Past`, `@Future`, `@AssertTrue`, `@Digits`, and `@Valid` for cascading.

The distinction they may probe: `@NotNull` rejects null only, `@NotEmpty` rejects null and empty, `@NotBlank` rejects null, empty and whitespace-only — so `@NotBlank` is what you want for a string.

**Follow-up: how does BindingResult work?**

`BindingResult` holds the outcome of binding and validating. Adding it as a parameter **immediately after** the validated object changes the behaviour: instead of Spring throwing an exception, it hands you the errors and lets the method continue.

```java
@PostMapping
public ResponseEntity<?> create(@Valid @RequestBody CreateEmployeeRequest request,
                                BindingResult bindingResult) {   // must directly follow
    if (bindingResult.hasErrors()) {
        List<String> messages = bindingResult.getFieldErrors().stream()
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .toList();
        return ResponseEntity.badRequest().body(messages);
    }
    return ResponseEntity.ok(service.create(request));
}
```

Its useful methods are `hasErrors()`, `getFieldErrors()`, `getGlobalErrors()`, `getFieldError("name")` and `rejectValue(...)` for adding your own errors.

The parameter order is not stylistic — it is required. `BindingResult` must immediately follow the object it describes, because Spring pairs them positionally.

**Which approach I use:** `BindingResult` for server-rendered forms, where you re-display the page with error messages next to the fields. For a REST API I omit it and let `@ControllerAdvice` produce a consistent error body, because scattering `if (bindingResult.hasErrors())` through every endpoint duplicates the same code.

Two extras worth mentioning: **`@Validated`** on the class enables validation on path variables and request parameters (`@RequestParam @Min(1) int page`) and supports validation groups for different rules on create versus update; and a **custom constraint** is straightforward when a business rule needs it:

```java
@Target({ ElementType.FIELD })
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = UniqueEmailValidator.class)
public @interface UniqueEmail {
    String message() default "email already registered";
    Class<?>[] groups() default { };
    Class<? extends Payload>[] payload() default { };
}

public class UniqueEmailValidator implements ConstraintValidator<UniqueEmail, String> {
    @Autowired private EmployeeRepository repository;      // validators can be injected

    @Override
    public boolean isValid(String email, ConstraintValidatorContext context) {
        return email == null || !repository.existsByEmail(email);
    }
}
```

@@@ sp-26 @@@

Since REST is stateless, you cannot keep an `HttpSession`. The identity has to travel with every request, and the standard way is a **JWT bearer token**.

```mermaid
sequenceDiagram
  participant C as Client
  participant A as Auth endpoint
  participant F as JwtAuthenticationFilter
  participant R as Protected resource
  C->>A: POST /api/auth/login {username, password}
  A->>A: authenticate against the DB, verify the BCrypt hash
  A-->>C: 200 {accessToken (15 min), refreshToken (7 days)}
  C->>F: GET /api/employees with Authorization: Bearer <accessToken>
  F->>F: verify signature, expiry, claims
  F->>F: populate SecurityContextHolder
  F->>R: request proceeds
  R-->>C: 200 data
  C->>A: POST /api/auth/refresh {refreshToken} (when the access token expires)
  A-->>C: a new access token
```

**The flow in practice:**

1. The client posts credentials once to `/api/auth/login`.
2. The server verifies them against the database (comparing a BCrypt hash, never a plaintext password) and returns a signed JWT.
3. The client sends `Authorization: Bearer <token>` on every subsequent request.
4. A filter validates the token and populates the `SecurityContext`. No session is created.

```java
@Bean
public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
    return http
        .csrf(csrf -> csrf.disable())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(auth -> auth
            .requestMatchers("/api/auth/**", "/actuator/health").permitAll()
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .anyRequest().authenticated())
        .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
}
```

**Where to store the token on the client** — this is the part interviewers push on, because it is a security decision rather than a coding one:

| Storage | XSS risk | CSRF risk | Notes |
| --- | --- | --- | --- |
| `localStorage` | **Vulnerable** — any injected script can read it | Safe | Common, convenient, and what most tutorials show |
| `sessionStorage` | Vulnerable | Safe | Cleared when the tab closes |
| **`HttpOnly` + `Secure` + `SameSite` cookie** | **Safe** — JavaScript cannot read it | Needs CSRF protection | The most secure option |
| In-memory (a JS variable) | Safest against persistence | Safe | Lost on refresh; pair with a refresh-token cookie |

The pattern I would recommend and defend: a **short-lived access token held in memory** plus a **long-lived refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie**. That way an XSS payload cannot exfiltrate the refresh token, and the access token is too short-lived to be worth much.

**The other pieces of a complete answer:**

- **Short expiry on the access token** (15 minutes) with a refresh endpoint, so a leaked token has a small window.
- **Refresh token rotation** — issue a new refresh token on each use and invalidate the old one, so replay is detectable.
- **Logout.** Because JWTs are self-contained, you cannot truly invalidate one server-side without adding state. The options are a **blocklist of token ids in Redis** with a TTL matching the token expiry, or accepting that logout is client-side deletion plus a short expiry. I would be explicit that this is the main trade-off of stateless auth.
- **HTTPS everywhere**, so the token is never sent in the clear.
- Alternatives worth naming: **OAuth2 / OpenID Connect** with an external provider such as Cognito, Okta or Auth0, which is what I would use rather than hand-rolling auth for anything sensitive; and **API keys** for service-to-service calls.

@@@ sp-27 @@@

AOP (Aspect-Oriented Programming) separates **cross-cutting concerns** — logging, transactions, security, caching, metrics — from business logic. Instead of the same boilerplate appearing at the top and bottom of every method, it is declared once in an aspect and applied by matching a pattern.

The problem it solves:

```java
// Without AOP: the same three concerns smeared through every method
public void createEmployee(Employee employee) {
    log.info("createEmployee start");                     // logging
    long start = System.currentTimeMillis();               // metrics
    if (!securityService.hasRole("ADMIN")) throw new AccessDeniedException();  // security
    try {
        transactionManager.begin();                        // transaction
        repository.save(employee);
        transactionManager.commit();
    } catch (Exception e) {
        transactionManager.rollback();
        throw e;
    } finally {
        log.info("createEmployee took {}ms", System.currentTimeMillis() - start);
    }
}

// With AOP: the method contains only the business logic
@Transactional
@PreAuthorize("hasRole('ADMIN')")
@Timed
public void createEmployee(Employee employee) {
    repository.save(employee);
}
```

**The terminology**, which interviewers do ask for:

| Term | Meaning |
| --- | --- |
| **Aspect** | The module holding the cross-cutting behaviour (`@Aspect`) |
| **Join point** | A point where advice can apply. In Spring AOP, always a **method execution** |
| **Advice** | The action taken: `@Before`, `@After`, `@AfterReturning`, `@AfterThrowing`, `@Around` |
| **Pointcut** | The expression selecting which join points to advise |
| **Target** | The object being advised |
| **Weaving** | Linking aspects to the target. Spring does it at **runtime**, via proxies |

A working aspect:

```java
@Aspect
@Component
@Slf4j
public class PerformanceAspect {

    // Reusable named pointcut
    @Pointcut("within(com.example.service..*)")
    public void serviceLayer() { }

    @Pointcut("@annotation(com.example.annotation.Timed)")
    public void timed() { }

    @Around("serviceLayer() && timed()")
    public Object measure(ProceedingJoinPoint joinPoint) throws Throwable {
        long start = System.nanoTime();
        try {
            return joinPoint.proceed();                 // call the real method
        } finally {
            long ms = (System.nanoTime() - start) / 1_000_000;
            log.info("{} took {}ms", joinPoint.getSignature().toShortString(), ms);
        }
    }

    @AfterThrowing(pointcut = "serviceLayer()", throwing = "error")
    public void onError(JoinPoint joinPoint, Throwable error) {
        log.error("{} failed", joinPoint.getSignature().toShortString(), error);
    }
}
```

Pointcut expression forms worth knowing:

```java
"execution(public * com.example.service.*.*(..))"   // by method signature
"within(com.example.service..*)"                     // any method in this package tree
"@annotation(org.springframework.transaction.annotation.Transactional)"  // annotated methods
"bean(*Service)"                                     // by bean name pattern
"args(java.lang.Long)"                                // by argument types
```

**How Spring implements it, and the limitations that follow** — this is the part that shows real understanding:

Spring AOP is **proxy-based**. At startup, `BeanPostProcessor` wraps advised beans in a proxy: a **JDK dynamic proxy** if the bean implements an interface, otherwise a **CGLIB subclass**. Because interception happens at the proxy boundary:

1. **Self-invocation is not intercepted.** `this.method()` inside the same class bypasses the proxy, which is exactly why `@Transactional` and `@Cacheable` silently do nothing on internal calls.
2. **Only `public` methods** are advised by default, and `final` methods and classes cannot be proxied by CGLIB.
3. **Only method execution** join points are supported — no field access or constructor interception.

For those cases you would use **AspectJ** with compile-time or load-time weaving, which modifies the bytecode and therefore has none of these limits.

**Where I have actually used it:** centralised request/response logging with correlation ids, execution timing for slow-method detection, and auditing who changed what. And I would point out that `@Transactional`, `@Cacheable`, `@Async`, `@Retryable` and Spring Security's method annotations are all AOP — so every Spring developer uses it whether or not they write an `@Aspect`.

@@@ sp-28 @@@

Spring Security is the authentication and authorisation framework for Spring applications. It works as a **chain of servlet filters** that runs before your controllers, so unauthenticated requests never reach business logic.

**Authentication versus authorisation**, the distinction to lead with:
- **Authentication** — who are you? Verifying credentials.
- **Authorisation** — what are you allowed to do? Checking roles and permissions.

```mermaid
flowchart LR
  Req["HTTP request"] --> Chain["FilterChainProxy"]
  Chain --> F1["CorsFilter"]
  F1 --> F2["JwtAuthenticationFilter (custom)"]
  F2 --> F3["UsernamePasswordAuthenticationFilter"]
  F3 --> F4["ExceptionTranslationFilter"]
  F4 --> F5["FilterSecurityInterceptor / AuthorizationFilter"]
  F5 --> Ctl["Controller"]
  F2 --> SCH["SecurityContextHolder: stores Authentication for this thread"]
  F5 --> SCH
```

**The core components:**

| Component | Role |
| --- | --- |
| `SecurityFilterChain` | The ordered list of filters applied to matching requests |
| `AuthenticationManager` | Delegates to providers to authenticate a request |
| `AuthenticationProvider` | Performs the actual check (`DaoAuthenticationProvider` is the usual one) |
| `UserDetailsService` | Loads a user by username from your data store |
| `PasswordEncoder` | Hashes and verifies passwords — BCrypt by default |
| `SecurityContextHolder` | A `ThreadLocal` holding the current `Authentication` |
| `GrantedAuthority` | A role or permission held by the principal |

A modern configuration, using the component-based style that replaced `WebSecurityConfigurerAdapter`:

```java
@Configuration
@EnableWebSecurity
@EnableMethodSecurity                          // enables @PreAuthorize
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtFilter;
    private final UserDetailsService userDetailsService;

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        return http
            .csrf(csrf -> csrf.disable())                     // stateless API: no CSRF token needed
            .cors(cors -> cors.configurationSource(corsSource()))
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/**", "/actuator/health").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/employees/**").hasAnyRole("USER", "ADMIN")
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .anyRequest().authenticated())
            .exceptionHandling(e -> e
                .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
            .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
            .build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();      // never store plaintext or a plain hash
    }

    @Bean
    public AuthenticationManager authenticationManager(HttpSecurity http) throws Exception {
        return http.getSharedObject(AuthenticationManagerBuilder.class)
                .userDetailsService(userDetailsService)
                .passwordEncoder(passwordEncoder())
                .and()
                .build();
    }
}
```

**Method-level security** for finer-grained rules, including ownership checks:

```java
@PreAuthorize("hasRole('ADMIN')")
public void deleteEmployee(Long id) { }

@PreAuthorize("hasRole('ADMIN') or #id == authentication.principal.id")
public EmployeeDto getEmployee(Long id) { }        // admins, or the employee themselves

@PostAuthorize("returnObject.departmentId == authentication.principal.departmentId")
public EmployeeDto find(Long id) { }
```

Reading the current user:

```java
Authentication auth = SecurityContextHolder.getContext().getAuthentication();
String username = auth.getName();

// or inject it directly
@GetMapping("/me")
public EmployeeDto me(@AuthenticationPrincipal UserDetails user) { }
```

**What it protects against out of the box**, which is worth listing: CSRF (for session-based apps), session fixation, clickjacking via `X-Frame-Options`, and it adds HSTS and other security headers. It also handles password hashing properly, which is where hand-rolled security usually fails.

**What I would say about our project:** stateless JWT authentication with a custom filter, BCrypt-hashed passwords, role-based authorisation at the endpoint level plus `@PreAuthorize` for ownership rules, token validation at the API gateway so downstream services can trust the request, and CORS configured for the Angular origin.

@@@ sp-29 @@@

A JWT (JSON Web Token) is a signed, self-contained token. Because the server can verify it from the signature alone, no session lookup is needed — which is what makes stateless REST authentication possible.

**Structure** — three Base64URL-encoded parts joined by dots:

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZGFAZXhhbXBsZS5jb20iLCJyb2xlcyI6WyJST0xFX1VTRVIiXSwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE3MDAwMDA5MDB9.signature
```

| Part | Contents |
| --- | --- |
| **Header** | `{ "alg": "HS256", "typ": "JWT" }` — the signing algorithm |
| **Payload** | Claims: `sub`, `iat`, `exp`, `iss`, plus custom claims like roles |
| **Signature** | `HMACSHA256(base64(header) + "." + base64(payload), secret)` |

The critical point: the payload is **encoded, not encrypted**. Anyone can decode and read it, so a JWT must never contain a password or sensitive data. The signature guarantees integrity — that the claims have not been tampered with — not confidentiality.

**The full flow:**

```mermaid
sequenceDiagram
  participant C as Client
  participant AC as AuthController
  participant AM as AuthenticationManager
  participant DB as Database
  participant JF as JwtAuthenticationFilter
  participant API as Protected controller
  C->>AC: POST /api/auth/login {username, password}
  AC->>AM: authenticate(UsernamePasswordAuthenticationToken)
  AM->>DB: UserDetailsService.loadUserByUsername
  DB-->>AM: UserDetails with the BCrypt hash
  AM->>AM: PasswordEncoder.matches(raw, hash)
  AM-->>AC: authenticated Authentication
  AC->>AC: generate the JWT, signing with the secret
  AC-->>C: {accessToken, refreshToken}
  C->>JF: GET /api/employees, Authorization: Bearer <token>
  JF->>JF: parse, verify signature and expiry
  JF->>JF: SecurityContextHolder.setAuthentication(...)
  JF->>API: proceed
  API-->>C: 200 data
```

**1. Generating the token on login:**

```java
@Service
public class JwtService {

    @Value("${security.jwt.secret}")          // from AWS Secrets Manager, never hard coded
    private String secret;

    @Value("${security.jwt.expiration-ms}")
    private long expirationMs;                 // 900000 = 15 minutes

    public String generateToken(UserDetails user) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(user.getUsername())
                .claim("roles", user.getAuthorities().stream()
                        .map(GrantedAuthority::getAuthority).toList())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(expirationMs)))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    public boolean isValid(String token, UserDetails user) {
        Claims claims = parse(token);
        return claims.getSubject().equals(user.getUsername())
                && claims.getExpiration().after(new Date());
    }

    public Claims parse(String token) {
        return Jwts.parser()
                .verifyWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .build()
                .parseSignedClaims(token)      // throws if the signature or expiry is bad
                .getPayload();
    }
}
```

**2. The filter that validates it on every request:**

```java
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserDetailsService userDetailsService;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith("Bearer ")) {
            chain.doFilter(request, response);     // no token: let the authorisation filter reject it
            return;
        }

        try {
            String token = header.substring(7);
            String username = jwtService.parse(token).getSubject();

            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails user = userDetailsService.loadUserByUsername(username);
                if (jwtService.isValid(token, user)) {
                    var authentication = new UsernamePasswordAuthenticationToken(
                            user, null, user.getAuthorities());
                    authentication.setDetails(new WebAuthenticationDetailsSource()
                            .buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            }
        } catch (JwtException e) {
            SecurityContextHolder.clearContext();   // invalid token: stay anonymous
        }

        chain.doFilter(request, response);
    }
}
```

**3. Registering it before the username/password filter:**

```java
http.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
```

**Answers to the follow-ups this always triggers:**

**How is the token generated?** On successful authentication, the server builds the claims (subject, roles, issued-at, expiry) and signs them with a secret using HMAC-SHA256 — or with a private key using RS256, which is what you want in microservices, because each service can verify with the public key without holding the signing secret.

**Where is the token stored?** Client-side. Not on the server — that is the point. Either `localStorage` (convenient, but readable by any XSS payload) or, better, an `HttpOnly`, `Secure`, `SameSite` cookie that JavaScript cannot touch.

**How and where is it used?** Sent in the `Authorization: Bearer <token>` header on every request. In our architecture the API gateway validates it once at the edge, and downstream services trust the propagated identity.

**Extending it — the parts I would raise myself:**

- **Short-lived access tokens (15 min) plus a refresh token**, so a leak has a small window.
- **Revocation is the hard part.** A self-contained token cannot be invalidated without server state. The practical answer is a Redis blocklist of token ids (`jti`) with a TTL equal to the remaining expiry, accepting that this reintroduces a little state in exchange for real logout.
- **RS256 over HS256** in a distributed system, so only the auth service can mint tokens.
- **HTTPS only**, and never put sensitive data in the payload since it is only encoded.

@@@ sp-30 @@@

| | Unit test | Integration test |
| --- | --- | --- |
| Scope | One class or method in isolation | Several components working together |
| Dependencies | **Mocked** | Real, or close to real |
| Speed | Milliseconds | Seconds |
| Spring context | Not loaded | Loaded |
| Database | None | Real, in-memory, or Testcontainers |
| Finds | Logic errors | Wiring, configuration and contract errors |
| Quantity | Many | Fewer |

**A unit test** isolates one unit and mocks everything it depends on. No Spring, no database, no HTTP:

```java
@ExtendWith(MockitoExtension.class)
class EmployeeServiceTest {

    @Mock  private EmployeeRepository repository;
    @Mock  private NotificationClient notifications;
    @InjectMocks private EmployeeService service;

    @Test
    void shouldThrowWhenEmployeeMissing() {
        when(repository.findById(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(1L))
                .isInstanceOf(ResourceNotFoundException.class);

        verifyNoInteractions(notifications);
    }
}
```

**An integration test** exercises real collaboration. Spring gives you several slices, so you load only what you need:

```java
// Full application context plus a real HTTP server
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
class EmployeeIntegrationTest {

    @Autowired private MockMvc mockMvc;

    @Test
    void shouldCreateAndFetchEmployee() throws Exception {
        mockMvc.perform(post("/api/employees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                 { "name": "Ada", "email": "ada@example.com", "salary": 120000 }
                                 """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Ada"));
    }
}

// Web layer only: controller, JSON serialisation and validation, with the service mocked
@WebMvcTest(EmployeeController.class)
class EmployeeControllerTest {
    @Autowired private MockMvc mockMvc;
    @MockBean  private EmployeeService service;
}

// Persistence layer only: real JPA against an in-memory database, rolled back per test
@DataJpaTest
class EmployeeRepositoryTest {
    @Autowired private EmployeeRepository repository;
}
```

The slice annotations matter because a full `@SpringBootTest` for every test is slow. `@WebMvcTest` and `@DataJpaTest` load a fraction of the context.

**The testing pyramid** is how I would frame the balance: many fast unit tests at the base, fewer integration tests in the middle, very few end-to-end tests at the top. Unit tests tell you a method's logic is right; integration tests tell you the pieces are wired correctly — and most production bugs I have seen were wiring or configuration, not logic, which is why both layers are necessary.

For integration tests that need a real database I would mention **Testcontainers**, which spins up an actual PostgreSQL or MySQL in Docker for the test run. That avoids the classic problem where tests pass against H2 and fail in production because the SQL dialect differs.

@@@ sp-31 @@@

The stack I use is **JUnit 5** as the test framework, **Mockito** for mocking, **AssertJ** for assertions, and Spring Boot's test support for integration tests. `spring-boot-starter-test` bundles all of it.

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-test</artifactId>
    <scope>test</scope>
    <!-- JUnit 5, Mockito, AssertJ, Hamcrest, JSONassert, JsonPath, Spring Test -->
</dependency>
```

**Mockito** creates test doubles so a unit under test can be isolated:

```java
@ExtendWith(MockitoExtension.class)
class EmployeeServiceTest {

    @Mock  private EmployeeRepository repository;
    @Spy   private AuditService auditService;         // real object, selectively stubbed
    @InjectMocks private EmployeeService service;      // mocks injected into this

    @Captor private ArgumentCaptor<Employee> employeeCaptor;

    @Test
    void shouldSaveWithNormalisedEmail() {
        Employee saved = new Employee(1L, "Ada", "ada@example.com");
        when(repository.save(any(Employee.class))).thenReturn(saved);

        service.create(new CreateEmployeeRequest("Ada", "ADA@EXAMPLE.COM", TEN_THOUSAND));

        verify(repository).save(employeeCaptor.capture());
        assertThat(employeeCaptor.getValue().getEmail()).isEqualTo("ada@example.com");
    }

    @Test
    void shouldThrowWhenMissing() {
        when(repository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(99L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("99");

        verify(repository, never()).save(any());
    }
}
```

The Mockito API I actually use:

```java
when(mock.method()).thenReturn(value);
when(mock.method()).thenThrow(new RuntimeException());
when(mock.method()).thenAnswer(invocation -> invocation.getArgument(0));
doThrow(new RuntimeException()).when(mock).voidMethod();
doNothing().when(mock).voidMethod();

verify(mock).method();
verify(mock, times(2)).method();
verify(mock, never()).method();
verify(mock, atLeastOnce()).method();
verifyNoMoreInteractions(mock);

any(), anyString(), anyLong(), eq("literal"), argThat(x -> x.getId() > 0);
```

**In a Spring context**, `@MockBean` replaces a bean in the application context rather than injecting into a plain object:

```java
@WebMvcTest(EmployeeController.class)
class EmployeeControllerTest {
    @Autowired private MockMvc mockMvc;
    @MockBean  private EmployeeService service;      // swapped into the context

    @Test
    void shouldReturn404WhenMissing() throws Exception {
        when(service.findById(99L)).thenThrow(new ResourceNotFoundException("Employee", 99L));

        mockMvc.perform(get("/api/employees/99"))
                .andExpect(status().isNotFound());
    }
}
```

Note the distinction, since it is a likely follow-up: **`@Mock` is plain Mockito** and needs no Spring context, while **`@MockBean` is Spring** and replaces a bean definition — which means it also invalidates the cached context, so overusing it slows the suite down.

The other tools I would name: **Testcontainers** for integration tests against a real database, **WireMock** for stubbing external HTTP services, **JaCoCo** for coverage, and **Spring Cloud Contract** or Pact for consumer-driven contract testing between microservices.

@@@ sp-32 @@@

The annotations split into two groups: plain Mockito, and Spring's test integration.

**Mockito annotations:**

| Annotation | Purpose |
| --- | --- |
| `@Mock` | A fully stubbed double; every method returns a default (null, 0, false) until stubbed |
| `@Spy` | A **real** object where you can stub individual methods; unstubbed calls run the real code |
| `@InjectMocks` | The class under test, with `@Mock`/`@Spy` fields injected into it |
| `@Captor` | An `ArgumentCaptor` for asserting on arguments passed to a mock |
| `@ExtendWith(MockitoExtension.class)` | JUnit 5 wiring that processes the annotations (`@RunWith(MockitoJUnitRunner.class)` in JUnit 4) |

```java
@ExtendWith(MockitoExtension.class)
class OrderServiceTest {

    @Mock  private PaymentGateway gateway;
    @Mock  private OrderRepository repository;
    @Spy   private PricingCalculator calculator = new PricingCalculator();
    @InjectMocks private OrderService service;
    @Captor private ArgumentCaptor<Order> orderCaptor;

    @Test
    void shouldChargeDiscountedTotal() {
        doReturn(new BigDecimal("90")).when(calculator).applyDiscount(any());   // stub one method
        when(gateway.charge(any())).thenReturn(PaymentResult.approved());

        service.place(anOrder());

        verify(repository).save(orderCaptor.capture());
        assertThat(orderCaptor.getValue().status()).isEqualTo(PAID);
    }
}
```

**`@Mock` versus `@Spy`** is the distinction most worth being clear on: a mock has no real behaviour at all, whereas a spy wraps a real instance and only replaces what you explicitly stub. I use `@Spy` sparingly — usually to stub one awkward method on a class whose other behaviour I want to keep.

**Spring test annotations** that sit alongside them:

| Annotation | Purpose |
| --- | --- |
| `@MockBean` | Replace a bean in the Spring context with a Mockito mock |
| `@SpyBean` | Wrap an existing context bean in a spy |
| `@SpringBootTest` | Load the full application context |
| `@WebMvcTest` | Web slice only, with `MockMvc` auto-configured |
| `@DataJpaTest` | Persistence slice, in-memory DB, transactional and rolled back |
| `@TestConfiguration` | Extra beans just for the test |

**JUnit 5 annotations** for completeness, since they are usually asked in the same breath: `@Test`, `@BeforeEach`, `@AfterEach`, `@BeforeAll`, `@AfterAll`, `@DisplayName`, `@Disabled`, `@Nested`, `@ParameterizedTest` with `@ValueSource` or `@CsvSource`, and `@Tag`.

Two behaviours worth knowing about `MockitoExtension`: it enforces **strict stubbing**, so an unused `when(...)` fails the test — which is genuinely useful for catching stale stubs — and it resets mocks between tests automatically, so no manual teardown is needed.

@@@ sp-33 @@@

Both stub a method to return a value. The difference is whether the real method gets called during stubbing, which only matters for spies.

```java
// thenReturn: the mock's method is CALLED to set up the stub
when(mock.getValue()).thenReturn("stubbed");

// doReturn: nothing is invoked on the object
doReturn("stubbed").when(mock).getValue();
```

| | `when(...).thenReturn(...)` | `doReturn(...).when(...)` |
| --- | --- | --- |
| Invokes the real method while stubbing | **Yes** | **No** |
| Type safe at compile time | **Yes** | No — takes `Object` |
| Works on a `@Spy` safely | Risky | **Yes** |
| Works for `void` methods | No | Yes (`doNothing`, `doThrow`) |
| Readability | Better | Slightly clunky |

**Where it actually matters — spies.** With `@Mock` both forms behave the same, because a mock has no real implementation to run. With `@Spy` there is a real object, and `when()` calls its method for real:

```java
List<String> spy = spy(new ArrayList<>());

// Calls the REAL get(0) on an empty list first -> IndexOutOfBoundsException
when(spy.get(0)).thenReturn("first");

// Never touches the real method -> works
doReturn("first").when(spy).get(0);
```

That is the canonical example, and the same trap appears with a spy whose method opens a connection, charges a card, or throws because the object is not fully set up.

**`void` methods** are the other case where `when()` is simply not available, because there is no return value to wrap:

```java
doNothing().when(auditService).record(any());
doThrow(new IllegalStateException()).when(auditService).record(any());
doAnswer(invocation -> { log.info("called"); return null; }).when(auditService).record(any());
```

**Which I use:** `when().thenReturn()` by default, because it is compile-time type safe — passing the wrong type is caught by the compiler, whereas `doReturn` accepts `Object` and fails at runtime. I switch to `doReturn().when()` for spies, `void` methods, and the occasional case where the real method has side effects during setup.

@@@ sp-34 @@@

**JaCoCo** is the standard for Java, and what I have used. It instruments bytecode and produces HTML, XML and CSV reports.

```xml
<plugin>
    <groupId>org.jacoco</groupId>
    <artifactId>jacoco-maven-plugin</artifactId>
    <version>0.8.12</version>
    <executions>
        <execution>
            <goals><goal>prepare-agent</goal></goals>
        </execution>
        <execution>
            <id>report</id>
            <phase>test</phase>
            <goals><goal>report</goal></goals>
        </execution>
        <execution>
            <id>check-coverage</id>
            <goals><goal>check</goal></goals>
            <configuration>
                <rules>
                    <rule>
                        <element>BUNDLE</element>
                        <limits>
                            <limit>
                                <counter>LINE</counter>
                                <value>COVEREDRATIO</value>
                                <minimum>0.80</minimum>     <!-- fail the build under 80% -->
                            </limit>
                        </limits>
                    </rule>
                </rules>
            </configuration>
        </execution>
    </executions>
</plugin>
```

`mvn clean test` then writes the report to `target/site/jacoco/index.html`.

**The full list of tools:**

| Tool | Notes |
| --- | --- |
| **JaCoCo** | The de facto standard; Maven and Gradle plugins, CI friendly |
| **SonarQube / SonarCloud** | Consumes JaCoCo output and adds trends, quality gates and code smells. This is what we had in the pipeline |
| **Cobertura** | Older, largely superseded by JaCoCo |
| **IntelliJ IDEA coverage runner** | Built in — right-click "Run with Coverage" for instant local feedback |
| **Eclipse EclEmma** | The Eclipse equivalent, built on JaCoCo |
| **Codecov / Coveralls** | Hosted services that comment coverage deltas on pull requests |
| **Istanbul / nyc** | The JavaScript equivalent, if asked about the front end |

**The metrics JaCoCo reports**, which is a natural follow-up:

- **Line coverage** — lines executed.
- **Branch coverage** — whether both sides of each `if` and `switch` were taken. Stricter and more meaningful than line coverage.
- **Instruction, method and class coverage**.
- **Cyclomatic complexity** coverage.

**How it fits into CI/CD**, which is the answer they usually want: JaCoCo runs during `mvn test` in the Jenkins pipeline, the report is published to SonarQube, and a **quality gate** fails the build if coverage on new code drops below the threshold. That prevents coverage eroding over time and blocks the merge rather than just reporting a number.

**The opinion I would add**, because it shows judgement: coverage is a necessary but not sufficient metric. 100% line coverage with no assertions proves nothing, and chasing a number produces tests written for the tool rather than for correctness. I care more about **branch** coverage on business logic and about whether the tests actually assert meaningful behaviour. We targeted around 80% and deliberately excluded DTOs, configuration classes and generated code from the calculation.

@@@ sp-35 @@@

**`@Profile`** is the annotation for conditionally registering beans per environment, and it pairs with the `spring.profiles.active` property that selects which configuration files load.

```java
@Configuration
public class DataSourceConfig {

    @Bean
    @Profile("dev")
    public DataSource devDataSource() {
        return new EmbeddedDatabaseBuilder().setType(EmbeddedDatabaseType.H2).build();
    }

    @Bean
    @Profile("prod")
    public DataSource prodDataSource() {
        return DataSourceBuilder.create().url(prodUrl).build();
    }

    @Bean
    @Profile("!prod")                     // any profile except prod
    public MockPaymentGateway mockGateway() {
        return new MockPaymentGateway();
    }

    @Bean
    @Profile({ "dev", "test" })           // either
    public DataLoader sampleData() {
        return new DataLoader();
    }
}
```

It works on `@Component` classes too:

```java
@Service
@Profile("prod")
public class SesEmailService implements EmailService { }

@Service
@Profile("!prod")
public class LoggingEmailService implements EmailService { }   // logs instead of sending
```

**Profile-specific configuration files** are the other half of the mechanism. Spring Boot loads `application.yml` first, then overlays `application-{profile}.yml`:

```
src/main/resources/
├── application.yml            # shared defaults
├── application-dev.yml
├── application-test.yml
├── application-uat.yml
└── application-prod.yml
```

```yaml
# application.yml
spring:
  profiles:
    active: ${SPRING_PROFILES_ACTIVE:dev}    # env var wins, dev as the fallback

# application-prod.yml
spring:
  datasource:
    url: ${DB_URL}
    password: ${DB_PASSWORD}                  # from AWS Secrets Manager
  jpa:
    hibernate:
      ddl-auto: validate                      # never create or update in prod
logging:
  level:
    root: WARN
```

**Activating a profile** — several ways, which matters because it is how the same artifact runs in every environment:

```bash
java -jar app.jar --spring.profiles.active=prod          # command line argument
java -Dspring.profiles.active=prod -jar app.jar          # system property
SPRING_PROFILES_ACTIVE=prod java -jar app.jar            # environment variable
```

The environment-variable form is the one to highlight: in a containerised deployment, the ECS task definition or Kubernetes deployment sets `SPRING_PROFILES_ACTIVE`, so **one immutable image** is promoted from dev to test to prod with no rebuild. That is the point of profiles in a CI/CD pipeline.

In tests, `@ActiveProfiles`:

```java
@SpringBootTest
@ActiveProfiles("test")
class EmployeeIntegrationTest { }
```

Reading the active profiles at runtime, and the related conditional annotations:

```java
@Autowired private Environment environment;
environment.getActiveProfiles();
environment.acceptsProfiles(Profiles.of("prod"));
```

```java
@ConditionalOnProperty(name = "feature.audit.enabled", havingValue = "true")
@ConditionalOnMissingBean
@ConditionalOnClass(RedisTemplate.class)
```

Those give finer-grained control than a profile when the switch is a feature flag rather than an environment.

@@@ sp-36 @@@

**Jasypt** (Java Simplified Encryption) is a library that lets you keep **encrypted values in your configuration files**, decrypting them at startup. It solves the problem of database passwords and API keys sitting in plaintext in `application.yml` inside your Git repository.

```xml
<dependency>
    <groupId>com.github.ulisesbocchio</groupId>
    <artifactId>jasypt-spring-boot-starter</artifactId>
    <version>3.0.5</version>
</dependency>
```

Encrypted values go in the config wrapped in `ENC(...)`:

```yaml
spring:
  datasource:
    url: jdbc:mysql://localhost:3306/employees
    username: app_user
    password: ENC(G6N718UuyPE5bHyWKyuLQSm02auQPUtm)     # encrypted, safe to commit

jasypt:
  encryptor:
    algorithm: PBEWITHHMACSHA512ANDAES_256
    iv-generator-classname: org.jasypt.iv.RandomIvGenerator
```

The decryption password is supplied at runtime, never committed:

```bash
java -jar app.jar -Djasypt.encryptor.password=$JASYPT_SECRET
# or
export JASYPT_ENCRYPTOR_PASSWORD=secret && java -jar app.jar
```

Generating an encrypted value:

```bash
mvn jasypt:encrypt-value -Djasypt.encryptor.password=secret -Djasypt.plugin.value="myDbPassword"
```

You can also encrypt with a custom bean if you need control over the algorithm and key derivation:

```java
@Bean("jasyptStringEncryptor")
public StringEncryptor stringEncryptor() {
    PooledPBEStringEncryptor encryptor = new PooledPBEStringEncryptor();
    SimpleStringPBEConfig config = new SimpleStringPBEConfig();
    config.setPassword(System.getenv("JASYPT_ENCRYPTOR_PASSWORD"));
    config.setAlgorithm("PBEWITHHMACSHA512ANDAES_256");
    config.setKeyObtentionIterations("1000");
    config.setIvGeneratorClassName("org.jasypt.iv.RandomIvGenerator");
    encryptor.setConfig(config);
    return encryptor;
}
```

**The critical caveat, which is what makes this a thoughtful answer:** Jasypt moves the problem rather than eliminating it. You now have to protect the *master password*, and if it leaks, every encrypted value is exposed. It is a meaningful improvement over plaintext in Git, but it is not a secrets manager.

So how I would position it: Jasypt is a reasonable choice for a simple deployment or a legacy application where introducing infrastructure is not practical. For anything on a cloud platform I would use a proper secrets service instead:

| Approach | Notes |
| --- | --- |
| **AWS Secrets Manager** | What we used. Automatic rotation, IAM-controlled access, audited via CloudTrail |
| **AWS Systems Manager Parameter Store** | Cheaper, `SecureString` parameters, good for non-rotating config |
| **HashiCorp Vault** | Cloud-agnostic, dynamic short-lived credentials, leasing |
| **Spring Cloud Config Server** with encryption | Centralised config across microservices |
| **Kubernetes Secrets** | Convenient, but only base64-encoded at rest unless you enable encryption or use an external secrets operator |
| **Environment variables** | Better than committed plaintext, but visible in the process list and easy to leak into logs |
| **Jasypt** | Encrypted values in the repo; simplest to adopt, weakest guarantees |

The genuine advantage of Secrets Manager over Jasypt is that the application holds **no key at all** — it authenticates with its IAM role, and the platform grants access. Nothing secret is ever committed or passed on the command line.
