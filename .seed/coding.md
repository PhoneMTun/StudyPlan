@@@ code-01 @@@

This is a live-coding exercise, so the order I build in matters as much as the final code. I would talk through it in this sequence: dependencies, package structure, entity, repository, DTOs, service, controller, exception handling, configuration, then demonstrate all five endpoints in Postman.

## 1. The project and dependencies

Generated from `start.spring.io` with Java 21, Maven, and Spring Boot 3.x.

```xml
<project>
  <parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>3.3.4</version>
  </parent>

  <groupId>com.example</groupId>
  <artifactId>employee-service</artifactId>
  <version>1.0.0</version>

  <properties>
    <java.version>21</java.version>
  </properties>

  <dependencies>
    <!-- REST endpoints, embedded Tomcat, Jackson -->
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
    </dependency>

    <!-- Hibernate + Spring Data JPA -->
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-data-jpa</artifactId>
    </dependency>

    <!-- Bean Validation: @NotBlank, @Email, @Valid -->
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-validation</artifactId>
    </dependency>

    <!-- In-memory DB for local dev and tests -->
    <dependency>
      <groupId>com.h2database</groupId>
      <artifactId>h2</artifactId>
      <scope>runtime</scope>
    </dependency>

    <!-- MySQL for the real environment -->
    <dependency>
      <groupId>com.mysql</groupId>
      <artifactId>mysql-connector-j</artifactId>
      <scope>runtime</scope>
    </dependency>

    <!-- Removes getter/setter/constructor boilerplate -->
    <dependency>
      <groupId>org.projectlombok</groupId>
      <artifactId>lombok</artifactId>
      <optional>true</optional>
    </dependency>

    <!-- /actuator/health for the ECS load balancer health check -->
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-actuator</artifactId>
    </dependency>

    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-test</artifactId>
      <scope>test</scope>
    </dependency>
  </dependencies>

  <build>
    <plugins>
      <plugin>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-maven-plugin</artifactId>
      </plugin>
    </plugins>
  </build>
</project>
```

I would say out loud **why** each starter is there rather than just pasting it — `starter-web` for the REST layer, `starter-data-jpa` for Hibernate and the repository abstraction, `starter-validation` because Bean Validation is *not* included in `starter-web` in Boot 3 (a common gotcha), and `starter-actuator` because a container needs a health endpoint.

## 2. Package structure — MVC layering

```
com.example.employeeservice
├── EmployeeServiceApplication.java
├── controller
│   └── EmployeeController.java
├── service
│   ├── EmployeeService.java              (interface)
│   └── impl
│       └── EmployeeServiceImpl.java
├── repository
│   └── EmployeeRepository.java
├── domain
│   └── Employee.java                     (JPA entity)
├── dto
│   ├── EmployeeRequest.java              (inbound)
│   └── EmployeeResponse.java             (outbound)
├── mapper
│   └── EmployeeMapper.java
└── exception
    ├── ResourceNotFoundException.java
    ├── DuplicateEmailException.java
    ├── ApiError.java
    └── GlobalExceptionHandler.java
```

The point I would make explicitly: each layer talks only to the one below it. The controller knows nothing about JPA, and the repository knows nothing about HTTP. That separation is what makes the service unit-testable without a web context or a database.

```mermaid
flowchart LR
  Client["Postman / Angular"] -->|"JSON over HTTP"| C["@RestController<br/>EmployeeController"]
  C -->|"DTO"| S["@Service<br/>EmployeeServiceImpl"]
  S -->|"Entity"| R["@Repository<br/>EmployeeRepository"]
  R -->|"JPA / Hibernate"| DB[(("H2 / MySQL"))]
  S -->|"maps entity to DTO"| C
  C -->|"ResponseEntity&lt;T&gt;"| Client
```

## 3. The entity

