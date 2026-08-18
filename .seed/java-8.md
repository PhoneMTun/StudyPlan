@@@ j8-01 @@@

Yes — Java 8 is the version I use most, and its features changed how I write everyday code.

The ones I use constantly:

- **Lambda expressions** — pass behaviour as an argument instead of writing an anonymous class.
- **Functional interfaces** — `Function`, `Predicate`, `Consumer`, `Supplier`, and the `@FunctionalInterface` annotation.
- **Stream API** — declarative filter/map/reduce pipelines over collections, with `parallelStream()` for CPU-bound work.
- **Optional** — express "might be absent" in the type system instead of returning `null`. Spring Data repositories return `Optional<T>` from `findById`.
- **Default and static methods on interfaces** — evolve an interface without breaking implementers. This is how `Collection.stream()` was added.
- **New Date and Time API** (`java.time`) — `LocalDate`, `LocalDateTime`, `Duration`, `Period`. Immutable and thread safe, unlike the old `Date` and `Calendar`.
- **Method references** — `Employee::getName` as shorthand for a lambda.
- **`CompletableFuture`** — non-blocking composition of async work, which I use to fan out parallel calls to other microservices.

Concrete before-and-after that makes the difference obvious:

```java
// Before Java 8
List<String> names = new ArrayList<>();
for (Employee employee : employees) {
    if (employee.getSalary() > 50000) {
        names.add(employee.getName().toUpperCase());
    }
}
Collections.sort(names);

// Java 8
List<String> names = employees.stream()
        .filter(employee -> employee.getSalary() > 50000)
        .map(employee -> employee.getName().toUpperCase())
        .sorted()
        .collect(Collectors.toList());
```

If asked about newer versions I would add: `var` (10), records, sealed classes and text blocks (14-17), pattern matching for `switch` (21), and virtual threads (21).

@@@ j8-02 @@@

A lambda expression is an anonymous function — a block of behaviour you can pass around as a value. It provides the implementation of a functional interface's single abstract method, with no class name and no boilerplate.

Syntax is `(parameters) -> body`:

```java
() -> System.out.println("no args")
name -> name.length()                              // single parameter, parentheses optional
(a, b) -> a + b                                    // multiple parameters
(String a, String b) -> a.compareTo(b)             // explicit types, usually inferred
(a, b) -> {                                        // block body needs an explicit return
    int sum = a + b;
    return sum * 2;
}
```

The value is in what it replaces:

```java
// Anonymous inner class: 5 lines of ceremony for 1 line of logic
Collections.sort(employees, new Comparator<Employee>() {
    @Override
    public int compare(Employee a, Employee b) {
        return a.getName().compareTo(b.getName());
    }
});

// Lambda
employees.sort((a, b) -> a.getName().compareTo(b.getName()));

// Method reference, cleaner still
employees.sort(Comparator.comparing(Employee::getName));
```

Rules and details worth knowing:

- A lambda can only be used where a **functional interface** is expected — the target type is how the compiler knows which method you are implementing.
- It can capture **effectively final** local variables. You do not need the `final` keyword, but you cannot reassign the variable afterwards.
- `this` inside a lambda refers to the **enclosing instance**, not to the lambda itself. This differs from an anonymous inner class, where `this` is the anonymous object.
- Lambdas are compiled to `invokedynamic` rather than to a separate `.class` file per lambda, which is why they are lighter than anonymous classes.

@@@ j8-03 @@@

A functional interface is an interface with exactly **one abstract method**. That single method is what a lambda expression implements, so functional interfaces are the target types that make lambdas possible.

```java
@FunctionalInterface
public interface Calculator {
    int apply(int a, int b);          // the single abstract method (SAM)

    default Calculator andThenDouble() {         // default methods are allowed
        return (a, b) -> apply(a, b) * 2;
    }

    static Calculator addition() {               // static methods are allowed
        return Integer::sum;
    }

    // Overrides of public Object methods do not count towards the one-method limit
    boolean equals(Object other);
}
```

The built-in ones from `java.util.function` cover most needs:

| Interface | Method | Purpose | Example |
| --- | --- | --- | --- |
| `Predicate<T>` | `boolean test(T)` | A condition | `salary -> salary > 50000` |
| `Function<T,R>` | `R apply(T)` | Transform | `Employee::getName` |
| `Consumer<T>` | `void accept(T)` | Side effect | `System.out::println` |
| `Supplier<T>` | `T get()` | Produce a value lazily | `() -> new Employee()` |
| `BiFunction<T,U,R>` | `R apply(T,U)` | Two inputs, one output | `(a, b) -> a + b` |
| `UnaryOperator<T>` | `T apply(T)` | Same-type transform | `String::toUpperCase` |
| `Runnable` | `void run()` | No input, no output | `() -> log.info("done")` |

**Follow-up: is `@FunctionalInterface` required?**

No — it is optional. Any interface with exactly one abstract method is functional, and a lambda will compile against it whether or not the annotation is present. `Runnable`, `Comparator` and `Callable` were functional interfaces long before the annotation existed.

What the annotation does add is **compile-time safety**. It makes the intent explicit and makes the compiler fail if someone later adds a second abstract method, which would silently break every lambda using that interface. That is why I always add it to my own functional interfaces.

@@@ j8-04 @@@

They are two halves of one mechanism: the functional interface declares the shape of the behaviour, and the lambda supplies it. The compiler infers the parameter and return types from the interface's single abstract method, which is why the lambda can be so terse.

A complete example with my own interface:

```java
@FunctionalInterface
public interface DiscountPolicy {
    BigDecimal apply(BigDecimal price, Customer customer);
}
```

Three different implementations, all as lambdas:

```java
DiscountPolicy none        = (price, customer) -> price;

DiscountPolicy flatTen     = (price, customer) -> price.multiply(new BigDecimal("0.90"));

DiscountPolicy loyaltyTier = (price, customer) -> switch (customer.tier()) {
    case GOLD   -> price.multiply(new BigDecimal("0.80"));
    case SILVER -> price.multiply(new BigDecimal("0.90"));
    default     -> price;
};
```

The interface then becomes a strategy you can inject and swap:

```java
public class Checkout {
    private final DiscountPolicy policy;    // behaviour as a dependency

    public Checkout(DiscountPolicy policy) { this.policy = policy; }

    public BigDecimal total(BigDecimal price, Customer customer) {
        return policy.apply(price, customer);
    }
}

new Checkout(loyaltyTier).total(new BigDecimal("100"), goldCustomer);   // 80.00
```

What the compiler does with `(price, customer) -> price`:

1. Sees the target type is `DiscountPolicy`.
2. Finds its single abstract method `apply(BigDecimal, Customer)`.
3. Infers `price` is a `BigDecimal` and `customer` is a `Customer`.
4. Checks the body's result is assignable to the declared return type.

This is the same relationship the JDK relies on: `list.forEach(System.out::println)` works because `forEach` takes a `Consumer<T>`, and `System.out::println` matches `void accept(T)`. Recognising that pattern is what the question is really testing.

@@@ j8-05 @@@

Both define ordering, but from different places: `Comparable` is the class's own natural ordering, `Comparator` is an external ordering you supply.

| | Comparable&lt;T&gt; | Comparator&lt;T&gt; |
| --- | --- | --- |
| Package | `java.lang` | `java.util` |
| Method | `int compareTo(T other)` | `int compare(T a, T b)` |
| Where the logic lives | Inside the class being sorted | Outside, in a separate object or lambda |
| How many orderings | One (the natural order) | As many as you like |
| Modifies the class | Yes, the class must implement it | No — works on classes you cannot change |
| Used by | `Collections.sort(list)`, `TreeMap`, `TreeSet` | `Collections.sort(list, comparator)`, `stream().sorted(cmp)` |

```java
// Comparable: natural ordering baked into Employee
public class Employee implements Comparable<Employee> {
    private Long id;
    private String name;
    private double salary;

    @Override
    public int compareTo(Employee other) {
        return this.id.compareTo(other.id);      // natural order is by id
    }
}

Collections.sort(employees);                      // uses compareTo
```

```java
// Comparator: any number of alternative orderings, no change to Employee
Comparator<Employee> bySalary = Comparator.comparingDouble(Employee::getSalary);
Comparator<Employee> byName   = Comparator.comparing(Employee::getName);

employees.sort(bySalary.reversed());                        // highest paid first
employees.sort(byName.thenComparing(bySalary).reversed());  // chained, then reversed
employees.sort(Comparator.comparing(Employee::getName,
                                    Comparator.nullsLast(Comparator.naturalOrder())));
```

