@@@ jc-01 @@@

SOLID is five design principles that keep object-oriented code easy to change. I use them mostly when deciding where to put a class boundary.

| Principle | Meaning | What it looks like in a Spring app |
| --- | --- | --- |
| **S** — Single Responsibility | A class should have one reason to change | Controller only handles HTTP, service holds business rules, repository only talks to the DB |
| **O** — Open/Closed | Open for extension, closed for modification | Add a new `PaymentProcessor` implementation instead of adding another `else if` to the existing one |
| **L** — Liskov Substitution | A subtype must work anywhere its parent works | If `Square extends Rectangle` breaks `setWidth`, the hierarchy is wrong |
| **I** — Interface Segregation | Many small interfaces beat one fat one | `Readable` and `Writable` instead of one `Repository` with 20 methods clients do not need |
| **D** — Dependency Inversion | Depend on abstractions, not concretions | The service depends on the `EmployeeRepository` interface; Spring injects the JPA implementation |

Dependency Inversion is the one to emphasise, because it is exactly what Spring's IoC container gives you:

```java
@Service
public class EmployeeService {
    private final EmployeeRepository repository; // abstraction, not JpaEmployeeRepository

    public EmployeeService(EmployeeRepository repository) {
        this.repository = repository;
    }
}
```

That lets me swap the implementation, or hand in a Mockito mock in a unit test, without touching the service.

@@@ jc-02 @@@

Object-oriented programming models a system as objects that hold state and behaviour together. It rests on four pillars.

**Encapsulation** — hide the internal state and expose it only through methods, so the object controls its own invariants.

```java
public class Account {
    private double balance;            // nobody can set this directly

    public void deposit(double amount) {
        if (amount <= 0) throw new IllegalArgumentException("amount must be positive");
        this.balance += amount;        // the guard can never be bypassed
    }

    public double getBalance() { return balance; }
}
```

**Inheritance** — a subclass reuses and specialises a parent, giving an is-a relationship.

```java
public class Employee {
    protected String name;
    public double salary() { return 50_000; }
}

public class Manager extends Employee {
    @Override
    public double salary() { return super.salary() + 20_000; }
}
```

**Polymorphism** — one reference type, many runtime behaviours. Two kinds: compile-time (overloading) and runtime (overriding).

```java
Employee employee = new Manager();  // reference is Employee
employee.salary();                  // runs Manager.salary() -> 70000
```

**Abstraction** — expose what an object does and hide how. Achieved with interfaces and abstract classes.

```java
public interface PaymentGateway {
    String charge(BigDecimal amount);   // callers never see the HTTP details
}
```

A one-line way to separate the last two: abstraction is about the design (hiding implementation behind a contract), encapsulation is about the data (hiding fields behind methods).

@@@ jc-03 @@@

They are the two ways one class can relate to another.

**Is-a** is inheritance, expressed with `extends` or `implements`. A `Manager` is-a `Employee`.

**Has-a** is composition or aggregation, expressed by holding a reference as a field. An `Employee` has-a `Address`.

```java
class Address { String city; }

class Employee {
    private Address address;      // has-a  (composition)
}

class Manager extends Employee {  // is-a   (inheritance)
}
```

In practice I favour has-a. Composition is more flexible because it can change at runtime and does not lock the class into a single hierarchy, which is what "favour composition over inheritance" means. Use is-a only when the subtype genuinely substitutes for the parent everywhere.

@@@ jc-04 @@@

**Overloading** is compile-time polymorphism: same method name, different parameter list, in the same class. The compiler picks the version by the argument types.

**Overriding** is runtime polymorphism: a subclass replaces the parent's implementation with the same signature. The JVM picks the version by the object's actual type.

```java
class Calculator {
    // Overloading: same name, different parameters
    int add(int a, int b)            { return a + b; }
    double add(double a, double b)   { return a + b; }
    int add(int a, int b, int c)     { return a + b + c; }
}

class Notifier {
    void send(String message) { System.out.println("generic: " + message); }
}

class EmailNotifier extends Notifier {
    @Override                                   // Overriding
    void send(String message) { System.out.println("email: " + message); }
}

Notifier notifier = new EmailNotifier();
notifier.send("hello");     // prints "email: hello" — resolved at runtime
```

| | Overloading | Overriding |
| --- | --- | --- |
| Resolved | Compile time (static binding) | Runtime (dynamic binding) |
| Where | Same class (or inherited) | Parent and child class |
| Signature | Parameter list must differ | Must be identical |
| Return type | Can differ freely | Same, or a covariant subtype |
| Access modifier | Any | Cannot be more restrictive than the parent |
| static / final / private | Can be overloaded | Cannot be overridden |

Note that return type alone is not enough to overload — that is a compile error.

@@@ jc-05 @@@

Both let you program to an abstraction, but they answer different questions: an interface says *what a class can do*, an abstract class says *what a class partly is*.

| | Interface | Abstract class |
| --- | --- | --- |
| Multiple inheritance | A class can implement many | A class can extend only one |
| Fields | Only `public static final` constants | Any instance fields, including mutable state |
| Methods | Abstract, plus `default` and `static` since Java 8, plus `private` since Java 9 | Abstract and concrete methods |
| Constructor | None | Yes, called via `super()` |
| Access modifiers | Members are implicitly public | Any (`protected` is common for template hooks) |
| Keyword | `implements` | `extends` |

```java
public interface Shape {                 // capability
    double area();
    default String describe() { return getClass().getSimpleName() + " area=" + area(); }
}

public abstract class AbstractRepository<T> {   // shared partial implementation
    protected final DataSource dataSource;      // shared state

    protected AbstractRepository(DataSource dataSource) { this.dataSource = dataSource; }

    public abstract T findById(Long id);        // subclass must supply

    public boolean exists(Long id) { return findById(id) != null; }  // shared behaviour
}
```

Rule of thumb I use: if I need shared state or a constructor, abstract class. If I only need a contract that unrelated types can satisfy, interface. Since Java 8 `default` methods let interfaces carry behaviour too, so interfaces now cover most cases.

@@@ jc-06 @@@

The diamond problem is the ambiguity that arises when a class inherits the same member from two different paths, so the compiler cannot tell which implementation to use.

```mermaid
flowchart TD
  A["A: greet()"] --> B["B: greet()"]
  A --> C["C: greet()"]
  B --> D["D: which greet()?"]
  C --> D
```

Java avoids it for classes entirely by forbidding multiple class inheritance — a class can only `extends` one class.

It comes back in Java 8 because interfaces can have `default` methods. If two interfaces provide the same default method, the compiler reports an error and forces you to resolve it explicitly with the `Interface.super.method()` syntax:

```java
interface A { default String greet() { return "A"; } }
interface B { default String greet() { return "B"; } }

class C implements A, B {
    @Override
    public String greet() {
        return A.super.greet();   // explicitly pick one, or write something new
    }
}
```

Without that override, `class C implements A, B` does not compile. So the solutions are: single class inheritance for state, and mandatory explicit disambiguation for default methods.

@@@ jc-07 @@@

Java is always pass-by-value. The confusion is that for objects, the value being copied is the reference, not the object.

So a method gets its own copy of the reference. It can mutate the object that reference points at, and the caller sees that. But reassigning the parameter only changes the local copy.

```java
static void mutate(StringBuilder sb) { sb.append(" world"); }   // caller sees this
static void reassign(StringBuilder sb) { sb = new StringBuilder("nope"); } // caller does not

StringBuilder text = new StringBuilder("hello");
mutate(text);     System.out.println(text);  // "hello world"
reassign(text);   System.out.println(text);  // still "hello world"
```

If Java were pass-by-reference, this classic swap would work — it does not:

```java
static void swap(Integer a, Integer b) { Integer t = a; a = b; b = t; }  // no effect on caller
```

The one-sentence answer: Java passes everything by value; for reference types the value passed is a copy of the reference, which is why you can change the object's contents but never the caller's variable.

@@@ jc-08 @@@