```java
package com.example.employeeservice.domain;

import jakarta.persistence.*;
import lombok.*;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(
    name = "employees",
    uniqueConstraints = @UniqueConstraint(name = "uk_employees_email", columnNames = "email"),
    indexes = @Index(name = "idx_employees_department", columnList = "department")
)
@Getter @Setter
@NoArgsConstructor                        // JPA requires a no-arg constructor
@AllArgsConstructor
@Builder
public class Employee {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "first_name", nullable = false, length = 50)
    private String firstName;

    @Column(name = "last_name", nullable = false, length = 50)
    private String lastName;

    @Column(nullable = false, unique = true, length = 120)
    private String email;

    @Column(length = 60)
    private String department;

    @Column(precision = 12, scale = 2)     // BigDecimal for money, never double
    private BigDecimal salary;

    @Enumerated(EnumType.STRING)           // STRING, not ORDINAL — ordinal breaks on reorder
    @Column(nullable = false, length = 20)
    private EmploymentStatus status;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
        if (this.status == null) this.status = EmploymentStatus.ACTIVE;
    }

    @PreUpdate
    void onUpdate() { this.updatedAt = Instant.now(); }

    public enum EmploymentStatus { ACTIVE, ON_LEAVE, TERMINATED }
}
```

Three choices I would justify while typing: **`BigDecimal` for salary**, because `double` cannot represent decimal money exactly; **`EnumType.STRING`**, because `ORDINAL` stores an integer index and silently corrupts data if anyone reorders the enum; and a **unique constraint on email at the database level**, not just a validation annotation, because validation can be bypassed and only the database can actually guarantee uniqueness under concurrency.

## 4. The repository

```java
package com.example.employeeservice.repository;

import com.example.employeeservice.domain.Employee;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface EmployeeRepository extends JpaRepository<Employee, Long> {

    // Derived query methods — Spring Data generates the implementation from the name
    Optional<Employee> findByEmail(String email);

    boolean existsByEmail(String email);

    boolean existsByEmailAndIdNot(String email, Long id);   // for update: exclude self

    List<Employee> findByDepartmentIgnoreCase(String department);

    Page<Employee> findByDepartmentIgnoreCase(String department, Pageable pageable);

    @Query("""
           SELECT e FROM Employee e
           WHERE LOWER(e.firstName) LIKE LOWER(CONCAT('%', :term, '%'))
              OR LOWER(e.lastName)  LIKE LOWER(CONCAT('%', :term, '%'))
           """)
    Page<Employee> search(String term, Pageable pageable);
}
```

Worth noting out loud: I write **no implementation class**. Spring Data creates a proxy at runtime and derives the query from the method name. `@Repository` is technically optional on a `JpaRepository` interface, but I keep it for clarity and it makes the layer's intent explicit.

## 5. DTOs — and why they matter

```java
package com.example.employeeservice.dto;

import com.example.employeeservice.domain.Employee.EmploymentStatus;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;

// Java record: immutable, no boilerplate
public record EmployeeRequest(

    @NotBlank(message = "First name is required")
    @Size(max = 50, message = "First name must be at most 50 characters")
    String firstName,

    @NotBlank(message = "Last name is required")
    @Size(max = 50)
    String lastName,

    @NotBlank(message = "Email is required")
    @Email(message = "Email must be a valid address")
    @Size(max = 120)
    String email,

    @Size(max = 60)
    String department,

    @NotNull(message = "Salary is required")
    @DecimalMin(value = "0.0", inclusive = false, message = "Salary must be positive")
    @Digits(integer = 10, fraction = 2)
    BigDecimal salary,

    EmploymentStatus status
) {}
```

```java
package com.example.employeeservice.dto;

import com.example.employeeservice.domain.Employee.EmploymentStatus;
import java.math.BigDecimal;
import java.time.Instant;

public record EmployeeResponse(
    Long id,
    String firstName,
    String lastName,
    String fullName,               // a derived field — the API shape need not match the table
    String email,
    String department,
    BigDecimal salary,
    EmploymentStatus status,
    Instant createdAt,
    Instant updatedAt
) {}
```

**Why not just return the entity?** This is the design question an interviewer is most likely to probe, so I would volunteer the reasoning:

1. **The API contract decouples from the schema.** Renaming a column does not break clients.
2. **No accidental exposure.** An entity may hold a password hash, an internal flag, or an audit field; a DTO exposes exactly what you choose.
3. **No lazy-loading serialisation problems.** Serialising an entity with a lazy association triggers `LazyInitializationException` or, worse, an unbounded object graph. This is one of the most common real-world Spring Boot bugs.
4. **Validation belongs on input, not on the persistence model.**
5. **A client cannot set fields it should not** — `id`, `createdAt`, or `status` on creation.

## 6. The mapper