The contract for both: return negative if this/first sorts before, zero if equal, positive if after. Two rules that cause real bugs — it must be consistent (if `a > b` then `b < a`), and if `compareTo` returns 0 for objects that are not `equals`, a `TreeSet` will treat them as duplicates and drop one.

Since Java 8 I almost always write comparators with the factory methods (`comparing`, `thenComparing`, `reversed`, `nullsFirst`) rather than hand-rolling subtraction, which also avoids integer overflow bugs like `a.getAge() - b.getAge()`.

@@@ j8-06 @@@

The Stream API is a declarative way to process sequences of elements. You describe *what* you want — filter, map, reduce — and the library decides how to execute it, including whether to run in parallel.

A stream is not a data structure. It does not store elements; it is a pipeline of operations over a source.

```java
List<String> topEarners = employees.stream()                          // source
        .filter(employee -> employee.getSalary() > 100_000)           // intermediate
        .map(Employee::getName)                                       // intermediate
        .sorted()                                                     // intermediate
        .limit(10)                                                    // intermediate
        .collect(Collectors.toList());                                // terminal
```

Its defining characteristics:

- **Lazy** — intermediate operations do nothing until a terminal operation runs. This lets the library fuse them into one pass and short-circuit.
- **Single use** — once consumed, a stream is closed. Reusing it throws `IllegalStateException`.
- **Non-mutating** — it does not change the source collection; it produces a new result.
- **Possibly infinite** — `Stream.iterate` and `Stream.generate` produce unbounded streams that you bound with `limit`.

Ways to create one:

```java
list.stream();                              // from a collection
Arrays.stream(array);                        // from an array
Stream.of("a", "b", "c");                    // from values
IntStream.rangeClosed(1, 100);               // primitive range, no boxing
Files.lines(Path.of("data.txt"));            // from a file, lazily
Stream.iterate(1, n -> n * 2).limit(10);     // infinite, then bounded
```

The practical wins I would cite: the code reads like the requirement, grouping and aggregation that used to take fifteen lines of loops and maps becomes one `Collectors.groupingBy`, and switching to parallel is a one-word change.

```java
Map<String, Double> avgSalaryByDept = employees.stream()
        .collect(Collectors.groupingBy(Employee::getDepartment,
                 Collectors.averagingDouble(Employee::getSalary)));
```

@@@ j8-07 @@@

The distinction is what each returns and when work actually happens.

**Intermediate operations** return another `Stream`, so they can be chained. They are **lazy** — they build up the pipeline but execute nothing.

**Terminal operations** return a non-stream result (a value, a collection, or void). They **trigger execution** of the whole pipeline, and they close the stream.

```java
List<String> result = employees.stream()
        .filter(e -> e.getSalary() > 50_000)   // intermediate — nothing runs yet
        .map(Employee::getName)                 // intermediate — still nothing
        .sorted()                               // intermediate — still nothing
        .collect(Collectors.toList());          // TERMINAL — now the whole pipeline runs
```

| Intermediate (lazy, returns Stream) | Terminal (eager, returns a result) |
| --- | --- |
| `filter`, `map`, `flatMap` | `collect`, `toList` |
| `sorted`, `distinct` | `forEach` |
| `limit`, `skip`, `peek` | `reduce`, `count`, `sum` |
| `mapToInt`, `boxed` | `min`, `max`, `average` |
| `takeWhile`, `dropWhile` (Java 9) | `anyMatch`, `allMatch`, `noneMatch` |
| | `findFirst`, `findAny` |

The ones I use most in real code: `filter`, `map`, `flatMap`, `sorted`, `distinct` and `collect` (usually with `Collectors.toList`, `toMap`, `groupingBy`, `joining` or `partitioningBy`), plus `reduce`, `anyMatch` and `findFirst`.

Laziness is not trivia — it changes the number of elements processed:

```java
Optional<String> first = employees.stream()
        .filter(e -> { System.out.println("checking " + e.getName()); return e.getSalary() > 50_000; })
        .map(Employee::getName)
        .findFirst();     // short-circuits: stops at the first match, not the whole list
```

With a million employees and a match at index 3, only four elements are ever examined. `findFirst`, `anyMatch`, `allMatch`, `noneMatch` and `limit` all short-circuit like this.