| | Array | ArrayList |
| --- | --- | --- |
| Size | Fixed at creation | Grows automatically |
| Type | Primitives or objects | Objects only (primitives are autoboxed) |
| Generics | Not generic, only covariant | Fully generic and type safe |
| Length | `array.length` field | `list.size()` method |
| Performance | Slightly faster, no boxing overhead | Small overhead from boxing and resizing |
| API | Only `java.util.Arrays` helpers | Full `List` API: add, remove, contains, stream |

`ArrayList` is backed by an array internally. When it fills up it allocates a bigger array (roughly 1.5x in the OpenJDK implementation) and copies the elements over, which is why adding is amortised O(1) rather than strictly O(1).

```java
int[] numbers = new int[3];               // fixed, holds primitives
numbers[0] = 1;

List<Integer> list = new ArrayList<>();   // grows, holds objects
list.add(1);
list.add(2);
```

I reach for `ArrayList` by default and only use an array when I know the exact size up front or I am handling large volumes of primitives where boxing would hurt.

@@@ jc-09 @@@

Both implement `List`, but the underlying data structure is completely different: `ArrayList` is a resizable array, `LinkedList` is a doubly-linked list of nodes.

| Operation | ArrayList | LinkedList |
| --- | --- | --- |
| `get(index)` | **O(1)** | O(n) — walks the chain |
| `add(element)` at end | Amortised O(1) | O(1) |
| `add`/`remove` in the middle | O(n) — shifts elements | O(1) once you hold the node, but O(n) to reach it |
| `add`/`remove` at the head | O(n) | **O(1)** |
| Memory | Compact, but may over-allocate capacity | Extra prev/next pointer per element |
| Cache locality | Good, contiguous memory | Poor, nodes scattered on the heap |

`LinkedList` also implements `Deque`, so it can act as a queue or stack.

In practice I use `ArrayList` almost always. Random access dominates most code, and because of CPU cache locality `ArrayList` often beats `LinkedList` even for insertion-heavy workloads. I use `LinkedList` only when I need queue semantics at both ends, and even then `ArrayDeque` is usually the better choice.

@@@ jc-10 @@@

An immutable class is one whose instances cannot change state after construction. `String`, `Integer`, `LocalDate` and `BigDecimal` are all immutable.

There are five rules:

1. Mark the class `final` so it cannot be subclassed and weakened.
2. Make all fields `private final`.
3. Provide no setters, and no method that mutates state.
4. Initialise everything in the constructor.
5. Defensively copy any mutable field on the way in *and* on the way out.

```java
public final class Employee {
    private final String name;
    private final Date hiredOn;          // Date is mutable
    private final List<String> skills;    // so is List

    public Employee(String name, Date hiredOn, List<String> skills) {
        this.name = name;
        this.hiredOn = new Date(hiredOn.getTime());        // defensive copy in
        this.skills = List.copyOf(skills);                 // unmodifiable copy in
    }

    public String getName() { return name; }

    public Date getHiredOn() { return new Date(hiredOn.getTime()); }  // copy out

    public List<String> getSkills() { return skills; }     // already unmodifiable

    // "Mutation" returns a new instance instead of changing this one
    public Employee withName(String newName) {
        return new Employee(newName, hiredOn, skills);
    }
}
```

Step 5 is the one candidates forget. Without the copies, a caller keeps a handle on the internal `Date` or `List` and can mutate it from outside.

Since Java 16 a `record` gives you most of this for free, though you still need to copy mutable components yourself:

```java
public record Point(int x, int y) { }   // final, private final fields, no setters
```

The benefit is that immutable objects are automatically thread safe, safe to cache, and safe to use as `HashMap` keys.

@@@ jc-11 @@@

`String` is immutable mainly so the string pool can work, and the security and threading benefits follow from that.

**String pool / interning.** String literals live in a shared pool in the heap. If two variables hold `"hello"` they point at the same object. That sharing is only safe if nobody can change the contents — otherwise changing one variable would silently change the other.

```java
String a = "hello";
String b = "hello";
System.out.println(a == b);   // true — same pooled object
```

**Security.** Usernames, file paths, URLs and connection strings are passed around as strings. If they were mutable, code could pass a validated string and then mutate it after the security check but before it is used.

**Thread safety.** Immutable means no synchronisation is ever needed to share a `String` across threads.

**Caching hash code.** `String` caches its hash in a field the first time `hashCode()` is called. That is only valid if the contents can never change, and it is a big win because strings are the most common `HashMap` key.

**Class loading.** Class names are strings; a mutable one would be an obvious attack vector.

Mechanically, immutability comes from the class being `final` and the backing `byte[]` (a `char[]` before Java 9) being `private final` with no method exposing or mutating it. Every method that looks like it changes a string, such as `concat`, `toUpperCase` or `replace`, actually returns a new instance.

@@@ jc-12 @@@

`==` compares values; for reference types that value is the memory address, so it asks "are these the same object?". `equals()` is a method that asks "are these objects logically equal?" — and its behaviour depends on whether the class overrides it.

```java
String a = new String("hello");
String b = new String("hello");

a == b        // false — two distinct objects
a.equals(b)   // true  — same characters

String c = "hello";
String d = "hello";
c == d        // true  — both interned in the string pool
```

`Object.equals()` defaults to `==`, so if a class does not override it, `equals()` is just identity comparison.

Two follow-ups interviewers usually add:

**Always override `hashCode()` with `equals()`.** The contract is that equal objects must have equal hash codes. Break it and your object gets lost in a `HashMap` or `HashSet`.

```java
@Override
public boolean equals(Object o) {
    if (this == o) return true;
    if (o == null || getClass() != o.getClass()) return false;
    Employee other = (Employee) o;
    return Objects.equals(id, other.id);
}

@Override
public int hashCode() { return Objects.hash(id); }
```

**Integer caching.** `Integer` caches boxed values from -128 to 127, so `==` accidentally works in that range and breaks outside it. This is why you never compare boxed numbers with `==`:

```java
Integer x = 127, y = 127;    x == y  // true  (cached)
Integer p = 128, q = 128;    p == q  // false (new objects)
```

For primitives, `==` is the correct and only comparison.

@@@ jc-13 @@@

All three hold character sequences; they differ in mutability and thread safety.

| | String | StringBuilder | StringBuffer |
| --- | --- | --- | --- |
| Mutable | No | Yes | Yes |
| Thread safe | Yes (because immutable) | **No** | Yes — methods are `synchronized` |
| Performance | Slow for repeated concatenation | **Fastest** | Slower than StringBuilder due to locking |
| Since | 1.0 | 1.5 | 1.0 |

The reason it matters is that string concatenation in a loop creates a new object every iteration:

```java
// Bad: creates ~10,000 throwaway String objects
String result = "";
for (int i = 0; i < 10_000; i++) {
    result += i;
}

// Good: one buffer, mutated in place
StringBuilder builder = new StringBuilder();
for (int i = 0; i < 10_000; i++) {
    builder.append(i);
}
String result = builder.toString();
```

How I choose: `String` for constants and values that do not change, `StringBuilder` for building text inside a method (which is almost always, since local variables are not shared), and `StringBuffer` only in the rare case where the same buffer really is shared across threads — and even then I would rather synchronise at a higher level.

Worth knowing: simple concatenation like `"a" + b + "c"` in a single expression is already compiled into a `StringBuilder` (or an invokedynamic call since Java 9), so it is only concatenation *in a loop* that is a problem.

@@@ jc-14 @@@

The difference is inheritance across packages.

| Modifier | Same class | Same package | Subclass, different package | Anywhere |
| --- | --- | --- | --- | --- |
| `private` | Yes | No | No | No |
| *default* (package-private) | Yes | Yes | **No** | No |
| `protected` | Yes | Yes | **Yes** | No |
| `public` | Yes | Yes | Yes | Yes |

So `default` is package-only, and `protected` is package plus subclasses anywhere.

```java
package com.example.base;
public class Parent {
    void packagePrivate() { }    // default
    protected void forSubclasses() { }
}

package com.example.other;
public class Child extends Parent {
    void test() {
        forSubclasses();     // OK — protected, visible to a subclass
        // packagePrivate(); // compile error — different package
    }
}
```