```java
package com.example.employeeservice.mapper;

import com.example.employeeservice.domain.Employee;
import com.example.employeeservice.dto.*;
import org.springframework.stereotype.Component;

@Component
public class EmployeeMapper {

    public Employee toEntity(EmployeeRequest request) {
        return Employee.builder()
                .firstName(request.firstName().trim())
                .lastName(request.lastName().trim())
                .email(request.email().trim().toLowerCase())
                .department(request.department())
                .salary(request.salary())
                .status(request.status() != null
                        ? request.status()
                        : Employee.EmploymentStatus.ACTIVE)
                .build();
    }

    // Mutates the managed entity in place, so the JPA dirty check picks it up
    public void updateEntity(Employee employee, EmployeeRequest request) {
        employee.setFirstName(request.firstName().trim());
        employee.setLastName(request.lastName().trim());
        employee.setEmail(request.email().trim().toLowerCase());
        employee.setDepartment(request.department());
        employee.setSalary(request.salary());
        if (request.status() != null) employee.setStatus(request.status());
    }

    public EmployeeResponse toResponse(Employee e) {
        return new EmployeeResponse(
                e.getId(), e.getFirstName(), e.getLastName(),
                e.getFirstName() + " " + e.getLastName(),
                e.getEmail(), e.getDepartment(), e.getSalary(),
                e.getStatus(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }
}
```

## 7. The service layer

```java
package com.example.employeeservice.service;

import com.example.employeeservice.dto.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface EmployeeService {
    EmployeeResponse create(EmployeeRequest request);
    EmployeeResponse getById(Long id);
    Page<EmployeeResponse> getAll(Pageable pageable);
    EmployeeResponse update(Long id, EmployeeRequest request);
    void delete(Long id);
}
```

```java
package com.example.employeeservice.service.impl;

import com.example.employeeservice.domain.Employee;
import com.example.employeeservice.dto.*;
import com.example.employeeservice.exception.*;
import com.example.employeeservice.mapper.EmployeeMapper;
import com.example.employeeservice.repository.EmployeeRepository;
import com.example.employeeservice.service.EmployeeService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor                        // constructor injection, no @Autowired needed
@Slf4j
@Transactional(readOnly = true)                 // safe default; writes override it
public class EmployeeServiceImpl implements EmployeeService {

    private final EmployeeRepository repository;
    private final EmployeeMapper mapper;

    @Override
    @Transactional                               // read-write for this method
    public EmployeeResponse create(EmployeeRequest request) {
        String email = request.email().trim().toLowerCase();

        if (repository.existsByEmail(email)) {
            throw new DuplicateEmailException(email);
        }

        Employee saved = repository.save(mapper.toEntity(request));
        log.info("Created employee id={} email={}", saved.getId(), saved.getEmail());
        return mapper.toResponse(saved);
    }

    @Override
    public EmployeeResponse getById(Long id) {
        return repository.findById(id)
                .map(mapper::toResponse)
                .orElseThrow(() -> new ResourceNotFoundException("Employee", id));
    }

    @Override
    public Page<EmployeeResponse> getAll(Pageable pageable) {
        return repository.findAll(pageable).map(mapper::toResponse);
    }

    @Override
    @Transactional
    public EmployeeResponse update(Long id, EmployeeRequest request) {
        Employee employee = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Employee", id));

        String email = request.email().trim().toLowerCase();
        if (repository.existsByEmailAndIdNot(email, id)) {
            throw new DuplicateEmailException(email);
        }

        mapper.updateEntity(employee, request);
        // No explicit save() needed — the entity is managed, and the dirty check
        // flushes the UPDATE on transaction commit. I would call this out.
        return mapper.toResponse(employee);
    }

    @Override
    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("Employee", id);
        }
        repository.deleteById(id);
        log.info("Deleted employee id={}", id);
    }
}
```

Four things I would say aloud here, because they are exactly what separates a competent answer from a copy-paste one:

- **Constructor injection via `@RequiredArgsConstructor`**, not field `@Autowired`. It makes dependencies final, guarantees a fully constructed object, and lets you instantiate the class in a plain unit test with no Spring context.
- **`@Transactional(readOnly = true)` at class level** with writes overriding it. `readOnly` lets Hibernate skip dirty checking and lets the driver hint the database, and it prevents accidental writes in a read path.
- **The update needs no `save()` call.** Inside a transaction the entity from `findById` is *managed*, so mutating it is enough — Hibernate's dirty check issues the UPDATE at commit. Explaining that demonstrates you actually understand the persistence context rather than treating JPA as a black box.
- **Uniqueness is checked in the service *and* enforced by the database.** The check gives a clean 409 response; the constraint is the real guarantee under concurrent requests.

## 8. The controller

```java
package com.example.employeeservice.controller;

import com.example.employeeservice.dto.*;
import com.example.employeeservice.service.EmployeeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.UriComponentsBuilder;
import java.net.URI;

@RestController
@RequestMapping("/api/v1/employees")            // plural noun, versioned — REST convention
@RequiredArgsConstructor
public class EmployeeController {

    private final EmployeeService service;

    // 1. CREATE
    @PostMapping
    public ResponseEntity<EmployeeResponse> create(@Valid @RequestBody EmployeeRequest request,
                                                   UriComponentsBuilder uriBuilder) {
        EmployeeResponse created = service.create(request);

        // 201 Created with a Location header pointing at the new resource
        URI location = uriBuilder.path("/api/v1/employees/{id}")
                                 .buildAndExpand(created.id())
                                 .toUri();
        return ResponseEntity.created(location).body(created);
    }

    // 2. READ ONE
    @GetMapping("/{id}")
    public ResponseEntity<EmployeeResponse> getById(@PathVariable Long id) {
        return ResponseEntity.ok(service.getById(id));
    }

    // 3. READ ALL — paginated, because an unbounded findAll() does not survive production
    @GetMapping
    public ResponseEntity<Page<EmployeeResponse>> getAll(
            @PageableDefault(size = 20, sort = "id", direction = Sort.Direction.ASC)
            Pageable pageable) {
        return ResponseEntity.ok(service.getAll(pageable));
    }

    // 4. UPDATE
    @PutMapping("/{id}")
    public ResponseEntity<EmployeeResponse> update(@PathVariable Long id,
                                                    @Valid @RequestBody EmployeeRequest request) {
        return ResponseEntity.ok(service.update(id, request));
    }

    // 5. DELETE
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();      // 204, no body
    }
}
```

**The REST design decisions worth narrating**, because this is where interviewers judge whether you have designed an API before:

| Decision | Reason |
| --- | --- |
| **`/api/v1/employees`** — plural noun, no verb | The URI names a resource; the HTTP method is the verb. Not `/getEmployee` |
| **`ResponseEntity<T>`** everywhere | Explicit control over status code, headers and body |
| **201 + `Location` header** on create | The correct status for resource creation, and the header tells the client where it lives |
| **204 No Content** on delete | There is nothing meaningful to return |
| **`@Valid`** on the request body | Triggers Bean Validation before any business logic runs |
| **Paginated `getAll`** | 50,000 employees in one response is an outage waiting to happen |
| **No try/catch in the controller** | Exceptions are handled centrally by `@RestControllerAdvice` |

The last point is one I would emphasise: a controller cluttered with try/catch is a smell. Throw meaningful exceptions from the service and translate them in one place.

## 9. Exception handling

```java
package com.example.employeeservice.exception;

public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String resource, Object id) {
        super("%s not found with id: %s".formatted(resource, id));
    }
}
```

```java
package com.example.employeeservice.exception;

public class DuplicateEmailException extends RuntimeException {
    public DuplicateEmailException(String email) {
        super("An employee already exists with email: " + email);
    }
}
```

```java
package com.example.employeeservice.exception;

import java.time.Instant;
import java.util.Map;

public record ApiError(
    Instant timestamp,
    int status,
    String error,
    String message,
    String path,
    Map<String, String> fieldErrors      // null unless it is a validation failure
) {}
```