A related warning: if you build a pipeline of intermediate operations and never call a terminal operation, **nothing happens at all** — a common bug when someone uses `map` for a side effect and forgets the terminal call.

@@@ j8-08 @@@

They solve different problems: a collection stores data, a stream processes it.

| | Collection | Stream |
| --- | --- | --- |
| Purpose | Store and manage elements | Compute over elements |
| Storage | Holds the elements in memory | Holds nothing; pulls from a source |
| Traversal | Any number of times | **Once** — then it is consumed |
| Iteration | External: you write the loop | Internal: the library iterates for you |
| Evaluation | Eager: elements exist when you add them | Lazy: nothing runs until a terminal operation |
| Mutability | Add and remove elements | Never modifies the source |
| Size | Always finite and known | Can be infinite |
| Parallelism | Manual, with threads | `parallelStream()` |

```java
List<String> list = new ArrayList<>(List.of("a", "b"));
list.forEach(System.out::print);      // works
list.forEach(System.out::print);      // works again

Stream<String> stream = list.stream();
stream.forEach(System.out::print);    // works
stream.forEach(System.out::print);    // IllegalStateException: stream has already been operated upon
```

The internal-versus-external iteration point is the conceptually interesting one. With a collection you control the loop, so you decide the order and the threading. With a stream you hand that control to the library, which is exactly what allows it to fuse operations into a single pass, short-circuit early, and switch to parallel execution without you rewriting the logic.

They are complementary rather than competing: you almost always start from a collection, stream over it, and collect back into a collection.

@@@ j8-09 @@@

By default a stream is **sequential** — one thread, elements in encounter order. You opt into parallelism explicitly.

Two ways to get a parallel stream:

```java
employees.parallelStream()                    // directly from a collection
employees.stream().parallel()                 // convert an existing stream
IntStream.range(0, 1000).parallel()
```

Under the hood it splits the source with a `Spliterator` and runs the pieces on the common `ForkJoinPool`, whose size defaults to the number of available processors minus one, then merges the results.

```java
long count = employees.parallelStream()
        .filter(e -> expensiveCheck(e))       // work spread across cores
        .count();
```

The important part of this answer is when *not* to use it. Parallel streams help only under specific conditions:

- The data set is **large** — thousands of elements at least. Splitting and merging has fixed overhead that dominates small inputs.
- The per-element work is **CPU bound and expensive**. For blocking I/O, parallel streams are the wrong tool because they occupy `ForkJoinPool` threads while doing nothing; use `CompletableFuture` with a dedicated executor instead.
- The source **splits cheaply**. `ArrayList` and arrays split well; `LinkedList` and `Stream.iterate` do not.
- The operations are **stateless and side-effect free**. Shared mutable state needs synchronisation, which usually erases the gain.

Two concrete pitfalls I would mention:

```java
// Broken: ArrayList is not thread safe
List<String> names = new ArrayList<>();
employees.parallelStream().forEach(e -> names.add(e.getName()));   // race, may lose or corrupt data

// Correct: let collect handle the merge
List<String> names = employees.parallelStream().map(Employee::getName).toList();
```

And in a server, all parallel streams share the *same* common pool by default, so one long-running parallel stream can starve every other request. If I need it in a web application I run it inside my own `ForkJoinPool` to isolate it.

@@@ j8-10 @@@

`flatMap` transforms each element into a stream and then flattens all those streams into one. It is how you go from a nested structure to a flat one.

The difference from `map` in one line: `map` gives `Stream<Stream<T>>`, `flatMap` gives `Stream<T>`.

```java
List<Department> departments = ...;   // each has List<Employee> employees

// map: one stream per department — awkward nested type
Stream<List<Employee>> nested = departments.stream().map(Department::getEmployees);

// flatMap: a single flat stream of all employees
List<String> allNames = departments.stream()
        .flatMap(department -> department.getEmployees().stream())
        .map(Employee::getName)
        .toList();
```

Other cases where I use it:

```java
// Split lines into words
List<String> words = lines.stream()
        .flatMap(line -> Arrays.stream(line.split("\\s+")))
        .toList();

// Flatten a 2D array
int[] flat = Arrays.stream(matrix).flatMapToInt(Arrays::stream).toArray();

// Drop empties from a stream of Optional
List<Employee> found = ids.stream()
        .map(repository::findById)               // Stream<Optional<Employee>>
        .flatMap(Optional::stream)                // Java 9+: unwraps and drops empties
        .toList();
```