Two details worth mentioning: `default` is what you get when you write no modifier at all (it is not the `default` keyword used for interface methods), and a `protected` member is only accessible through a reference of the subclass's own type, not through an arbitrary `Parent` reference in another package.

@@@ jc-15 @@@

A `HashMap` stores entries in an array of buckets and uses the key's hash to decide which bucket. That gives O(1) average lookup.

```mermaid
flowchart LR
  Key["key.hashCode()"] --> Spread["hash = h ^ (h >>> 16)"]
  Spread --> Index["index = hash & (n - 1)"]
  Index --> Table["table[index]"]
  Table --> Empty["empty: store new Node"]
  Table --> Collision["occupied: compare hash, then equals()"]
  Collision --> Replace["match: replace value"]
  Collision --> Append["no match: append to list"]
  Append --> Treeify["list length > 8 and table >= 64: convert to red-black tree"]
```

**put(key, value)**

1. Call `key.hashCode()`, then spread it with `h ^ (h >>> 16)` so high bits influence the index.
2. Compute the bucket index as `hash & (n - 1)`, which works as a fast modulo because the table length `n` is always a power of two.
3. If the bucket is empty, store a new `Node`.
4. If it is occupied, that is a **collision**. Walk the bucket comparing first `hash` then `equals()`. If a key matches, overwrite the value; otherwise append a new node.
5. If a bucket's list grows past `TREEIFY_THRESHOLD` (8) *and* the table is at least 64, the list is converted to a **red-black tree**, so worst-case lookup drops from O(n) to O(log n). This was added in Java 8.

**get(key)** does the same hashing to find the bucket, then compares hash and `equals()` down the chain or tree.

**Resizing.** Default capacity is 16 with a load factor of 0.75, so at 12 entries the table doubles to 32 and all entries are rehashed into the larger table.

Two things interviewers like to hear:

- Why `equals` *and* `hashCode`: `hashCode` finds the bucket, `equals` finds the exact key in it. If you override one without the other, lookups fail.
- Why immutable keys matter: if a key's fields change after insertion, its hash changes, and the entry becomes unreachable — it is in the old bucket but hashes to a new one.

@@@ jc-16 @@@

`HashSet` is backed by a `HashMap`. It stores your element as the map's key and a shared dummy object as the value.

```java
// Simplified from the JDK source
public class HashSet<E> {
    private transient HashMap<E, Object> map;
    private static final Object PRESENT = new Object();

    public boolean add(E e) {
        return map.put(e, PRESENT) == null;   // put returns the old value, or null if new
    }

    public boolean contains(Object o) { return map.containsKey(o); }
}
```

That single line explains all the behaviour interviewers ask about:

- **Uniqueness** comes free from map keys being unique. `add` returns `false` when `put` returns a non-null previous value, meaning the element was already there.
- **No ordering guarantee**, because iteration follows bucket order.
- **One null allowed**, because a `HashMap` allows one null key.
- **O(1) add, contains and remove** on average.
- It relies on `hashCode()` and `equals()`, so elements should be immutable in the fields those methods use.

The related implementations: `LinkedHashSet` keeps insertion order using a linked list through the entries, and `TreeSet` keeps elements sorted in a red-black tree with O(log n) operations.

@@@ jc-17 @@@

All three are maps; they differ in how they achieve thread safety and therefore in how well they scale.

| | HashMap | Collections.synchronizedMap | ConcurrentHashMap |
| --- | --- | --- | --- |
| Thread safe | No | Yes | Yes |
| Locking | None | One lock on the whole map | Per-bucket (`synchronized` on the bin head) |
| Concurrent reads | n/a | Blocked by any write | Never block — reads are lock free |
| Performance under contention | Fastest single-threaded | Poor, everything serialises | Good, writers to different buckets proceed in parallel |
| Null key/value | One null key, many null values | Same as the wrapped map | **Neither allowed** |
| Iterator | Fail-fast, throws `ConcurrentModificationException` | Fail-fast, needs external sync while iterating | Weakly consistent, never throws |

```java
Map<String, Integer> plain = new HashMap<>();                                  // single thread only
Map<String, Integer> sync = Collections.synchronizedMap(new HashMap<>());      // coarse lock
Map<String, Integer> concurrent = new ConcurrentHashMap<>();                   // scalable

// ConcurrentHashMap also gives atomic compound operations, which the others cannot do safely
concurrent.putIfAbsent("a", 1);
concurrent.compute("a", (key, value) -> value == null ? 1 : value + 1);
```

Why `ConcurrentHashMap` disallows nulls: with a null value you cannot tell "key absent" from "key present with null value", and in a concurrent map you cannot re-check atomically to disambiguate.

Historical detail worth knowing: before Java 8 `ConcurrentHashMap` used segment-level locking (16 segments by default). Java 8 replaced that with CAS operations plus a `synchronized` block on the individual bucket head, which is finer grained.

In practice I use `HashMap` for local or effectively single-threaded state, `ConcurrentHashMap` whenever a map is shared across threads, and `synchronizedMap` essentially never in new code.

@@@ jc-18 @@@

They are the four core interfaces of the Collections Framework, each with a different contract.

```mermaid
flowchart TD
  Iterable --> Collection
  Collection --> List
  Collection --> Set
  Collection --> Queue
  Map["Map (separate hierarchy)"]
  List --> ArrayList
  List --> LinkedList
  Set --> HashSet
  Set --> TreeSet
  Queue --> ArrayDeque
  Queue --> PriorityQueue
  Map --> HashMap
  Map --> TreeMap
```

| | Duplicates | Ordered | Indexed access | Common implementations |
| --- | --- | --- | --- | --- |
| **List** | Allowed | Insertion order | Yes, `get(i)` | `ArrayList`, `LinkedList` |
| **Set** | Not allowed | No guarantee (unless `LinkedHashSet` / `TreeSet`) | No | `HashSet`, `LinkedHashSet`, `TreeSet` |
| **Map** | Unique keys, duplicate values allowed | No guarantee (unless `LinkedHashMap` / `TreeMap`) | By key | `HashMap`, `LinkedHashMap`, `TreeMap` |
| **Queue** | Allowed | FIFO, or priority order | No | `ArrayDeque`, `LinkedList`, `PriorityQueue` |

Note that `Map` is not a `Collection` — it does not extend `Collection`, because it stores key-value pairs rather than single elements. You reach its contents through `keySet()`, `values()` or `entrySet()`.

How I choose: `List` when order and duplicates matter, `Set` for uniqueness or fast `contains`, `Map` for lookup by key, `Queue`/`Deque` for producer-consumer or work-queue processing.

@@@ jc-19 @@@

Everything throwable descends from `Throwable`, which splits into `Error` and `Exception`.

```mermaid
flowchart TD
  Throwable --> Error
  Throwable --> Exception
  Error --> OOM["OutOfMemoryError"]
  Error --> SOE["StackOverflowError"]
  Exception --> Checked["Checked: IOException, SQLException, ClassNotFoundException"]
  Exception --> Runtime["RuntimeException (unchecked)"]
  Runtime --> NPE["NullPointerException"]
  Runtime --> IAE["IllegalArgumentException"]
  Runtime --> AIOOBE["ArrayIndexOutOfBoundsException"]
```

**Checked exceptions** are checked at compile time. If a method can throw one, you must either catch it or declare `throws`. They represent recoverable, expected conditions outside your control: `IOException`, `SQLException`, `ClassNotFoundException`.

**Unchecked exceptions** (`RuntimeException` and its subclasses) are not verified by the compiler. They usually indicate a programming bug: `NullPointerException`, `IllegalArgumentException`, `ArrayIndexOutOfBoundsException`, `NumberFormatException`.

**Errors** signal problems the application should not try to handle: `OutOfMemoryError`, `StackOverflowError`. You do not catch these.

```java
// Checked — compiler forces you to handle it
void read(String path) throws IOException {
    Files.readAllLines(Path.of(path));
}

// Unchecked — no declaration needed
void validate(int age) {
    if (age < 0) throw new IllegalArgumentException("age must be positive");
}
```