```java
package com.example.employeeservice.exception;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiError> handleNotFound(ResourceNotFoundException ex,
                                                   HttpServletRequest request) {
        return build(HttpStatus.NOT_FOUND, ex.getMessage(), request, null);
    }

    @ExceptionHandler(DuplicateEmailException.class)
    public ResponseEntity<ApiError> handleDuplicate(DuplicateEmailException ex,
                                                     HttpServletRequest request) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), request, null);
    }

    // Thrown when @Valid fails on a @RequestBody
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException ex,
                                                      HttpServletRequest request) {
        Map<String, String> fieldErrors = new HashMap<>();
        ex.getBindingResult().getFieldErrors()
          .forEach(fe -> fieldErrors.put(fe.getField(), fe.getDefaultMessage()));

        return build(HttpStatus.BAD_REQUEST, "Validation failed", request, fieldErrors);
    }

    // The database constraint firing — the safety net behind the service-level check
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiError> handleIntegrity(DataIntegrityViolationException ex,
                                                     HttpServletRequest request) {
        log.warn("Data integrity violation", ex);
        return build(HttpStatus.CONFLICT, "The request conflicts with existing data",
                     request, null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception ex, HttpServletRequest request) {
        // Log the full stack trace, but never leak internals to the client
        log.error("Unhandled exception on {} {}", request.getMethod(),
                  request.getRequestURI(), ex);
        return build(HttpStatus.INTERNAL_SERVER_ERROR,
                     "An unexpected error occurred", request, null);
    }

    private ResponseEntity<ApiError> build(HttpStatus status, String message,
                                            HttpServletRequest request,
                                            Map<String, String> fieldErrors) {
        return ResponseEntity.status(status).body(new ApiError(
                Instant.now(), status.value(), status.getReasonPhrase(),
                message, request.getRequestURI(), fieldErrors));
    }
}
```

The catch-all handler is worth explaining: it **logs the stack trace but returns a generic message**, because a leaked stack trace tells an attacker your framework versions, package structure and sometimes your SQL.

## 10. Configuration for all three databases

**H2, for local development and tests:**

```yaml
# application.yml
spring:
  application:
    name: employee-service
  profiles:
    active: h2

  jpa:
    open-in-view: false          # turn this OFF — it holds a connection for the whole request
    properties:
      hibernate:
        format_sql: true

server:
  port: 8080

management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics
```

```yaml
# application-h2.yml
spring:
  datasource:
    url: jdbc:h2:mem:employeedb;DB_CLOSE_DELAY=-1
    driver-class-name: org.h2.Driver
    username: sa
    password: ''
  h2:
    console:
      enabled: true              # http://localhost:8080/h2-console
      path: /h2-console
  jpa:
    hibernate:
      ddl-auto: create-drop      # fine for H2 in dev; NEVER in production
    show-sql: true
```

**MySQL, for a real environment:**

```yaml
# application-mysql.yml
spring:
  datasource:
    url: jdbc:mysql://localhost:3306/employeedb?useSSL=false&serverTimezone=UTC
    username: ${DB_USERNAME}          # from the environment / Secrets Manager, never hard-coded
    password: ${DB_PASSWORD}
    driver-class-name: com.mysql.cj.jdbc.Driver
    hikari:
      maximum-pool-size: 10
      connection-timeout: 30000
  jpa:
    hibernate:
      ddl-auto: validate              # schema managed by Flyway, not Hibernate
    database-platform: org.hibernate.dialect.MySQLDialect
    show-sql: false
```

I would flag two production points here: **`ddl-auto` must never be `create-drop` or `update` in production** — schema changes belong in Flyway or Liquibase migrations that are versioned and reviewable. And **`open-in-view: false`**, because the default `true` keeps a database connection open for the entire request to allow lazy loading in the view layer, which exhausts the connection pool under load. It defaults to on and Spring Boot logs a warning about it.

**MongoDB, if the exercise asks for it** — the code changes less than people expect:

```xml
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-data-mongodb</artifactId>
</dependency>
```

```yaml
spring:
  data:
    mongodb:
      uri: mongodb://localhost:27017/employeedb
```

```java
@Document(collection = "employees")
@Getter @Setter @Builder
@NoArgsConstructor @AllArgsConstructor
public class Employee {

    @Id
    private String id;                       // String, not Long

    private String firstName;
    private String lastName;

    @Indexed(unique = true)
    private String email;

    private String department;
    private BigDecimal salary;
    private EmploymentStatus status;

    @CreatedDate  private Instant createdAt;
    @LastModifiedDate private Instant updatedAt;
}
```

```java
@Repository
public interface EmployeeRepository extends MongoRepository<Employee, String> {
    Optional<Employee> findByEmail(String email);
    boolean existsByEmail(String email);
    List<Employee> findByDepartmentIgnoreCase(String department);
}
```