`flatMap` also exists on `Optional` and `CompletableFuture` with the same meaning — unwrap one level of nesting:

```java
Optional<String> city = findEmployee(id)          // Optional<Employee>
        .flatMap(Employee::getAddress)             // Optional<Address>, not Optional<Optional<Address>>
        .map(Address::getCity);
```

@@@ j8-11 @@@

Both were added in Java 8 to let interfaces carry implementations, which they could not do before.

**`default` methods** provide an instance method body that implementing classes inherit and may override.

```java
public interface Vehicle {
    String name();                                     // abstract, must be implemented

    default String describe() {                        // inherited implementation
        return "Vehicle: " + name();
    }
}

public class Car implements Vehicle {
    public String name() { return "car"; }
    // describe() comes for free
}
```

**`static` methods** belong to the interface itself and are not inherited. They are for helpers and factories related to the interface.

```java
public interface Validator {
    boolean isValid(String input);

    static Validator notBlank() {                      // factory, called as Validator.notBlank()
        return input -> input != null && !input.isBlank();
    }
}
```

| | default | static |
| --- | --- | --- |
| Called on | An instance | The interface: `Validator.notBlank()` |
| Inherited by implementers | Yes | **No** |
| Can be overridden | Yes | No |
| Typical use | Evolve an interface without breaking implementers | Utility and factory methods |

**Why `default` exists** is the real answer to this question: backward compatibility. Java 8 needed to add `stream()` to `Collection`, but adding an abstract method to an interface breaks every existing implementation on the planet. Making it a `default` method meant every existing `Collection` implementation got `stream()` and `forEach()` for free, with no source changes.

The trade-off is that default methods reintroduce a form of the diamond problem: if two interfaces declare the same default method, the implementing class must resolve it explicitly with `A.super.method()`.

@@@ j8-12 @@@

`Optional<T>` is a container that either holds a non-null value or is empty. Its purpose is to make "this might be absent" visible in the method signature, instead of returning `null` and hoping the caller remembers to check.

```java
// Before: the signature is a lie — it says Employee but might hand you null
public Employee findByEmail(String email) { ... }

// After: the signature tells the truth, and the compiler makes you deal with it
public Optional<Employee> findByEmail(String email) { ... }
```

Creating and consuming:

```java
Optional.of(employee);                    // throws NPE if the argument is null
Optional.ofNullable(maybeNull);            // empty if null — the one you usually want
Optional.empty();

Optional<Employee> found = repository.findByEmail(email);

found.map(Employee::getName)                        // transform if present
     .filter(name -> !name.isBlank())               // conditionally keep
     .ifPresentOrElse(                              // Java 9
         name -> log.info("found {}", name),
         () -> log.warn("no employee for {}", email));

String name = found.map(Employee::getName).orElse("unknown");          // default value
String name = found.map(Employee::getName).orElseGet(this::lookup);    // lazy default
Employee e  = found.orElseThrow(() -> new ResourceNotFoundException(email));  // fail fast
```

Chaining is where it earns its place, because it removes nested null checks:

```java
// Nested null checks
String city = null;
if (employee != null && employee.getAddress() != null && employee.getAddress().getCity() != null) {
    city = employee.getAddress().getCity().toUpperCase();
}

// Optional chain
String city = Optional.ofNullable(employee)
        .map(Employee::getAddress)
        .map(Address::getCity)
        .map(String::toUpperCase)
        .orElse("UNKNOWN");
```

The misuse to call out, because interviewers look for it:

- **Do not call `get()` without checking.** It throws `NoSuchElementException` and is no better than a NPE. Use `orElse`, `orElseGet` or `orElseThrow`.
- **Do not use `Optional` for fields, constructor parameters or method parameters.** It is designed as a *return type*. It is not `Serializable`, and an optional parameter is better expressed with an overload.
- **Do not return `Optional` for collections.** Return an empty list instead.
- **`isPresent()` followed by `get()`** is just a null check with extra syntax; prefer `map`/`ifPresent`/`orElse`.

The everyday reason this matters: Spring Data JPA returns `Optional<T>` from `findById`, so the idiomatic service method is one line.

```java
public Employee getById(Long id) {
    return repository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Employee", id));
}
```