A follow-up that often comes next: in a Spring service I prefer unchecked exceptions for business failures, because checked exceptions force every caller in the chain to declare them, and Spring's `@Transactional` rolls back on unchecked exceptions by default.

@@@ jc-20 @@@

The mechanics are `try`, `catch`, `finally`, `throw` and `throws`, plus try-with-resources.

```java
try {
    process(file);
} catch (FileNotFoundException e) {          // most specific first
    log.warn("missing file {}", file, e);
} catch (IOException | SQLException e) {     // multi-catch, Java 7+
    throw new DataAccessException("could not process " + file, e);  // keep the cause
} finally {
    // always runs: cleanup
}
```

**try-with-resources** is what I actually use for anything closeable. It closes resources automatically, in reverse order, even if an exception is thrown, and it suppresses-and-attaches secondary exceptions rather than losing the original:

```java
try (Connection connection = dataSource.getConnection();
     PreparedStatement statement = connection.prepareStatement(SQL)) {
    return statement.executeQuery();
}   // both closed automatically
```

The practices I would mention as good habits:

- Catch the most specific exception you can, never bare `catch (Exception e)` at a low level.
- Never swallow an exception with an empty catch block, and never `catch` just to `e.printStackTrace()`.
- Always chain the cause when rethrowing: `new MyException(message, e)`.
- Do not use exceptions for normal control flow; they are expensive because of stack trace capture.
- Do not `return` inside `finally` — it discards the exception being thrown.
- Clean up in `finally` or, better, let try-with-resources do it.

@@@ jc-21 @@@

In a Spring Boot REST service I do not scatter try/catch through controllers. I centralise it with `@ControllerAdvice` so every endpoint returns a consistent error body.

```java
// 1. A domain exception with the HTTP status it maps to
public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String message) { super(message); }
}

// 2. A single error response shape the frontend can rely on
public record ErrorResponse(int status, String error, String message,
                            String path, LocalDateTime timestamp) { }

// 3. One global handler for the whole application
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(ResourceNotFoundException e,
                                                        HttpServletRequest request) {
        return build(HttpStatus.NOT_FOUND, e.getMessage(), request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)   // @Valid failures
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException e,
                                                          HttpServletRequest request) {
        String details = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + ": " + f.getDefaultMessage())
                .collect(Collectors.joining(", "));
        return build(HttpStatus.BAD_REQUEST, details, request);
    }

    @ExceptionHandler(Exception.class)                          // catch-all safety net
    public ResponseEntity<ErrorResponse> handleUnexpected(Exception e,
                                                          HttpServletRequest request) {
        log.error("Unhandled exception on {}", request.getRequestURI(), e);
        // Never leak a stack trace to the client
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error", request);
    }

    private ResponseEntity<ErrorResponse> build(HttpStatus status, String message,
                                                HttpServletRequest request) {
        ErrorResponse body = new ErrorResponse(status.value(), status.getReasonPhrase(),
                message, request.getRequestURI(), LocalDateTime.now());
        return ResponseEntity.status(status).body(body);
    }
}
```

The points I make when answering:

- Throw meaningful domain exceptions from the service layer; let the advice translate them into HTTP status codes.
- Return a consistent JSON error contract so the frontend can handle failures uniformly.
- Log the full stack trace on the server but return a sanitised message to the client, so we do not leak internals.
- Include a correlation or trace id in the response, which is what makes the error findable in ELK or CloudWatch.
- For microservices, wrap downstream calls in a circuit breaker so a failing dependency degrades gracefully instead of cascading.

@@@ jc-22 @@@

Exception propagation is what happens when a method throws an exception it does not handle: the JVM unwinds the call stack, looking for a matching `catch` block in each caller in turn. If it reaches the bottom of the stack without finding one, the thread terminates and the default handler prints the stack trace.

```mermaid
flowchart TD
  Main["main()"] --> A["methodA()"]
  A --> B["methodB()"]
  B --> C["methodC() throws ArithmeticException"]
  C -->|"no catch here"| B
  B -->|"no catch here"| A
  A -->|"catch matches, handled"| Handled["execution resumes in methodA"]
```

```java
void methodC() { int x = 1 / 0; }              // throws ArithmeticException
void methodB() { methodC(); }                   // no catch — propagates up
void methodA() {
    try { methodB(); }
    catch (ArithmeticException e) {              // caught three frames up
        System.out.println("handled: " + e.getMessage());
    }
}
```

The important distinction between the two kinds:

- **Unchecked** exceptions propagate automatically. No method in the chain needs to declare anything.
- **Checked** exceptions only propagate if every method in the chain declares `throws`, otherwise it is a compile error.

The practical consequence is that you can let an exception bubble up to the layer that actually knows what to do about it — which is exactly the pattern behind a Spring `@ControllerAdvice`. The service throws, nothing in between catches, and the global handler converts it to an HTTP response.

@@@ jc-23 @@@

Extend `RuntimeException` for an unchecked custom exception, or `Exception` for a checked one, and provide constructors that pass the message and cause to `super`.

```java
public class InsufficientFundsException extends RuntimeException {

    private final BigDecimal shortfall;   // extra context is the whole point

    public InsufficientFundsException(String message) {
        super(message);
    }

    public InsufficientFundsException(String message, Throwable cause) {
        super(message, cause);            // always keep the cause
    }

    public InsufficientFundsException(BigDecimal requested, BigDecimal available) {
        super("Requested %s but only %s available".formatted(requested, available));
        this.shortfall = requested.subtract(available);
    }

    public BigDecimal getShortfall() { return shortfall; }
}
```

Used from a service:

```java
if (account.balance().compareTo(amount) < 0) {
    throw new InsufficientFundsException(amount, account.balance());
}
```

In a Spring REST service you can attach the HTTP status directly, so no handler wiring is needed for simple cases:

```java
@ResponseStatus(HttpStatus.NOT_FOUND)
public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String resource, Long id) {
        super("%s with id %d not found".formatted(resource, id));
    }
}
```

Why bother instead of throwing `RuntimeException`: a named type lets callers catch precisely what they can handle, carries domain-specific fields, and maps cleanly onto an HTTP status in the exception handler. My rule for checked versus unchecked is that a caller who can realistically recover gets a checked exception; a programming or business rule violation gets an unchecked one.

@@@ jc-24 @@@

Three unrelated things with confusingly similar names.

**`final`** is a keyword and a modifier. What it means depends on where it is applied:

```java
final int MAX = 10;              // variable: cannot be reassigned
final class Config { }           // class: cannot be extended
class A { final void run() { } } // method: cannot be overridden
```

Note that a `final` reference can still have its object mutated — `final List<String> list` can still be `add`ed to.

**`finally`** is a block attached to `try` that always runs, whether an exception was thrown or not. It is where cleanup goes.

```java
try {
    return compute();
} finally {
    // runs even after the return is evaluated
    connection.close();
}
```

Two exceptions to "always": it does not run if the JVM exits via `System.exit()` or the thread is killed.

**`finalize()`** is a method on `Object` that the garbage collector *may* call before reclaiming an object. It is unreliable — there is no guarantee it runs, or when — and it is **deprecated since Java 9 and removed as of Java 18**. Use try-with-resources and `AutoCloseable` instead, or `java.lang.ref.Cleaner` if you truly need native cleanup.

| | What it is | Purpose |
| --- | --- | --- |
| `final` | Keyword | Prevent reassignment, inheritance or overriding |
| `finally` | Block | Guaranteed cleanup after try/catch |
| `finalize()` | Method (deprecated) | Legacy GC hook; do not use |

@@@ jc-25 @@@

There are two classic ways plus the modern one I would actually use.

**1. Extend `Thread`** — simple, but burns your one inheritance slot.

```java
class MyThread extends Thread {
    @Override
    public void run() { System.out.println("running in " + getName()); }
}
new MyThread().start();
```

**2. Implement `Runnable`** — preferred, because the task is decoupled from the thread and the class can still extend something else.

```java
Runnable task = () -> System.out.println("running in " + Thread.currentThread().getName());
new Thread(task).start();
```