The observation worth making: **the service and controller layers are untouched.** Swapping `JpaRepository` for `MongoRepository` and the annotations on the entity is the whole change. That is the value of the repository abstraction and of layering, and demonstrating it is a strong point to make in an interview.

## 11. Seeding data for the demo

```java
@Configuration
@Profile("h2")                               // dev only
@RequiredArgsConstructor
public class DataSeeder {

    @Bean
    ApplicationRunner seed(EmployeeRepository repository) {
        return args -> {
            if (repository.count() > 0) return;
            repository.saveAll(List.of(
                Employee.builder().firstName("Ada").lastName("Lovelace")
                        .email("ada@example.com").department("Engineering")
                        .salary(new BigDecimal("145000.00"))
                        .status(Employee.EmploymentStatus.ACTIVE).build(),
                Employee.builder().firstName("Grace").lastName("Hopper")
                        .email("grace@example.com").department("Engineering")
                        .salary(new BigDecimal("152000.00"))
                        .status(Employee.EmploymentStatus.ACTIVE).build()
            ));
        };
    }
}
```

## 12. Demonstrating the five endpoints in Postman

Start with `mvn spring-boot:run`, then walk through each call showing the request, the status code and the response body.

**1. Create — `POST http://localhost:8080/api/v1/employees`**

```json
{
  "firstName": "Alan",
  "lastName": "Turing",
  "email": "alan@example.com",
  "department": "Research",
  "salary": 160000.00,
  "status": "ACTIVE"
}
```

Response — **`201 Created`**, with `Location: /api/v1/employees/3`:

```json
{
  "id": 3,
  "firstName": "Alan",
  "lastName": "Turing",
  "fullName": "Alan Turing",
  "email": "alan@example.com",
  "department": "Research",
  "salary": 160000.00,
  "status": "ACTIVE",
  "createdAt": "2026-08-18T04:12:07.412Z",
  "updatedAt": "2026-08-18T04:12:07.412Z"
}
```

**2. Get by id — `GET /api/v1/employees/3`** → **`200 OK`** with the same body.

**3. Get all — `GET /api/v1/employees?page=0&size=20&sort=lastName,asc`** → **`200 OK`**:

```json
{
  "content": [ { "id": 1, "fullName": "Ada Lovelace", "...": "..." } ],
  "pageable": { "pageNumber": 0, "pageSize": 20 },
  "totalElements": 3,
  "totalPages": 1,
  "last": true
}
```

**4. Update — `PUT /api/v1/employees/3`** with a changed department and salary → **`200 OK`**, and note that `updatedAt` has moved while `createdAt` has not.

**5. Delete — `DELETE /api/v1/employees/3`** → **`204 No Content`**, empty body.

**Then — and this is the part that impresses — demonstrate the error paths**, because handling the unhappy path is what distinguishes production code:

`GET /api/v1/employees/999` → **`404 Not Found`**:

```json
{
  "timestamp": "2026-08-18T04:15:22.109Z",
  "status": 404,
  "error": "Not Found",
  "message": "Employee not found with id: 999",
  "path": "/api/v1/employees/999",
  "fieldErrors": null
}
```

`POST` with an invalid body → **`400 Bad Request`** with per-field messages:

```json
{
  "status": 400,
  "message": "Validation failed",
  "fieldErrors": {
    "email": "Email must be a valid address",
    "firstName": "First name is required",
    "salary": "Salary must be positive"
  }
}
```

`POST` with an email that already exists → **`409 Conflict`**.

## 13. Tests, if there is time

```java
@ExtendWith(MockitoExtension.class)
class EmployeeServiceImplTest {

    @Mock  EmployeeRepository repository;
    @Spy   EmployeeMapper mapper = new EmployeeMapper();
    @InjectMocks EmployeeServiceImpl service;

    @Test
    void getById_throwsWhenMissing() {
        when(repository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getById(99L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("99");
    }

    @Test
    void create_rejectsDuplicateEmail() {
        when(repository.existsByEmail("a@b.com")).thenReturn(true);

        assertThatThrownBy(() -> service.create(request("a@b.com")))
                .isInstanceOf(DuplicateEmailException.class);

        verify(repository, never()).save(any());
    }
}
```

```java
@WebMvcTest(EmployeeController.class)
class EmployeeControllerTest {

    @Autowired MockMvc mockMvc;
    @MockBean EmployeeService service;

    @Test
    void create_returns201WithLocation() throws Exception {
        when(service.create(any())).thenReturn(sampleResponse(1L));

        mockMvc.perform(post("/api/v1/employees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                 {"firstName":"Ada","lastName":"Lovelace",
                                  "email":"ada@example.com","salary":100000.00}
                                 """))
               .andExpect(status().isCreated())
               .andExpect(header().string("Location", containsString("/api/v1/employees/1")))
               .andExpect(jsonPath("$.email").value("ada@example.com"));
    }

    @Test
    void create_returns400OnInvalidBody() throws Exception {
        mockMvc.perform(post("/api/v1/employees")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""{"firstName":"","email":"not-an-email"}"""))
               .andExpect(status().isBadRequest())
               .andExpect(jsonPath("$.fieldErrors.email").exists());
    }
}
```

## What I would say at the end

If I have time left, I would summarise the choices that were deliberate rather than incidental: **layered packages** so each layer is independently testable; **DTOs rather than entities at the boundary**, so the API contract and the schema evolve separately and lazy associations never leak into JSON; **constructor injection** so dependencies are final and the classes are unit-testable without Spring; **`ResponseEntity` with correct status codes** — 201 with a `Location` header, 204 on delete, 404 and 409 rather than a blanket 500; **centralised exception handling** so controllers contain no try/catch and every error has a consistent JSON shape; **pagination on the collection endpoint** because unbounded `findAll` does not survive real data volumes; and **`open-in-view: false` with `ddl-auto: validate`** in anything beyond local development.

And I would name what I deliberately left out for time, so it does not look like an oversight: Flyway migrations, Spring Security with JWT, OpenAPI documentation via springdoc, `@Version` for optimistic locking, and a Dockerfile — all of which I would add before this went anywhere near production.

@@@ code-02 @@@

The task is small, so the interesting part is not making it work — it is handling loading, errors and cleanup properly, and knowing why each piece is there.

## The straightforward version

```jsx
import { useEffect, useState } from 'react';

const API_URL = 'https://jsonplaceholder.typicode.com/comments';

export default function CommentList() {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // AbortController cancels the request if the component unmounts first,
    // which prevents a state update on an unmounted component.
    const controller = new AbortController();

    async function load() {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch(API_URL, { signal: controller.signal });

        // fetch does NOT reject on 404 or 500 — you must check `ok` yourself.
        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`);
        }

        const data = await response.json();
        setComments(data.slice(0, 3));          // the first three, as asked
      } catch (err) {
        // An abort is expected on unmount, not a real error
        if (err.name !== 'AbortError') setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    load();

    // The cleanup function — runs on unmount and before a re-run
    return () => controller.abort();
  }, []);                                        // empty deps: run once on mount

  if (loading) return <p role="status">Loading comments…</p>;
  if (error)   return <p role="alert">Could not load comments: {error}</p>;

  return (
    <ul>
      {comments.map(comment => (
        <li key={comment.id}>
          <strong>{comment.name}</strong>
          <br />
          <a href={`mailto:${comment.email}`}>{comment.email}</a>
        </li>
      ))}
    </ul>
  );
}
```

## The decisions worth narrating while typing

**1. `useEffect` with an empty dependency array** runs the fetch once after the first render. Fetching in the component body instead would fire on every render and cause an infinite loop, because `setComments` triggers a re-render.

**2. `fetch` does not reject on HTTP errors.** This is the detail most candidates miss, and it is worth saying out loud: a 404 or a 500 still resolves the promise with `response.ok === false`. Only a network failure rejects. So `if (!response.ok) throw` is mandatory, otherwise you call `.json()` on an error page and get a confusing parse error instead of a useful message.

**3. `AbortController` for cleanup.** If the component unmounts while the request is in flight, the `setComments` call would run on a dead component. In React 18 that no longer logs a warning, but it is still wasted work and a genuine leak in longer-lived cases. Aborting is the correct fix, and it is exactly what the effect's cleanup function is for.

**4. Three explicit states.** `loading`, `error`, and data. Rendering an empty list while loading, or a blank screen on failure, is the difference between a demo and something usable. I would show the loading and error branches even in a five-minute exercise.

**5. `key={comment.id}`** — a stable identity from the data, not the array index. Index keys break when the list is reordered or filtered, because React reuses the wrong DOM node and component state ends up attached to the wrong row.

**6. `slice(0, 3)` on the client, and why that is a compromise.** The endpoint returns 500 comments and we display three, so we download roughly 100× more than we need. `jsonplaceholder` supports `?_limit=3`, and in real code I would push the limit to the server:

```jsx
const response = await fetch(`${API_URL}?_limit=3`, { signal: controller.signal });
const data = await response.json();
setComments(data);
```

Volunteering that shows you think about payload size rather than just making the screen correct.

## A cleaner version: extract a custom hook

If asked to improve it, the first refactor is to separate the data fetching from the rendering, so both become reusable and testable:

```jsx
import { useEffect, useState } from 'react';