**3. Implement `Callable` with an `ExecutorService`** — what production code does, because it returns a value, can throw checked exceptions, and reuses pooled threads.

```java
ExecutorService pool = Executors.newFixedThreadPool(4);
Future<Integer> future = pool.submit(() -> heavyComputation());
Integer result = future.get();     // blocks until done
pool.shutdown();
```

The detail interviewers check for: **call `start()`, not `run()`**. `start()` asks the JVM to allocate a new call stack and invoke `run()` on that new thread; calling `run()` directly just executes it synchronously on the current thread. Also, a thread cannot be restarted — calling `start()` twice throws `IllegalThreadStateException`.

In modern code I would add that Java 21 gives virtual threads via `Executors.newVirtualThreadPerTaskExecutor()`, which makes thread-per-request cheap.

@@@ jc-26 @@@

Both represent a task to run on another thread. `Callable` was added in Java 5 to fix two limitations of `Runnable`.

| | Runnable | Callable&lt;V&gt; |
| --- | --- | --- |
| Method | `void run()` | `V call()` |
| Returns a value | No | **Yes** |
| Can throw a checked exception | No | **Yes, `throws Exception`** |
| Since | Java 1.0 | Java 5 |
| Submit to executor | `execute()` or `submit()` | `submit()` only |
| Result handle | None (`submit` gives `Future<?>` yielding null) | `Future<V>` |

```java
ExecutorService pool = Executors.newFixedThreadPool(2);

Runnable logIt = () -> log.info("done");        // fire and forget
pool.execute(logIt);

Callable<Integer> count = () -> {
    return jdbcTemplate.queryForObject(SQL, Integer.class);  // may throw a checked exception
};
Future<Integer> future = pool.submit(count);
Integer rows = future.get();                     // blocks; rethrows as ExecutionException
```

The practical consequence: with `Runnable` an exception in the task kills the thread and is easy to lose. With `Callable` the exception is captured and rethrown wrapped in an `ExecutionException` when you call `future.get()`, so failures are not silently swallowed.

I use `Runnable` for fire-and-forget side effects and `Callable` whenever I need a result or want exception propagation.

@@@ jc-27 @@@

Because `wait()` and `notify()` operate on a **monitor lock**, and every object in Java has a monitor — not just threads.

The synchronisation model is that a thread locks an *object* to enter a `synchronized` block. So the wait set belongs to the object being used as the lock, not to the thread doing the waiting. Putting these methods on `Object` means any object can be used as a coordination point:

```java
final Object lock = new Object();   // a plain Object works as a monitor

synchronized (lock) {
    while (!conditionMet) {
        lock.wait();        // releases lock's monitor, parks this thread in lock's wait set
    }
    // proceed
}

// another thread
synchronized (lock) {
    conditionMet = true;
    lock.notifyAll();       // wakes threads waiting on lock's monitor
}
```

If `wait()` lived on `Thread`, you could not express "wait until *this shared resource* is ready", only "wait on a thread", which is not the relationship you need. It would also mean a thread waiting on multiple locks made no sense.

Two related points that usually come next:

- You must hold the object's monitor to call `wait()`/`notify()` on it, otherwise you get `IllegalMonitorStateException`.
- Always call `wait()` inside a `while` loop, not an `if`, because of spurious wakeups and because another thread may have consumed the condition before you reacquired the lock.

@@@ jc-28 @@@

`join()` makes the calling thread wait until the thread you call it on has finished. It is how you sequence work without polling.

```java
Thread worker = new Thread(() -> loadData());
worker.start();

worker.join();          // main blocks here until worker terminates
System.out.println("data is ready");
```

There are timed overloads that give up after a while, so you do not block forever:

```java
worker.join(5000);              // wait at most 5 seconds
if (worker.isAlive()) {
    log.warn("worker still running, moving on");
}
```

A common use is fanning out and then gathering:

```java
List<Thread> threads = urls.stream().map(url -> new Thread(() -> fetch(url))).toList();
threads.forEach(Thread::start);
for (Thread thread : threads) thread.join();   // all done before we continue
```