export function useFetch(url) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const json = await response.json();
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled && err.name !== 'AbortError') setError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; controller.abort(); };
  }, [url]);                                    // re-fetch if the url changes

  return { data, loading, error };
}
```

```jsx
export default function CommentList() {
  const { data, loading, error } = useFetch(
    'https://jsonplaceholder.typicode.com/comments?_limit=3'
  );

  if (loading) return <Spinner />;
  if (error)   return <ErrorMessage error={error} onRetry={() => window.location.reload()} />;

  return (
    <ul className="comment-list">
      {data.map(({ id, name, email }) => (
        <li key={id} className="comment">
          <span className="comment__name">{name}</span>
          <a className="comment__email" href={`mailto:${email}`}>{email}</a>
        </li>
      ))}
    </ul>
  );
}
```

The hook is now reusable for any endpoint, and the component is purely presentational — which also makes it trivial to test with a stubbed hook.

## What I would say about production

If the interviewer asks how this would look in a real application, the honest answer is that I would not hand-roll it. A data-fetching library handles the cases this code does not:

```jsx
import { useQuery } from '@tanstack/react-query';

export default function CommentList() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['comments', { limit: 3 }],
    queryFn: async ({ signal }) => {
      const response = await fetch(
        'https://jsonplaceholder.typicode.com/comments?_limit=3',
        { signal }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
    staleTime: 60_000,
  });

  if (isLoading) return <Spinner />;
  if (isError)   return <ErrorMessage error={error} onRetry={refetch} />;

  return (
    <ul>
      {data.map(c => <li key={c.id}>{c.name} — {c.email}</li>)}
    </ul>
  );
}
```

What that buys over the hand-written hook: **caching** so a remount does not re-request, **request deduplication** when several components ask for the same data, **automatic retries with backoff**, **background refetching** when the window regains focus, **stale-while-revalidate** so the user sees cached data instantly while fresh data loads, and cancellation via the `signal` it provides. Those are the things people end up reimplementing badly in `useEffect`, and saying so demonstrates you know where the boundary of "roll your own" sits.

## TypeScript, if the project uses it

```tsx
interface Comment {
  postId: number;
  id: number;
  name: string;
  email: string;
  body: string;
}

const [comments, setComments] = useState<Comment[]>([]);

const data: Comment[] = await response.json();   // an assertion, not runtime validation
setComments(data.slice(0, 3));
```

I would be honest about the limit here: the type annotation on `response.json()` is a **compile-time assertion**, not a runtime check. If the API returns a different shape, TypeScript will not catch it. Real validation needs a schema library such as Zod:

```tsx
const CommentSchema = z.object({ id: z.number(), name: z.string(), email: z.string().email() });
const comments = z.array(CommentSchema).parse(await response.json());
```

## Two mistakes I would point out if I saw them

```jsx
// 1. Fetching in the component body — an infinite render loop
function Bad() {
  const [data, setData] = useState([]);
  fetch(url).then(r => r.json()).then(setData);   // runs every render → setState → render → …
}

// 2. An async function passed directly to useEffect
useEffect(async () => { ... }, []);
// An async function returns a Promise, but useEffect expects a cleanup FUNCTION
// or undefined. React warns about this. Define the async function inside instead.
```

Both are extremely common, and being able to explain *why* they are wrong — the render loop, and the cleanup-function contract — is more valuable in an interview than the working code itself.