Details worth mentioning: `join()` throws `InterruptedException`, it internally uses `wait()` on the thread object (which is why a terminating thread's `notifyAll` releases joiners), and joining a thread that has already finished returns immediately. In modern code I would usually prefer `CompletableFuture.allOf(...)` or `ExecutorService.invokeAll(...)` over manual joins.

@@@ jc-29 @@@

A thread moves through six states, which are the values of the `Thread.State` enum.

```mermaid
stateDiagram-v2
  [*] --> NEW: new Thread()
  NEW --> RUNNABLE: start()
  RUNNABLE --> RUNNING: scheduler picks it
  RUNNING --> RUNNABLE: yield() or time slice ends
  RUNNING --> BLOCKED: waiting for a monitor lock
  BLOCKED --> RUNNABLE: lock acquired
  RUNNING --> WAITING: wait(), join(), park()
  WAITING --> RUNNABLE: notify() or notifyAll()
  RUNNING --> TIMED_WAITING: sleep(n), wait(n), join(n)
  TIMED_WAITING --> RUNNABLE: timeout expires or notified
  RUNNING --> TERMINATED: run() returns or throws
  TERMINATED --> [*]
```

| State | Meaning | How it gets there |
| --- | --- | --- |
| **NEW** | Created but not started | `new Thread()` |
| **RUNNABLE** | Eligible to run, may or may not be on a CPU right now | `start()` |
| **BLOCKED** | Waiting to acquire a monitor lock | Contended `synchronized` block |
| **WAITING** | Waiting indefinitely for another thread | `wait()`, `join()`, `LockSupport.park()` |
| **TIMED_WAITING** | Waiting with a deadline | `sleep(n)`, `wait(n)`, `join(n)` |
| **TERMINATED** | Finished | `run()` returned or threw |

Two points that come up as follow-ups: the JVM does not expose a separate RUNNING state (running threads report RUNNABLE, since whether it is on a core is the OS scheduler's business), and a terminated thread cannot be restarted — calling `start()` again throws `IllegalThreadStateException`.

The BLOCKED-versus-WAITING distinction is a favourite: BLOCKED means competing for a lock, WAITING means voluntarily standing down until signalled.

@@@ jc-30 @@@

The critical difference is what happens to the lock.

| | sleep() | wait() |
| --- | --- | --- |
| Defined in | `Thread` (static) | `Object` |
| Releases the monitor lock | **No** | **Yes** |
| Needs to be in a `synchronized` block | No | **Yes**, or `IllegalMonitorStateException` |
| Woken by | Timeout expiring, or `interrupt()` | `notify()` / `notifyAll()`, timeout, or `interrupt()` |
| Purpose | Pause this thread for a fixed time | Wait for a condition another thread will satisfy |
| Thread state | TIMED_WAITING | WAITING or TIMED_WAITING |

That "does not release the lock" property is why `sleep()` inside a `synchronized` block is a common bug — every other thread stays blocked for the whole duration.

```java
synchronized (lock) {
    Thread.sleep(5000);   // holds the lock for 5s: nobody else can enter
}

synchronized (lock) {
    while (queue.isEmpty()) {
        lock.wait();      // releases the lock so a producer can fill the queue
    }
    process(queue.poll());
}
```

Both throw `InterruptedException`, and neither is a substitute for the other: `sleep` is about time, `wait` is about coordination.

@@@ jc-31 @@@

`CountDownLatch` is a one-shot gate that lets one or more threads wait until a fixed number of operations complete. You initialise it with a count, workers call `countDown()`, and waiters block in `await()` until the count reaches zero.

```java
int taskCount = 3;
CountDownLatch latch = new CountDownLatch(taskCount);
ExecutorService pool = Executors.newFixedThreadPool(taskCount);

for (String service : List.of("orders", "inventory", "pricing")) {
    pool.submit(() -> {
        try {
            warmUpCache(service);
        } finally {
            latch.countDown();      // always in finally, or await() hangs forever
        }
    });
}

latch.await();                       // main blocks until all three finish
// or: latch.await(30, TimeUnit.SECONDS) to avoid waiting forever
System.out.println("all caches warm, accepting traffic");
pool.shutdown();
```

Key characteristics:

- **Not reusable.** Once the count hits zero it stays there; there is no reset. If you need a reusable barrier, use `CyclicBarrier`.
- `countDown()` never blocks; only `await()` does.
- Always call `countDown()` in a `finally` block, otherwise a failing task deadlocks the waiter.
- Use the timed `await` overload in production so a stuck worker cannot hang the application.

Real uses I would cite: waiting for several microservice health checks or cache warm-ups before marking the app ready, and in tests, waiting for asynchronous callbacks to fire before asserting.

`CountDownLatch` waits for *events* to happen; `CyclicBarrier` waits for *threads* to arrive at a common point and can be reused.

@@@ jc-32 @@@

A `Semaphore` limits how many threads can access a resource concurrently. It holds a number of permits; `acquire()` takes one and blocks if none are free, `release()` returns one.

```java
// Allow at most 5 concurrent calls to a fragile downstream API
private final Semaphore permits = new Semaphore(5);

public Response call(Request request) throws InterruptedException {
    permits.acquire();                     // blocks if 5 calls are already in flight
    try {
        return downstream.send(request);
    } finally {
        permits.release();                 // always release, or you leak permits
    }
}
```

Useful variations:

```java
new Semaphore(5, true);                        // fair: FIFO, avoids starvation
if (permits.tryAcquire()) { ... }              // non-blocking, returns immediately
permits.tryAcquire(2, TimeUnit.SECONDS);       // bounded wait
permits.acquire(3);                            // take several permits at once
new Semaphore(1);                              // binary semaphore, acts like a mutex
```

How it differs from a lock: a `Semaphore` counts permits and has no notion of ownership, so a permit acquired by one thread can be released by another. A `ReentrantLock` is owned by the acquiring thread and is reentrant. That makes a semaphore right for resource pools and rate limiting, and a lock right for mutual exclusion.

Real uses: capping concurrent database connections, throttling calls to a rate-limited third-party API, and bounding the number of in-flight file uploads.

@@@ jc-33 @@@

`Future` (Java 5) is a read-only handle on a pending result. `CompletableFuture` (Java 8) implements `Future` but adds composition, chaining and manual completion.

The core problem with `Future` is that the only way to get the value is `get()`, which blocks:

```java
Future<Integer> future = pool.submit(() -> compute());
Integer value = future.get();     // blocks the calling thread — no callbacks available
```

`CompletableFuture` lets you describe what should happen next without blocking:

| | Future | CompletableFuture |
| --- | --- | --- |
| Get the result | Blocking `get()` only | Callbacks: `thenApply`, `thenAccept`, `thenCompose` |
| Chain / combine | Not possible | `thenCombine`, `allOf`, `anyOf` |
| Complete manually | No | `complete(value)`, `completeExceptionally(e)` |
| Exception handling | Catch around `get()` | `exceptionally`, `handle`, `whenComplete` |
| Timeout | `get(timeout, unit)` | `orTimeout`, `completeOnTimeout` |

```java
CompletableFuture<Employee> employee = CompletableFuture.supplyAsync(() -> fetchEmployee(id));
CompletableFuture<Department> department = CompletableFuture.supplyAsync(() -> fetchDepartment(id));

CompletableFuture<EmployeeView> view = employee
        .thenCombine(department, EmployeeView::new)          // run both, then merge
        .orTimeout(3, TimeUnit.SECONDS)
        .exceptionally(error -> EmployeeView.fallback());     // graceful degradation

view.thenAccept(this::respond);   // non-blocking callback
```

This is exactly the pattern I use when an endpoint has to aggregate several downstream microservice calls: fire them in parallel, combine, and fall back if one fails, rather than adding up the latencies sequentially.

One caveat: by default `supplyAsync` uses the common `ForkJoinPool`, which is sized for CPU-bound work. For blocking I/O I pass an explicit executor.

@@@ jc-34 @@@

Creating a raw `Thread` per task has four problems that `ExecutorService` solves.

**1. Thread creation is expensive.** Each thread needs its own stack (about 1 MB by default) and an OS-level thread. A pool creates them once and reuses them.

**2. No bound on concurrency.** `new Thread()` in a loop over incoming requests will happily create thousands and exhaust memory. A pool has a fixed size and a bounded queue, so load is throttled instead of crashing the JVM.

**3. No result or exception handling.** A raw thread cannot return a value, and an exception inside `run()` kills the thread silently. `submit()` gives you a `Future`, which carries both.

**4. No lifecycle management.** You would have to track and join every thread yourself. The pool gives you `shutdown()`, `awaitTermination()` and scheduling.

```java
// Manual: unbounded, no results, no lifecycle
for (Request request : requests) {
    new Thread(() -> handle(request)).start();     // could be 10,000 threads
}

// Pooled: bounded, results available, managed shutdown
ExecutorService pool = Executors.newFixedThreadPool(10);
List<Future<Response>> futures = requests.stream()
        .map(request -> pool.submit(() -> handle(request)))
        .toList();

for (Future<Response> future : futures) {
    Response response = future.get();   // exceptions surface here as ExecutionException
}

pool.shutdown();
pool.awaitTermination(30, TimeUnit.SECONDS);
```

I would also mention that in production I usually configure `ThreadPoolExecutor` directly rather than using the `Executors` factories, because `newFixedThreadPool` uses an unbounded queue (which can hide a backlog until you run out of memory) and `newCachedThreadPool` has no cap on thread count:

```java
new ThreadPoolExecutor(
    10, 20,                                    // core and max pool size
    60, TimeUnit.SECONDS,                       // idle keep-alive
    new ArrayBlockingQueue<>(100),               // bounded queue
    new ThreadPoolExecutor.CallerRunsPolicy());  // backpressure instead of dropping work
```

@@@ jc-35 @@@

A deadlock is when two or more threads are each holding a lock the other needs, so none of them can ever proceed.

```mermaid
flowchart LR
  T1["Thread 1: holds Lock A"] -->|"wants Lock B"| LB["Lock B"]
  T2["Thread 2: holds Lock B"] -->|"wants Lock A"| LA["Lock A"]
  LB --> T2
  LA --> T1
```

```java
// Classic deadlock: two threads lock the same pair in opposite order
Thread one = new Thread(() -> {
    synchronized (lockA) {
        sleep(50);
        synchronized (lockB) { transfer(); }      // waits for lockB forever
    }
});

Thread two = new Thread(() -> {
    synchronized (lockB) {
        sleep(50);
        synchronized (lockA) { transfer(); }      // waits for lockA forever
    }
});
```

It requires all four Coffman conditions at once: mutual exclusion, hold-and-wait, no preemption, and circular wait. Break any one and the deadlock cannot happen.

**How to prevent it:**

1. **Lock ordering** — the most practical fix. Always acquire locks in a globally consistent order, for example by account id, so a cycle is impossible.

```java
Account first  = a.id() < b.id() ? a : b;
Account second = a.id() < b.id() ? b : a;
synchronized (first) { synchronized (second) { transfer(a, b, amount); } }
```

2. **Timeouts with `tryLock`** — break hold-and-wait by giving up and retrying.

```java
if (lockA.tryLock(1, TimeUnit.SECONDS)) {
    try {
        if (lockB.tryLock(1, TimeUnit.SECONDS)) {
            try { transfer(); } finally { lockB.unlock(); }
        }
    } finally { lockA.unlock(); }
}
```

3. **Reduce lock scope** — hold one lock at a time, or use a single coarser lock.
4. **Prefer higher-level constructs** — `ConcurrentHashMap`, atomic classes, immutable objects and message passing avoid explicit locking altogether.

**How to detect it:** take a thread dump with `jstack <pid>` or `kill -3 <pid>`. The JVM explicitly prints "Found one Java-level deadlock" with the two threads and locks involved. `jconsole` and VisualVM also have a deadlock detector, and in production our APM (Datadog) alerts on stuck threads.

@@@ jc-36 @@@

Synchronisation controls concurrent access to shared mutable state, so that only one thread at a time can execute a critical section. It provides two guarantees: **mutual exclusion** (one thread at a time) and **visibility** (changes made by one thread become visible to the next thread that acquires the lock).

Without it you get race conditions:

```java
private int count = 0;
public void increment() { count++; }   // not atomic: read, add, write — two threads can lose an update
```

**Ways to synchronise:**

```java
// 1. Synchronized method — locks on 'this'
public synchronized void increment() { count++; }

// 2. Static synchronized method — locks on the Class object
public static synchronized void incrementGlobal() { total++; }

// 3. Synchronized block — narrower scope, explicit lock object
private final Object lock = new Object();
public void increment() {
    doExpensiveUnsharedWork();          // not inside the lock
    synchronized (lock) { count++; }     // only the critical section is locked
}

// 4. ReentrantLock — tryLock, timeouts, fairness, multiple conditions
private final ReentrantLock lock = new ReentrantLock();
public void increment() {
    lock.lock();
    try { count++; } finally { lock.unlock(); }   // unlock in finally, always
}

// 5. Atomic classes — lock free, CAS based, best for simple counters
private final AtomicInteger count = new AtomicInteger();
public void increment() { count.incrementAndGet(); }

// 6. volatile — visibility only, no atomicity. Fine for a flag, wrong for a counter
private volatile boolean running = true;
```

How I choose: `AtomicInteger`/`AtomicLong` for counters, `ConcurrentHashMap` for shared maps, a `synchronized` block for a small critical section, and `ReentrantLock` when I need `tryLock`, a timeout or condition variables. The best option is usually to avoid shared mutable state entirely with immutable objects.

A detail interviewers probe: `synchronized` is **reentrant**, so a thread already holding a lock can enter another synchronized block on the same object without deadlocking itself.

@@@ jc-37 @@@

`ReadWriteLock` splits a lock into a read lock and a write lock. Many threads may hold the read lock at once, but the write lock is exclusive. It is the right choice for data that is read far more often than written, such as a cache or configuration.

```java
public class ConfigCache {
    private final Map<String, String> cache = new HashMap<>();
    private final ReadWriteLock lock = new ReentrantReadWriteLock();

    public String get(String key) {
        lock.readLock().lock();          // many readers concurrently
        try {
            return cache.get(key);
        } finally {
            lock.readLock().unlock();
        }
    }

    public void put(String key, String value) {
        lock.writeLock().lock();         // exclusive: blocks all readers and writers
        try {
            cache.put(key, value);
        } finally {
            lock.writeLock().unlock();
        }
    }
}
```

| | Read lock | Write lock |
| --- | --- | --- |
| Concurrent holders | Many | One |
| Blocks readers | No | Yes |
| Blocks writers | Yes | Yes |

Details worth knowing:

- You can **upgrade** by releasing the read lock and taking the write lock, but you cannot hold both — attempting to acquire the write lock while holding the read lock deadlocks.
- Downgrading (write lock, then acquire read lock, then release write) is supported.
- Construct with `new ReentrantReadWriteLock(true)` for fairness, which prevents writer starvation under heavy read traffic.
- Java 8 added `StampedLock`, which supports optimistic reads and is faster still, at the cost of not being reentrant.

Compared with plain `synchronized`, the gain is that reads no longer serialise. If your workload is 95% reads, that is a substantial throughput improvement.

@@@ jc-38 @@@

A marker interface is an interface with no methods. It carries no behaviour; it exists purely so that code can check the type at runtime and change what it does. The JDK examples are `Serializable`, `Cloneable`, `Remote` and `RandomAccess`.

```java
public interface Serializable { }    // that is the entire definition
```

**How it works:** the JVM or a library does an `instanceof` check.

```java
// Conceptually what ObjectOutputStream does
if (!(object instanceof Serializable)) {
    throw new NotSerializableException(object.getClass().getName());
}
```

So `implements Serializable` is a promise to the serialisation machinery that this class is safe to write to a stream. `Cloneable` works the same way — `Object.clone()` throws `CloneNotSupportedException` if the class does not implement it. `RandomAccess` on `ArrayList` tells `Collections.binarySearch` it can use index-based access rather than an iterator.

Your own version:

```java
public interface Auditable { }

public class Order implements Auditable { }

// A framework hook that reacts to the marker
public void save(Object entity) {
    repository.persist(entity);
    if (entity instanceof Auditable) {
        auditLog.record(entity);
    }
}
```

**Modern alternative:** annotations replaced most marker interfaces, because they can carry parameters, be applied to methods and fields, and have retention policies. A marker interface still has one advantage — it is a *type*, so the compiler can enforce it in a method signature:

```java
void persist(Serializable entity);   // compile-time enforcement, which an annotation cannot give you
```

@@@ jc-39 @@@

Serialization is converting an object's state into a byte stream so it can be persisted to disk, cached, or sent over a network. Deserialization is reconstructing the object from those bytes.

In Java it is enabled by implementing the `Serializable` marker interface, after which `ObjectOutputStream` can write the object graph — the object plus everything it references, transitively.

```java
public class Employee implements Serializable {
    private static final long serialVersionUID = 1L;   // version contract
    private String name;
    private transient String password;   // excluded from the byte stream
}
```

**What gets written:** the class name and `serialVersionUID`, plus all non-`static`, non-`transient` fields, recursively for referenced objects.

**`serialVersionUID`** is the compatibility check. It is compared on deserialization; if it does not match, you get an `InvalidClassException`. If you omit it the compiler generates one from the class structure, which means an innocent change like adding a field breaks compatibility with previously serialised data. Always declare it explicitly.

Rules and gotchas:

- Every referenced object must also be `Serializable`, or you get a `NotSerializableException`.
- `static` fields are class state, not instance state, so they are not serialised.
- Java deserialization is a well-known security risk. Deserializing untrusted bytes can execute arbitrary code, which is why in real services I use JSON via Jackson rather than Java native serialization for anything crossing a trust boundary.

In practice, what I actually use serialization for is HTTP payloads and message queues, where the format is JSON or Avro, not Java's binary format. Java `Serializable` still shows up in session replication and distributed caches.

@@@ jc-40 @@@

`transient` marks a field to be skipped during serialization. On deserialization it comes back as the type's default value — `null` for objects, `0` for numbers, `false` for booleans.

Two reasons to use it:

**Security** — do not write secrets to disk or a network stream.

```java
public class User implements Serializable {
    private String username;
    private transient String password;      // never serialised
    private transient String sessionToken;
}
```

**Derived or non-serialisable state** — fields that can be recomputed, or that simply cannot be serialised.

```java
public class Report implements Serializable {
    private List<BigDecimal> amounts;
    private transient BigDecimal total;      // recompute instead of storing
    private transient Connection connection; // not Serializable at all
}
```

That second case matters: without `transient`, a non-serialisable field like a `Connection`, `Thread` or `Socket` causes a `NotSerializableException` for the whole object.

To restore derived state after deserialization, implement `readObject`:

```java
private void readObject(ObjectInputStream in) throws IOException, ClassNotFoundException {
    in.defaultReadObject();                                        // read the non-transient fields
    this.total = amounts.stream().reduce(BigDecimal.ZERO, BigDecimal::add);  // rebuild
}
```

A useful comparison: `transient` excludes a field from serialization, `volatile` affects thread visibility, and `static` fields are not serialised either — but because they belong to the class, not because they are marked.

@@@ jc-41 @@@

Implement `Serializable`, then use `ObjectOutputStream` to write and `ObjectInputStream` to read.

```java
public class Employee implements Serializable {
    private static final long serialVersionUID = 1L;
    private Long id;
    private String name;
    private transient String password;
    // constructor, getters
}
```

**Serialize:**

```java
try (ObjectOutputStream out = new ObjectOutputStream(new FileOutputStream("employee.ser"))) {
    out.writeObject(employee);
}
```

**Deserialize:**

```java
try (ObjectInputStream in = new ObjectInputStream(new FileInputStream("employee.ser"))) {
    Employee employee = (Employee) in.readObject();   // throws ClassNotFoundException
}
```

To or from a byte array, which is what you would do for a cache or a message queue:

```java
ByteArrayOutputStream buffer = new ByteArrayOutputStream();
try (ObjectOutputStream out = new ObjectOutputStream(buffer)) {
    out.writeObject(employee);
}
byte[] bytes = buffer.toByteArray();
```

You can customise the process with two private hook methods, which the JVM calls reflectively:

```java
private void writeObject(ObjectOutputStream out) throws IOException {
    out.defaultWriteObject();
    out.writeUTF(encrypt(password));    // store a transient field, encrypted
}

private void readObject(ObjectInputStream in) throws IOException, ClassNotFoundException {
    in.defaultReadObject();
    this.password = decrypt(in.readUTF());
}
```

What I would add: in real services this is almost always JSON rather than Java binary, because it is language neutral, human readable and versionable.

```java
ObjectMapper mapper = new ObjectMapper();
String json = mapper.writeValueAsString(employee);            // serialize
Employee back = mapper.readValue(json, Employee.class);       // deserialize
```

Deserializing untrusted input with `ObjectInputStream` is a known remote-code-execution vector, so I keep Java native serialization inside trust boundaries only.

@@@ jc-42 @@@

A memory leak in Java is an object that is no longer needed by the application but is still strongly reachable, so the garbage collector cannot reclaim it. Memory usage grows over time and eventually you get an `OutOfMemoryError: Java heap space`.

Unlike C, you never forget to free memory — the problem is always an unintended reference that keeps the object alive.

**The common causes:**

**1. Static collections that only grow.** A `static` field lives as long as the class loader, so anything it references is never collected.

```java
public class Cache {
    private static final Map<String, Object> CACHE = new HashMap<>();   // never evicts
    public static void put(String key, Object value) { CACHE.put(key, value); }
}
```
Fix: bound the cache and give entries a TTL, using Caffeine, Guava, or Redis.

**2. Unclosed resources.** Streams, connections and sockets held open. Fix: try-with-resources.

**3. Listeners and callbacks that are registered but never removed.** The publisher holds a reference to the subscriber forever. Fix: deregister in a `@PreDestroy` or teardown method.

**4. Mutable keys in a HashMap.** If a key's `hashCode` changes after insertion, the entry becomes unreachable through the API but is still referenced by the table. Fix: immutable keys.

**5. `ThreadLocal` in a pooled-thread environment.** Because the thread is reused rather than destroyed, whatever you put in the `ThreadLocal` survives the request. Fix: `remove()` in a `finally` block.

```java
try {
    CONTEXT.set(tenantId);
    handle(request);
} finally {
    CONTEXT.remove();     // essential in a servlet container or executor
}
```

**6. Inner classes.** A non-static inner class holds an implicit reference to its outer instance. Fix: make it `static` when it does not need the outer object.

**How I find them:** watch heap usage and GC frequency in Grafana or Datadog for a sawtooth that trends upward, then take a heap dump with `jmap -dump:live,format=b,file=heap.hprof <pid>` (or run with `-XX:+HeapDumpOnOutOfMemoryError`) and analyse it in Eclipse MAT or VisualVM. MAT's dominator tree points straight at the object retaining the most memory, and the "path to GC root" tells you which reference to remove.

@@@ jc-43 @@@

These are the generational areas of the JVM heap, plus the metadata area outside it. The design assumes most objects die young, so the collector can be cheap in the common case.

```mermaid
flowchart TD
  subgraph heap [Heap]
    subgraph young [Young Generation]
      Eden["Eden: new objects allocated here"]
      S0["Survivor S0"]
      S1["Survivor S1"]
    end
    Old["Old Generation / Tenured: long-lived objects"]
  end
  Meta["Metaspace: class metadata, native memory, outside the heap"]
  Eden -->|"minor GC: survivors copied"| S0
  S0 -->|"minor GC: ages increment"| S1
  S1 -->|"age exceeds tenuring threshold"| Old
  Old -->|"major / full GC"| Freed["reclaimed"]
```

**Young Generation** — where every new object is allocated, in **Eden**. When Eden fills, a **minor GC** runs: live objects are copied into a **Survivor** space (S0/S1, which swap roles each cycle) and their age counter increments. Minor GC is fast because most objects are already unreachable and collection cost is proportional to the *survivors*, not the garbage.

**Old Generation (Tenured)** — objects that survive enough minor GCs (the tenuring threshold, typically 15) get promoted here. It is collected by a **major** or **full GC**, which is much more expensive and historically caused stop-the-world pauses. `OutOfMemoryError: Java heap space` means this area is full of live objects.

**PermGen versus Metaspace** — this is the one they want you to get right:

| | PermGen (Java 7 and earlier) | Metaspace (Java 8 and later) |
| --- | --- | --- |
| Location | Inside the heap | **Native memory**, outside the heap |
| Size | Fixed, `-XX:MaxPermSize` | Grows automatically, optional `-XX:MaxMetaspaceSize` |
| Holds | Class metadata, plus the string pool and static variables | Class metadata only |
| Typical failure | `OutOfMemoryError: PermGen space`, common on repeated redeploys | Much rarer, usually a classloader leak |

PermGen was removed in Java 8 and replaced by Metaspace. Two related moves: the **string pool** was relocated from PermGen to the main heap in Java 7 (so interned strings can be garbage collected), and static variables moved to the heap as well.

Useful flags to mention: `-Xms`/`-Xmx` for heap size, `-Xmn` for young generation size, and `-XX:+UseG1GC` — G1 has been the default since Java 9 and divides the heap into regions rather than contiguous generations, which is how it hits pause-time targets.

@@@ jc-44 @@@

The JVM has three major subsystems: the class loader, the runtime data areas, and the execution engine.

```mermaid
flowchart TD
  Class[".class bytecode"] --> CL["Class Loader Subsystem"]
  CL --> Load["Loading: Bootstrap, Extension, Application loaders"]
  CL --> Link["Linking: verify, prepare, resolve"]
  CL --> Init["Initialization: run static blocks"]
  Init --> Areas["Runtime Data Areas"]
  subgraph Areas
    Method["Method Area / Metaspace: class metadata"]
    Heap["Heap: objects, shared across threads"]
    Stacks["JVM Stacks: one per thread, frames and locals"]
    PC["PC Registers: one per thread"]
    Native["Native Method Stacks"]
  end
  Areas --> Engine["Execution Engine"]
  Engine --> Interp["Interpreter: executes bytecode line by line"]
  Engine --> JIT["JIT Compiler: hot code compiled to native"]
  Engine --> GC["Garbage Collector"]
  Engine --> JNI["JNI to Native Method Libraries"]
```

**1. Class Loader Subsystem** does three things:
- **Loading** — reads the `.class` file. Three built-in loaders follow the delegation hierarchy: Bootstrap (core JDK classes), Extension/Platform, and Application/System (your classpath).
- **Linking** — *verify* the bytecode is valid and safe, *prepare* by giving static fields default values, and *resolve* symbolic references.
- **Initialization** — assign static field values and run static initialiser blocks.

**2. Runtime Data Areas:**
- **Method Area (Metaspace since Java 8)** — class metadata, method bytecode, the runtime constant pool. Shared.
- **Heap** — all objects and arrays. Shared, divided into young and old generations. This is what the GC manages.
- **JVM Stacks** — one per thread, holding a frame per method call with local variables and partial results. `StackOverflowError` comes from here.
- **PC Register** — one per thread, the address of the currently executing instruction.
- **Native Method Stacks** — for native (JNI) calls.

The heap and method area are shared across threads; the stacks, PC register and native stacks are per-thread. That split is exactly why local variables are inherently thread safe and object fields are not.

**3. Execution Engine:**
- **Interpreter** — executes bytecode directly; fast to start, slow for repeated code.
- **JIT compiler** — detects hot methods and compiles them to native code, with optimisations like inlining. This is why the JVM gets faster after warm-up.
- **Garbage collector** — reclaims unreachable heap objects.
- **JNI** — the bridge to native libraries.

One clarification interviewers like: JDK contains the JRE, which contains the JVM. The JDK adds the compiler and tools; the JRE adds the class libraries to the JVM.
