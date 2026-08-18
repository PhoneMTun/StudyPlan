@@@ js-01 @@@

**ES6** is **ECMAScript 2015**, the sixth edition of the ECMAScript specification that JavaScript implements. It was the largest single update in the language's history and is the point at which modern JavaScript begins — almost everything people mean by "modern JS" was introduced here.

**ECMAScript versus JavaScript**, worth clarifying because interviewers sometimes probe it: **ECMAScript is the specification**, maintained by TC39 under Ecma International; **JavaScript is the implementation** of that specification in browsers and Node. So "ES6" describes a version of the standard, not a different language.

Since ES6, releases have been **annual and named by year** — ES2016, ES2017, up to ES2024 — each much smaller. That is why "ES6" gets special mention: it was the big one, and the naming convention changed after it.

**What ES6 introduced**, grouped:

| Category | Features |
| --- | --- |
| **Variables** | `let`, `const` — block scoping instead of function scoping |
| **Functions** | Arrow functions, default parameters, rest parameters, spread |
| **Objects and arrays** | Destructuring, shorthand properties, computed property names |
| **Strings** | Template literals with interpolation, `startsWith`, `includes` |
| **Classes** | `class`, `extends`, `super`, `static` — syntax over prototypes |
| **Modules** | `import` / `export` — a native module system at last |
| **Async** | **Promises** — the foundation that `async`/`await` later built on |
| **Collections** | `Map`, `Set`, `WeakMap`, `WeakSet` |
| **Iteration** | Iterators, generators, `for...of` |
| **Other** | `Symbol`, `Proxy`, `Reflect`, tail calls |

**The four I would call out as most consequential:**

**1. `let` and `const`** replaced `var` and fixed the block-scoping problem, which eliminated a whole family of bugs — particularly in loops with closures.

**2. Arrow functions** are not just shorter syntax; they **do not bind their own `this`**, inheriting it lexically from the enclosing scope. That removed the constant need for `.bind(this)` or `var self = this`, which was the single most common source of `this` bugs in older JavaScript.

**3. Promises** gave a real structure for asynchronous code, replacing nested callbacks. `async`/`await` in ES2017 is syntactic sugar over promises, so ES6 is where the whole modern async model starts.

**4. Modules** gave JavaScript native `import`/`export`, replacing the competing CommonJS and AMD conventions.

```javascript
// Before ES6
var self = this;
var names = users.filter(function (u) { return u.active; })
                 .map(function (u) { return u.firstName + ' ' + u.lastName; });

// ES6
const names = users
  .filter(u => u.active)
  .map(({ firstName, lastName }) => `${firstName} ${lastName}`);
```

**The practical point worth adding:** ES6 features are universally supported in modern browsers now, but historically you needed **Babel** to transpile to ES5 for older browsers, and that is why build tooling became standard in front-end development. TypeScript plays a similar role — it compiles down to whichever ECMAScript target you configure.

@@@ js-02 @@@

**Hoisting** is JavaScript's behaviour of moving **declarations** to the top of their scope during the compilation phase, before any code executes. The declaration is hoisted; the **assignment is not**.

That distinction is the whole answer, and it behaves differently for `var`, `let`/`const`, and functions.

**`var` — hoisted and initialised to `undefined`:**

```javascript
console.log(x);   // undefined — not an error
var x = 5;
console.log(x);   // 5

// What the engine effectively does:
// var x;          <- declaration hoisted, initialised to undefined
// console.log(x); <- undefined
// x = 5;          <- assignment stays in place
```

**`let` and `const` — hoisted but NOT initialised.** They exist in the scope but are in the **Temporal Dead Zone (TDZ)** from the start of the block until the declaration is reached. Accessing them there throws:

```javascript
console.log(y);   // ReferenceError: Cannot access 'y' before initialization
let y = 5;
```

This is the precise point most candidates get wrong. `let` and `const` **are** hoisted — saying they are not is inaccurate. The difference is that `var` is initialised to `undefined` while `let`/`const` remain uninitialised, and the TDZ makes access a hard error instead of a silent `undefined`. That error is a feature: it catches a bug that `var` would hide.

**Function declarations — fully hoisted, body included:**

```javascript
greet();   // "Hello" — works, the whole function is hoisted
function greet() { console.log('Hello'); }
```

**Function expressions and arrow functions are not**, because only the variable is hoisted, not the function assigned to it:

```javascript
greet();   // TypeError: greet is not a function  (greet is undefined)
var greet = function () { console.log('Hello'); };

hello();   // ReferenceError: Cannot access 'hello' before initialization
const hello = () => console.log('Hello');
```

**The summary table:**

| Declaration | Hoisted? | Before the declaration line |
| --- | --- | --- |
| `var` | Yes | `undefined` |
| `let` / `const` | Yes | **`ReferenceError`** (TDZ) |
| `function` declaration | Yes, with its body | **Callable** |
| Function expression / arrow | Only the variable | `undefined` or `ReferenceError` |
| `class` | Yes | `ReferenceError` (TDZ) |

**The classic bug hoisting causes**, which is the practical payoff:

```javascript
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100);
}
// 3, 3, 3 — one `i`, function-scoped, already 3 when the callbacks run

for (let i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100);
}
// 0, 1, 2 — a new binding of `i` per iteration
```

**How I would close:** hoisting is why `var` was error-prone, and it is a large part of why `let` and `const` exist. In practice I use `const` by default, `let` when reassignment is needed, and never `var` — which makes hoisting a piece of knowledge for reading legacy code and understanding errors rather than something you rely on.

@@@ js-03 @@@

Three axes of difference: **scope**, **reassignment**, and **hoisting behaviour**.

| | **`var`** | **`let`** | **`const`** |
| --- | --- | --- | --- |
| Scope | **Function** | **Block** `{}` | **Block** `{}` |
| Reassignment | Yes | Yes | **No** |
| Redeclaration in the same scope | **Yes** | No | No |
| Hoisting | Hoisted, initialised `undefined` | Hoisted, **TDZ** | Hoisted, **TDZ** |
| Must be initialised at declaration | No | No | **Yes** |
| Creates a property on `window` (at top level) | **Yes** | No | No |

**1. Scope — the most important difference.**

```javascript
function scopes() {
  if (true) {
    var a = 'var';       // function-scoped: leaks out of the block
    let b = 'let';       // block-scoped
  }
  console.log(a);        // 'var'
  console.log(b);        // ReferenceError: b is not defined
}
```

`var` ignores blocks entirely — only functions create a scope for it. `let` and `const` respect any `{}` block, including `if`, `for` and bare blocks. That is the behaviour that makes them safer.

**2. Reassignment versus redeclaration.**

```javascript
let x = 1;
x = 2;              // fine — reassignment
let x = 3;          // SyntaxError — redeclaration

const y = 1;
y = 2;              // TypeError: Assignment to constant variable

var z = 1;
var z = 2;          // no error at all — silently redeclares, a real source of bugs
```

`var` allowing silent redeclaration is genuinely dangerous in a large file, because you can clobber an existing variable without any warning.

**3. `const` does not mean immutable** — this is the point interviewers most often probe.

```javascript
const user = { name: 'Ana' };
user.name = 'Bo';        // allowed — the object is mutated
user.age = 30;           // allowed
user = {};               // TypeError — the binding cannot be reassigned

const list = [1, 2];
list.push(3);            // allowed — [1, 2, 3]
```

`const` makes the **binding** constant, not the value. For genuine immutability you need `Object.freeze()` (shallow) or a library, or simply a discipline of not mutating.

**4. The loop-and-closure difference**, which is the classic interview example:

```javascript
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));
// 3, 3, 3 — one shared function-scoped binding

for (let i = 0; i < 3; i++) setTimeout(() => console.log(i));
// 0, 1, 2 — a fresh binding per iteration
```

`let` in a `for` loop creates a **new binding each iteration**, which is exactly what closures capturing the loop variable need. This alone eliminated a very common bug class.

**5. Global object pollution.**

```javascript
var a = 1;   // window.a === 1  — pollutes the global object
let b = 2;   // window.b === undefined
```

**What I actually do:** `const` by default, `let` only where reassignment is genuinely needed, and `var` never in new code. Defaulting to `const` is not stylistic pedantry — it communicates intent (this binding will not change) and the linter catches accidental reassignment for you. TypeScript and ESLint configurations generally enforce `prefer-const` for that reason.

@@@ js-04 @@@

**`==` is loose equality with type coercion. `===` is strict equality with no coercion.**

`===` returns `true` only if both operands have the **same type and the same value**. `==` will convert the operands to a common type first, then compare — and the conversion rules are non-obvious enough that they cause bugs.

```javascript
5 === '5'        // false — number vs string
5 ==  '5'        // true  — '5' coerced to 5

0 === false      // false
0 ==  false      // true

null === undefined   // false
null ==  undefined   // true  — a special case in the spec

'' == 0          // true
'' == '0'        // false   <- note: not transitive!
0 == '0'         // true

[] == false      // true
[] == ''         // true
[1] == 1         // true

NaN === NaN      // false — NaN is not equal to anything, including itself
```

The `'' == 0`, `'' == '0'`, `0 == '0'` set is the clearest demonstration of the problem: loose equality is **not transitive**, which means you cannot reason about it reliably.

**Why the coercion is confusing.** `==` follows the abstract equality algorithm: if the types differ, it converts — strings and booleans become numbers, objects are converted to primitives via `valueOf`/`toString`. So `[] == false` is `true` because `[]` becomes `''`, `''` becomes `0`, `false` becomes `0`, and `0 == 0`. Nobody reads that from the code.

**The one legitimate use of `==`** is the `null`/`undefined` check, because `null == undefined` is true and neither equals anything else:

```javascript
if (value == null) { }        // true for null AND undefined — a deliberate idiom
if (value === null || value === undefined) { }   // the explicit equivalent
```

Some style guides allow `== null` for exactly this; others require the explicit form. Either is defensible as long as it is intentional.

**The rule I follow: always `===` and `!==`.** ESLint's `eqeqeq` rule enforces it, and TypeScript's type checking makes most coercion comparisons a compile error anyway. Coerce explicitly when you need to, so the intent is visible:

```javascript
if (Number(input) === 5) { }        // explicit, readable
if (String(id) === '42') { }
```

**Two related comparisons worth knowing**, because they come up as follow-ups:

**`Object.is()`** is like `===` with two corrections:

```javascript
Object.is(NaN, NaN)   // true   (=== gives false)
Object.is(0, -0)      // false  (=== gives true)
```

**Objects compare by reference, not value**, with both operators:

```javascript
{ a: 1 } === { a: 1 }        // false — different objects
const o = { a: 1 };
o === o                       // true — same reference
```

So neither `==` nor `===` does a deep comparison. For that you need a recursive comparison, `JSON.stringify` (fragile — key order matters), or a library such as Lodash's `isEqual`. That is worth mentioning, because "why is my object comparison false?" is a very common real-world confusion.

@@@ js-05 @@@

JavaScript is often called "interpreted", but modern engines are more accurately described as **JIT (Just-In-Time) compiled** — they compile to machine code at runtime, and they do it adaptively based on how the code actually behaves.

**Two phases at a high level:**

**1. The compilation (creation) phase.** Before any code runs, the engine parses it and sets up the execution context. This is where **hoisting** happens: declarations are registered in scope, `var` initialised to `undefined`, `let`/`const` left uninitialised in the Temporal Dead Zone, and function declarations fully available.

**2. The execution phase.** The code runs line by line, assignments happen, and function calls push execution contexts onto the call stack.

**Inside V8 specifically**, which is what Chrome and Node use:

```mermaid
flowchart LR
  Src["Source code"] --> Parse["Parser → AST"]
  Parse --> Ign["Ignition: bytecode interpreter<br/>starts executing immediately"]
  Ign --> Prof["Profiler watches for 'hot' code"]
  Prof -->|"hot function"| Turbo["TurboFan: optimising compiler<br/>→ optimised machine code"]
  Turbo --> Fast["Fast execution"]
  Fast -.->|"assumption violated"| Deopt["Deoptimise back to bytecode"]
  Deopt --> Ign
```

1. **Parsing** produces an **Abstract Syntax Tree**. V8 uses lazy parsing — function bodies are only fully parsed when first needed, which speeds up startup.
2. **Ignition**, the interpreter, compiles the AST to **bytecode** and starts executing straight away. This is why JavaScript starts fast: no long compile step before anything runs.
3. **The profiler** watches execution and identifies **hot** code — functions called many times or loops running many iterations.
4. **TurboFan**, the optimising compiler, recompiles hot functions into **highly optimised machine code**, making **speculative assumptions** based on observed types. If a function has always been called with numbers, it compiles a version specialised for numbers.
5. **Deoptimisation** happens when an assumption is violated — call that function with a string and the optimised code is discarded and execution falls back to bytecode. This is the cost of dynamic typing, and it is why **type-stable code runs faster**: passing consistent types to a function lets the engine keep its optimised version.

**The practical implications worth stating**, since this is what makes the answer more than trivia:

- **Keep object shapes consistent.** V8 tracks "hidden classes" — objects created with the same properties in the same order share an internal shape and can be accessed quickly. Adding properties conditionally or in different orders creates new shapes and slows property access.
- **Keep functions monomorphic.** A function always called with the same argument types stays optimised. One called with numbers, then strings, then objects gets deoptimised.
- **Avoid `delete`** on object properties, which changes the hidden class.
- This is a large part of why **TypeScript helps performance indirectly** — not because types exist at runtime (they are erased) but because type discipline naturally produces the type-stable code the JIT can optimise.

**Where the "interpreted" label comes from**, and how I would frame it: JavaScript is not compiled ahead of time into a distributed binary the way Java is compiled to bytecode or C to machine code — you ship source. But it is not naively interpreted line by line either. The accurate description is **JIT-compiled at runtime with adaptive optimisation**.

**One clarification worth adding** if the interviewer is a Java developer: Java compiles ahead of time to bytecode, then the JVM JIT-compiles hot bytecode to machine code — so the second half of the pipeline is genuinely analogous. The difference is that JavaScript has no ahead-of-time step and no static type information to work from, which is why its optimisation is speculative and can be undone.

@@@ js-06 @@@

`this` refers to the **object that is executing the current function**, and crucially it is determined by **how the function is called**, not where it is defined — with arrow functions as the deliberate exception.

**The rules, in the order the engine applies them:**

**1. Method call — `this` is the object before the dot.**

```javascript
const user = {
  name: 'Ana',
  greet() { console.log(this.name); }
};
user.greet();          // 'Ana' — `this` is `user`
```

**2. Standalone function call — `this` is the global object, or `undefined` in strict mode.**

```javascript
function show() { console.log(this); }
show();                // window (non-strict) / undefined (strict, and in modules)
```

**3. Constructor call with `new` — `this` is the newly created object.**

```javascript
function User(name) { this.name = name; }
const u = new User('Bo');   // `this` is the new object
```

**4. Explicit binding — `call`, `apply`, `bind` set `this` directly.**

```javascript
function greet() { console.log(this.name); }
greet.call({ name: 'Ana' });        // 'Ana'
greet.apply({ name: 'Bo' });        // 'Bo' — same, but args as an array
const bound = greet.bind({ name: 'Cy' });
bound();                            // 'Cy' — permanently bound
```

**5. Arrow functions — `this` is inherited lexically from the enclosing scope and cannot be reassigned.**

```javascript
const obj = {
  name: 'Ana',
  regular() { console.log(this.name); },     // 'Ana'
  arrow: () => console.log(this.name)        // undefined — `this` is the outer scope
};
```

**The classic bug this solves**, and the reason arrow functions matter:

```javascript
const timer = {
  seconds: 0,
  startBroken() {
    setInterval(function () {
      this.seconds++;               // `this` is NOT timer — it is the global/undefined
    }, 1000);
  },
  startWorks() {
    setInterval(() => {
      this.seconds++;               // arrow: `this` is inherited from startWorks → timer
    }, 1000);
  }
};
```

Before arrow functions, the workarounds were `var self = this` or `.bind(this)`. This was the single most common source of `this` confusion in JavaScript, and arrow functions are the fix.

**The other trap — losing `this` by detaching a method:**

```javascript
const user = { name: 'Ana', greet() { console.log(this.name); } };
const fn = user.greet;
fn();                     // undefined — the call site has no object before the dot

setTimeout(user.greet, 100);            // undefined — same problem
setTimeout(() => user.greet(), 100);    // 'Ana' — call it inside an arrow
setTimeout(user.greet.bind(user), 100); // 'Ana' — or bind it
```

This is exactly why React class components needed `this.handleClick = this.handleClick.bind(this)` in the constructor, and why class property arrow functions became the idiom — and ultimately part of why hooks and function components replaced classes.

**The summary table:**

| Call form | `this` |
| --- | --- |
| `obj.method()` | `obj` |
| `fn()` | global / `undefined` (strict) |
| `new Fn()` | the new instance |
| `fn.call(x)` / `fn.apply(x)` / `fn.bind(x)()` | `x` |
| Arrow function | **lexical** — the enclosing scope's `this` |
| Class method | the instance (class bodies are always strict) |
| DOM event handler (`function`) | the element |

**How I would close:** in modern code the question comes up much less, because arrow functions handle callbacks lexically and function components have no `this` at all. My rule is: arrow functions for callbacks so `this` behaves lexically, regular methods in object literals and classes where I *want* `this` to be the instance, and never rely on `this` in a standalone function.

@@@ js-07 @@@

**Scope** is the region of code where a variable is accessible. JavaScript has four kinds.

**1. Global scope** — declared outside any function or block. Accessible everywhere, and with `var` it becomes a property of `window`. Polluting the global scope is why modules exist.

**2. Function (local) scope** — `var`, and function parameters. Visible anywhere inside the function, including nested blocks.

**3. Block scope** — `let` and `const` inside any `{}`, including `if`, `for` and bare blocks. Introduced in ES6, and the reason `let`/`const` are safer than `var`.

**4. Module scope** — a top-level declaration in an ES module is scoped to that module, not global. Modules also imply strict mode.

```javascript
const g = 'global';

function outer() {
  const f = 'function';
  if (true) {
    let b = 'block';
    var v = 'var — function-scoped, leaks out of this block';
    console.log(g, f, b);       // all visible
  }
  console.log(v);               // visible — var ignores blocks
  console.log(b);               // ReferenceError
}
```

**The scope chain — how lookup works.** When a variable is referenced, the engine looks in the current scope, then the enclosing scope, then outward to global. The first match wins; if nothing matches, it is a `ReferenceError`.

```javascript
const a = 'outer';
function level1() {
  const b = 'middle';
  function level2() {
    const c = 'inner';
    console.log(a, b, c);   // finds c locally, b one level out, a at global
  }
  level2();
}
```

Two important properties of the chain: it goes **outward only** — an outer scope cannot see into an inner one — and it is determined by **where the code is written**, not where it is called from. That is **lexical (static) scoping**, and it is what makes closures possible.

**Shadowing** — an inner declaration with the same name hides the outer one:

```javascript
const name = 'outer';
function f() {
  const name = 'inner';    // shadows, does not overwrite
  console.log(name);       // 'inner'
}
f();
console.log(name);         // 'outer'
```

**Where scope becomes practically important:**

**Closures.** An inner function retains access to its enclosing scope even after the outer function returns — that is a closure, and it is a direct consequence of lexical scoping.

**The loop-variable bug**, which is the classic demonstration of block versus function scope:

```javascript
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));   // 3, 3, 3
for (let i = 0; i < 3; i++) setTimeout(() => console.log(i));   // 0, 1, 2
```

With `var` there is **one** function-scoped `i` shared by all three callbacks. With `let` each iteration gets a **new binding**, so each closure captures its own value.

**Avoiding global pollution.** Before modules, the idiom was an IIFE to create a private scope:

```javascript
(function () {
  var privateThing = 'not global';
})();
```

Modules made that unnecessary, but you still see it in older code and bundled output.

**How I would summarise:** JavaScript uses lexical scoping with a scope chain resolved outward. The practical rules that follow are to use `const` and `let` for block scoping, keep declarations in the narrowest scope that works, and avoid the global scope entirely by using modules. Understanding the scope chain is also what makes closures make sense rather than seem like magic.

@@@ js-08 @@@

**A closure is a function together with the scope in which it was created.** When a function is defined inside another function, it keeps access to the outer function's variables — even after the outer function has returned.

```javascript
function counter() {
  let count = 0;                    // local to counter

  return function () {
    count++;                        // still accessible after counter() has returned
    return count;
  };
}

const increment = counter();
increment();   // 1
increment();   // 2
increment();   // 3 — `count` persists, and nothing else can reach it
```

Normally `count` would be garbage collected when `counter()` returned. It is not, because the returned function still references it, so the engine keeps that scope alive. **That retained scope is the closure.**

**Why closures exist:** they are a direct consequence of **lexical scoping**. A function's scope chain is determined by where it is written, so an inner function always has a reference to its enclosing scope.

**What closures are actually used for:**

**1. Data privacy — the module pattern.** Before `#private` fields, closures were how you got private state:

```javascript
function createAccount(initial) {
  let balance = initial;                          // genuinely private

  return {
    deposit(amount) { balance += amount; return balance; },
    getBalance() { return balance; }
  };
}

const acct = createAccount(100);
acct.deposit(50);      // 150
acct.balance;          // undefined — no external access at all
```

**2. Function factories** — configured functions:

```javascript
const multiplyBy = factor => n => n * factor;
const double = multiplyBy(2);
const triple = multiplyBy(3);
double(5);   // 10
```

**3. Callbacks and event handlers** retaining context:

```javascript
function attach(label) {
  button.addEventListener('click', () => console.log(`clicked: ${label}`));
}
```

**4. Debounce and throttle** — the canonical practical example, and worth being able to write:

```javascript
function debounce(fn, delay) {
  let timeoutId;                                // held in the closure across calls
  return function (...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn.apply(this, args), delay);
  };
}

const search = debounce(query => api.search(query), 300);
```

**5. Memoisation** — a cache that lives in the closure:

```javascript
function memoize(fn) {
  const cache = new Map();
  return arg => {
    if (!cache.has(arg)) cache.set(arg, fn(arg));
    return cache.get(arg);
  };
}
```

**6. React hooks are built on closures.** `useState` returns a setter that closes over the state slot, and `useEffect` closes over the values in scope at render time. The **stale closure** problem in React — an effect capturing an old value because its dependency array is wrong — is exactly a closure behaving as specified. Being able to make that connection is a strong point in an interview.

**The classic gotcha, which the interviewer may present:**

```javascript
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100);
}
// 3, 3, 3 — all three closures capture the SAME function-scoped `i`

for (let i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100);
}
// 0, 1, 2 — `let` creates a new binding per iteration, so each closure has its own
```

Note that closures capture **variables by reference, not values**. That is why the `var` version prints 3 three times: all three functions share one variable that has reached 3 by the time they run.

**The one caution I would mention:** closures keep their enclosing scope alive, so a long-lived closure holding a reference to something large — a DOM node, a big array — prevents it from being garbage collected. That is a genuine cause of **memory leaks**, particularly with event listeners that are never removed. The fix is to remove listeners on cleanup, which is exactly what a React `useEffect` cleanup function is for.

@@@ js-09 @@@

**Callback hell** — also called the "pyramid of doom" — is deeply nested callbacks in asynchronous code, producing something that is very hard to read, reason about and error-handle.

```javascript
getUser(userId, (err, user) => {
  if (err) return handle(err);
  getOrders(user.id, (err, orders) => {
    if (err) return handle(err);
    getOrderItems(orders[0].id, (err, items) => {
      if (err) return handle(err);
      getProduct(items[0].productId, (err, product) => {
        if (err) return handle(err);
        console.log(product);              // finally
      });
    });
  });
});
```

**Why it is a genuine problem, not just ugly:**

1. **Unreadable** — the logic reads inside-out and rightward, and nesting grows with each step.
2. **Error handling is repeated at every level**, and easy to forget at one of them.
3. **Hard to modify** — inserting a step means re-indenting everything below it.
4. **No easy way to run things in parallel** or to compose steps.
5. **Hard to debug**, since stack traces through nested anonymous callbacks are unhelpful.

**Fix 1 — Promises.** Flatten the pyramid into a chain, with one error handler for the whole chain:

```javascript
getUser(userId)
  .then(user => getOrders(user.id))
  .then(orders => getOrderItems(orders[0].id))
  .then(items => getProduct(items[0].productId))
  .then(product => console.log(product))
  .catch(handle)                          // one handler for every step
  .finally(() => setLoading(false));
```

**Fix 2 — `async`/`await`, which is what I would actually write.** It makes asynchronous code read like synchronous code, with ordinary `try`/`catch`:

```javascript
async function loadProduct(userId) {
  try {
    const user    = await getUser(userId);
    const orders  = await getOrders(user.id);
    const items   = await getOrderItems(orders[0].id);
    const product = await getProduct(items[0].productId);
    return product;
  } catch (err) {
    handle(err);
  } finally {
    setLoading(false);
  }
}
```

This is flat, sequential, uses normal control flow (`if`, `for`, `try`), and gives usable stack traces. `async`/`await` is syntactic sugar over promises, so it is not a separate mechanism — an `async` function always returns a promise.

**The important optimisation to mention**, because `await` in sequence is a common performance mistake:

```javascript
// Sequential — 3 x 300ms = 900ms, and these do not depend on each other
const user      = await getUser(id);
const settings  = await getSettings(id);
const orders    = await getOrders(id);

// Parallel — 300ms
const [user, settings, orders] = await Promise.all([
  getUser(id), getSettings(id), getOrders(id)
]);
```

Only `await` sequentially when a later call genuinely needs an earlier result. Otherwise `Promise.all`, or `Promise.allSettled` when you want the successful results even if one fails.

**Other mitigations worth naming:** **named functions instead of anonymous ones**, which reduces nesting depth and improves stack traces even with plain callbacks; **modularising** each step into its own function; and libraries such as `async` which were the pre-promise answer and still appear in older Node code.

**The Java parallel** worth drawing if the interviewer is a Java developer: this is the same problem `CompletableFuture` chaining solves versus nested callbacks, and `Promise.all` is the equivalent of `CompletableFuture.allOf`. The reasoning is identical — flatten the composition and centralise error handling.

@@@ js-10 @@@

**A Promise is an object representing the eventual result of an asynchronous operation.** It is a placeholder for a value that is not available yet, which lets you attach handlers now for something that completes later.

**Three states**, and it can only transition once — a settled promise is immutable:

```mermaid
flowchart LR
  P["pending"] -->|"resolve(value)"| F["fulfilled"]
  P -->|"reject(error)"| R["rejected"]
  F --> S["settled — immutable"]
  R --> S
```

| State | Meaning |
| --- | --- |
| **pending** | Initial — not yet completed |
| **fulfilled** | Completed successfully, with a value |
| **rejected** | Failed, with a reason (usually an `Error`) |

"**Settled**" means fulfilled or rejected. Once settled, the state and value never change.

**Creating and consuming:**

```javascript
const promise = new Promise((resolve, reject) => {
  setTimeout(() => {
    Math.random() > 0.5 ? resolve('success') : reject(new Error('failed'));
  }, 1000);
});

promise
  .then(value => console.log(value))       // on fulfilment
  .catch(error => console.error(error))    // on rejection, anywhere in the chain
  .finally(() => console.log('done'));     // always, for cleanup
```

In practice you rarely construct one — you consume promises returned by `fetch`, `axios` or a library. Wrapping a callback API is the main reason to use the constructor.

**Chaining is the key property.** `then` returns a **new promise**, so operations compose and a single `catch` handles failure anywhere in the chain:

```javascript
fetch('/api/orders/42')
  .then(res => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);   // fetch does NOT reject on 4xx/5xx
    return res.json();
  })
  .then(order => fetch(`/api/customers/${order.customerId}`))
  .then(res => res.json())
  .then(customer => render(customer))
  .catch(err => showError(err));
```

That `res.ok` check is worth mentioning: **`fetch` only rejects on a network failure**, not on an HTTP error status. A 500 response fulfils the promise, which surprises people coming from `axios`.

**The combinators**, which is a very common follow-up:

| Method | Resolves when | Rejects when |
| --- | --- | --- |
| **`Promise.all`** | **All** fulfil — returns an array of values | **Any** rejects — fails fast |
| **`Promise.allSettled`** | **All settle** — returns `{status, value/reason}` per promise | Never |
| **`Promise.race`** | The **first** to settle, either way | If the first to settle rejects |
| **`Promise.any`** | The **first to fulfil** | Only if **all** reject |

```javascript
// Parallel — the main performance win
const [user, orders, settings] = await Promise.all([
  getUser(id), getOrders(id), getSettings(id)
]);

// When you want partial success
const results = await Promise.allSettled([a(), b(), c()]);
const ok = results.filter(r => r.status === 'fulfilled').map(r => r.value);

// Timeout pattern
const withTimeout = (p, ms) => Promise.race([
  p,
  new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
]);
```

**`async`/`await` is syntactic sugar over promises**, and this is important to state clearly: an `async` function **always returns a promise**, and `await` simply pauses inside it until a promise settles. They are not an alternative mechanism.

```javascript
async function load(id) {
  const res = await fetch(`/api/orders/${id}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();          // the function returns Promise<Order>
}
```

**Where promises sit in the event loop**, since this links to the event loop question: promise callbacks go on the **microtask queue**, which is drained completely after each macrotask and **before** any `setTimeout` callback. So:

```javascript
setTimeout(() => console.log('timeout'), 0);
Promise.resolve().then(() => console.log('promise'));
console.log('sync');
// sync, promise, timeout
```

**Two mistakes worth naming:**

**Forgetting to return in a chain**, which breaks sequencing:

```javascript
.then(user => { getOrders(user.id); })       // no return — the next .then runs immediately
.then(user => getOrders(user.id))            // correct
```

**Unhandled rejections.** A promise that rejects with no `catch` produces an unhandled rejection, which in Node can terminate the process. Every chain needs a `catch`, or every `await` needs a surrounding `try`.

@@@ js-11 @@@

The features I would actually name, with the ones that changed how code is written first.

**1. `let` and `const`** — block scoping, replacing function-scoped `var` and eliminating a family of loop and closure bugs.

**2. Arrow functions** — shorter, and critically they **do not bind their own `this`**, inheriting it lexically. This removed the need for `.bind(this)` and `var self = this`.

```javascript
const doubled = nums.map(n => n * 2);

// The `this` behaviour is the important part
setInterval(() => this.seconds++, 1000);      // `this` is the enclosing scope
```

**3. Template literals** — interpolation and multi-line strings:

```javascript
const msg = `Hello ${user.name}, you have ${orders.length} orders`;
```

**4. Destructuring** — objects and arrays, including in parameters, with defaults:

```javascript
const { name, email, address: { city } = {} } = user;
const [first, second, ...rest] = items;

function greet({ name, greeting = 'Hello' }) { return `${greeting}, ${name}`; }
```

**5. Spread and rest** — the same `...` syntax in two roles:

```javascript
const merged = { ...defaults, ...overrides };       // spread: shallow copy and merge
const combined = [...a, ...b];
function sum(...nums) { return nums.reduce((t, n) => t + n, 0); }   // rest
```

Spread is the workhorse of immutable updates, which is why it is everywhere in React and Redux code.

**6. Default parameters:**

```javascript
function paginate(page = 0, size = 20) { }
```

**7. Classes** — cleaner syntax over the prototype system, with `extends`, `super`, `static` and getters:

```javascript
class Order extends Entity {
  #total = 0;                     // #private is later, ES2022
  constructor(id, items) { super(id); this.items = items; }
  get total() { return this.items.reduce((t, i) => t + i.price, 0); }
  static fromDto(dto) { return new Order(dto.id, dto.items); }
}
```

Worth noting it is **syntactic sugar over prototypes**, not a new object model — JavaScript still uses prototypal inheritance underneath.

**8. Promises** — the foundation of modern async, and what `async`/`await` (ES2017) builds on.

**9. Modules — `import`/`export`** — a native module system, replacing the competing CommonJS and AMD conventions:

```javascript
export const API_URL = '/api';
export default class OrderService { }
import OrderService, { API_URL } from './order-service.js';
```

**10. `Map`, `Set`, `WeakMap`, `WeakSet`** — real collections. `Map` allows any key type and preserves insertion order; `Set` gives uniqueness cheaply:

```javascript
const unique = [...new Set(array)];        // a very common idiom
```

**11. `for...of`** — iterates **values** rather than keys, and works on any iterable:

```javascript
for (const item of items) { }              // values
for (const key in obj) { }                 // keys — the older, more error-prone form
```

**12. Iterators and generators:**

```javascript
function* idGenerator() { let i = 0; while (true) yield i++; }
```

**13. Enhanced object literals** — shorthand properties and methods, computed keys:

```javascript
const key = 'dynamic';
const obj = { name, email, [key]: value, greet() { } };
```

**14. `Symbol`**, **`Proxy`** and **`Reflect`** — metaprogramming primitives, more used by library authors than in application code.

**The five I would lead with if asked for the most impactful:** `let`/`const`, arrow functions, destructuring with spread, template literals, and promises. Those five appear in essentially every line of modern JavaScript.

**And the context worth adding:** after ES6 the releases became annual and much smaller, so it is worth knowing a few later additions too — `async`/`await` (ES2017), optional chaining `?.` and nullish coalescing `??` (ES2020), and `Array.prototype.at` and `Object.hasOwn` (ES2022). Optional chaining in particular is one of the most useful things added since:

```javascript
const city = user?.address?.city ?? 'unknown';
```

@@@ js-12 @@@

**Event propagation** is how an event travels through the DOM tree when it fires. It has **three phases**, and understanding all three is the answer.

```mermaid
flowchart TD
  D["document"] -->|"1 CAPTURING: down"| B["body"]
  B --> Div["div"]
  Div --> Btn["button ← the click happens here"]
  Btn -->|"2 TARGET phase"| Btn2["button"]
  Btn2 -->|"3 BUBBLING: up"| Div2["div"]
  Div2 --> B2["body"]
  B2 --> D2["document"]
```

**1. Capturing (trickle down)** — the event travels from `document` down through each ancestor toward the target. Listeners only run in this phase if registered with `{ capture: true }`.

**2. Target** — the event reaches the element that was actually clicked.

**3. Bubbling (bubble up)** — the event travels back up through the ancestors to `document`. **This is the default**, and where almost all listeners run.

```html
<div id="outer"><div id="inner"><button id="btn">Click</button></div></div>
```

```javascript
outer.addEventListener('click', () => console.log('outer bubble'));
inner.addEventListener('click', () => console.log('inner bubble'));
btn  .addEventListener('click', () => console.log('button'));

outer.addEventListener('click', () => console.log('outer CAPTURE'), { capture: true });

// Clicking the button logs:
// outer CAPTURE   (phase 1, downward)
// button          (phase 2, target)
// inner bubble    (phase 3, upward)
// outer bubble
```

**Stopping propagation:**

```javascript
element.addEventListener('click', e => {
  e.stopPropagation();            // stop travelling to further elements
  e.stopImmediatePropagation();   // also stop OTHER listeners on THIS element
});
```

Note the distinction: `stopPropagation` prevents ancestors from receiving the event but still runs other listeners on the same element; `stopImmediatePropagation` stops those too. And neither prevents the **default browser action** — that is `preventDefault`, which is a separate concern.

**Why propagation is useful — event delegation.** This is the practical payoff and the reason the concept matters:

```javascript
// Instead of a listener per row — expensive, and broken for rows added later
document.querySelectorAll('.row').forEach(row =>
  row.addEventListener('click', handleRow));

// One listener on the parent, using the propagated event
table.addEventListener('click', e => {
  const row = e.target.closest('.row');
  if (row) handleRow(row.dataset.id);
});
```

The advantages: **one listener instead of hundreds** (less memory, faster setup), and it **works automatically for dynamically added elements**, because the listener is on the parent that already exists. This is how React's event system works internally — it attaches listeners at the root and delegates.

**`target` versus `currentTarget`**, which is a frequent follow-up and a real source of bugs:

```javascript
parent.addEventListener('click', e => {
  e.target;          // the element actually clicked — could be a deeply nested child
  e.currentTarget;   // the element the listener is attached to — always `parent`
  this;              // same as currentTarget, in a regular function
});
```

**Events that do not bubble** — worth knowing because it catches people out: `focus`, `blur`, `mouseenter`, `mouseleave`, `load`, `unload`, and `scroll` on an element. The delegable alternatives are `focusin`/`focusout` (which do bubble) and `mouseover`/`mouseout`.

**How I would summarise:** propagation means an event passes through every ancestor of its target, first downward in the capture phase and then upward in the bubble phase. The default is bubbling, which is what makes **event delegation** possible — attaching one listener to a container to handle events from any of its descendants, including ones added later. `stopPropagation` halts it, and `e.target` versus `e.currentTarget` is the distinction to keep straight.

@@@ js-13 @@@

**`event.preventDefault()`** cancels the browser's **default action** for an event, while letting the event continue to propagate.

Every event has a default browser behaviour, and `preventDefault` is how you take over:

| Element / event | Default action prevented |
| --- | --- |
| `<a href>` click | Navigating to the URL |
| `<form>` submit | Submitting and **reloading the page** |
| `<input type="checkbox">` click | Toggling checked state |
| `keydown` | Typing the character |
| `contextmenu` | Showing the right-click menu |
| `dragover` / `drop` | The browser opening the dropped file |
| `wheel` / `touchmove` | Scrolling |

**The most common use — a form submitted via AJAX:**

```javascript
form.addEventListener('submit', async e => {
  e.preventDefault();                    // without this, the page reloads and the JS is lost
  const data = new FormData(form);
  await fetch('/api/orders', { method: 'POST', body: data });
  showSuccess();
});
```

This is the canonical case. Without `preventDefault`, the browser performs a full page navigation and everything the handler was doing is discarded.

**Other typical uses:**

```javascript
// A link that runs JS instead of navigating
link.addEventListener('click', e => { e.preventDefault(); openModal(); });

// Validation — block submission when invalid
form.addEventListener('submit', e => {
  if (!isValid()) e.preventDefault();
});

// Restrict input to digits
input.addEventListener('keydown', e => {
  if (!/[0-9]/.test(e.key) && e.key !== 'Backspace') e.preventDefault();
});

// Custom drag and drop
zone.addEventListener('dragover', e => e.preventDefault());   // required for drop to fire
zone.addEventListener('drop', e => { e.preventDefault(); handleFiles(e.dataTransfer.files); });
```

**The distinction from `stopPropagation`** is the key point of this question, because they are frequently confused:

| | **`preventDefault()`** | **`stopPropagation()`** |
| --- | --- | --- |
| Stops | The **browser's default action** | The event **travelling to other elements** |
| Does not stop | Propagation — the event still bubbles | The default action — it still happens |
| Example | Form does not reload the page | Parent handlers do not fire |

They are **independent**, and you can use either, both, or neither:

```javascript
child.addEventListener('click', e => {
  e.preventDefault();       // no navigation
  e.stopPropagation();      // parent listeners do not run
});
```

**Two details worth knowing:**

**`event.defaultPrevented`** tells you whether an earlier handler already called it:

```javascript
if (!e.defaultPrevented) { }
```

**Not all events are cancelable.** `event.cancelable` is `false` for some events — `scroll`, and `touchmove` on a **passive** listener. Calling `preventDefault` on a passive listener logs a console warning and does nothing:

```javascript
// Passive listeners improve scroll performance but cannot preventDefault
window.addEventListener('touchmove', handler, { passive: true });
```

**In React**, the same method exists on the synthetic event, and it is required for exactly the same reason:

```jsx
function OrderForm() {
  const handleSubmit = e => {
    e.preventDefault();          // still needed — React does not do it for you
    submitOrder();
  };
  return <form onSubmit={handleSubmit}>…</form>;
}
```

Worth noting that in React, **returning `false` from a handler does not prevent the default** the way it does with inline HTML handlers — you must call `preventDefault` explicitly.

@@@ js-14 @@@

**JavaScript is single-threaded** — it has one call stack and one main thread, so only one piece of JavaScript executes at a time. But the *runtime environment* is multi-threaded, and that distinction is the whole answer.

**What single-threaded means in practice:** there is one call stack, so two functions never run simultaneously. That has a significant benefit — **no race conditions on shared memory, no locks, no `synchronized`, no deadlocks**. Compared with Java concurrency, an entire category of bugs simply does not exist.

The cost is that **blocking the thread blocks everything**: rendering, event handling, everything.

```javascript
function blockEverything() {
  const end = Date.now() + 5000;
  while (Date.now() < end) { }      // 5 seconds of a frozen, unresponsive page
}
```

**But the runtime is not single-threaded.** The browser (or Node) provides **Web APIs** that run on other threads — network requests, timers, file I/O, DOM events. Your JavaScript hands work to them and continues; when they finish, a callback is queued for the single JavaScript thread to pick up.

```mermaid
flowchart LR
  Stack["Call Stack<br/>ONE thread of JS"] --> API["Web APIs / libuv<br/>(separate threads: network, timers, I/O)"]
  API --> MQ["Macrotask queue: setTimeout, I/O, events"]
  API --> Micro["Microtask queue: promises"]
  Micro -->|"drained first, fully"| Loop["Event Loop"]
  MQ --> Loop
  Loop -->|"push callback when the stack is empty"| Stack
```

So an HTTP request does not block: the browser performs it on another thread, and only the **callback** runs on the JavaScript thread. This is why single-threaded JavaScript handles thousands of concurrent connections in Node — it is **concurrent without being parallel**.

```javascript
console.log('1');
setTimeout(() => console.log('2'), 0);     // handed to the timer thread
fetch('/api').then(() => console.log('3')); // handed to the network thread
console.log('4');
// 1, 4, then 2 and 3 when their callbacks are queued
```

**How to get genuine parallelism**, which is the natural follow-up:

**Web Workers** in the browser — a separate thread with its own memory, communicating by message passing. No shared mutable state, so still no locks:

```javascript
// main.js
const worker = new Worker('heavy.js');
worker.postMessage({ data: bigArray });
worker.onmessage = e => console.log('result', e.data);

// heavy.js
onmessage = e => {
  const result = expensiveComputation(e.data.data);   // does not block the UI
  postMessage(result);
};
```

Workers have no DOM access, which is deliberate — it is what preserves the single-threaded DOM model.

**In Node**: **`worker_threads`** for CPU-bound work, **`cluster`** or multiple processes to use multiple cores for request handling, and note that libuv maintains a **thread pool** (four threads by default) for file I/O, DNS and crypto — so some Node work genuinely is parallel under the hood.

**`SharedArrayBuffer`** with `Atomics` allows genuine shared memory between workers, which is the one place JavaScript does have to think about concurrency primitives. It is rare in application code.

**The precise way I would phrase the answer:**

> "JavaScript execution is single-threaded — one call stack, so no two lines of my code run at the same time, which means no locks and no race conditions on shared memory. But the runtime is multi-threaded: the browser or Node handles network, timers and I/O on separate threads and queues callbacks back to the single JavaScript thread via the event loop. So JavaScript is **concurrent but not parallel** by default. For real parallelism you use Web Workers in the browser or `worker_threads` in Node, and those communicate by message passing rather than shared memory."

**The practical consequence** worth ending on: because there is one thread, **never block it**. Long computations should go to a worker or the server; long I/O is already non-blocking. A synchronous loop over a large array, a synchronous `JSON.parse` of a huge payload, or a synchronous file read in Node will freeze the whole application — and in Node, one blocking operation stalls every concurrent request.

@@@ js-15 @@@

**The event loop is the mechanism that lets single-threaded JavaScript handle asynchronous work.** Its job is simple to state: when the call stack is empty, take the next callback from a queue and push it onto the stack.

```mermaid
flowchart TD
  Stack["Call Stack"] -->|"async call"| API["Web APIs / libuv<br/>timers, network, I/O — other threads"]
  API -->|"promise callbacks"| Micro["MICROTASK queue<br/>promises, queueMicrotask, MutationObserver"]
  API -->|"everything else"| Macro["MACROTASK queue<br/>setTimeout, setInterval, I/O, UI events"]
  Loop{"Event Loop:<br/>is the stack empty?"} -->|"1 drain ALL microtasks"| Micro
  Loop -->|"2 then ONE macrotask"| Macro
  Micro --> Stack
  Macro --> Stack
  Stack --> Loop
  Loop -.->|"3 then render"| Render["Browser paint"]
```

**The algorithm, which is the part to state precisely:**

1. Run synchronous code until the **call stack is empty**.
2. **Drain the entire microtask queue** — and any microtasks those add, until it is empty.
3. Take **one** macrotask from the macrotask queue and run it.
4. Render (in the browser).
5. Repeat.

**The critical rule: microtasks have priority and are drained completely.** All pending promise callbacks run before the next `setTimeout`, regardless of ordering in the source.

| **Microtasks** (higher priority) | **Macrotasks** (a.k.a. tasks) |
| --- | --- |
| Promise `.then` / `.catch` / `.finally` | `setTimeout`, `setInterval` |
| `await` continuations | `setImmediate` (Node) |
| `queueMicrotask` | DOM events (click, scroll) |
| `MutationObserver` | Network I/O callbacks |
| `process.nextTick` (Node — even higher) | `requestAnimationFrame` (before paint) |

**The canonical interview example:**

```javascript
console.log('1: sync');

setTimeout(() => console.log('2: timeout'), 0);

Promise.resolve().then(() => console.log('3: promise'));

queueMicrotask(() => console.log('4: microtask'));

console.log('5: sync');

// Output:
// 1: sync
// 5: sync          <- all synchronous code first
// 3: promise       <- microtasks, in order
// 4: microtask
// 2: timeout       <- macrotask last, even with 0ms delay
```

The key insight: `setTimeout(fn, 0)` does **not** mean "run immediately". It means "queue this as a macrotask", which runs only after all synchronous code *and* all microtasks.

**A harder version, showing `async`/`await`:**

```javascript
async function f() {
  console.log('A');
  await null;               // everything after this becomes a microtask
  console.log('C');
}
console.log('start');
f();
console.log('B');
Promise.resolve().then(() => console.log('D'));
// start, A, B, C, D
```

`await` splits the function: the code before it runs synchronously, and the continuation is scheduled as a microtask.

**Why `setTimeout(fn, 0)` is not really 0ms**, worth explaining: the minimum is about 4ms after nesting depth 5 in browsers, and the callback still has to wait for the stack to empty and all microtasks to drain. So a long synchronous loop delays it arbitrarily.

**The starvation trap**, which shows deeper understanding:

```javascript
function starve() {
  Promise.resolve().then(starve);      // infinite microtask recursion
}
starve();
// The macrotask queue is NEVER reached. The page freezes completely —
// no rendering, no event handling — because microtasks are drained exhaustively.
```

An infinite loop of microtasks is more damaging than an infinite `setTimeout` loop, because macrotasks yield between iterations and microtasks do not.

**Why this matters practically:**

- **Never block the stack.** A long synchronous computation delays every callback, freezes rendering and makes the page unresponsive. Break it up with `setTimeout` chunks or move it to a **Web Worker**.
- **Rendering happens between macrotasks**, so a DOM update inside a long synchronous block is not painted until the block finishes. This is why a progress indicator updated in a tight loop never appears.
- **`requestAnimationFrame`** is the right hook for animation, since it runs just before paint.
- **Ordering bugs** — assuming `setTimeout(fn, 0)` runs before a promise callback is a real source of confusion, and knowing the priority rule resolves it.

**In Node** the loop has distinct **phases** — timers, pending callbacks, poll, check (`setImmediate`), close — and `process.nextTick` runs before other microtasks. Worth mentioning as a refinement, though the browser model is what most interviews are after.

@@@ js-16 @@@

These are the two halves of the event loop machinery.

**The call stack** is where function execution is tracked. It is a LIFO stack: calling a function pushes a **frame** containing its arguments and local variables; returning pops it. JavaScript has **one** call stack, which is what "single-threaded" means.

```javascript
function third()  { console.log('third'); }
function second() { third(); }
function first()  { second(); }
first();

// Stack over time:
// [first]
// [first, second]
// [first, second, third]   <- console.log runs here
// [first, second]
// [first]
// []
```

The stack is also what produces a **stack trace** — an error prints the frames currently on it, which is why the trace shows the chain of calls that led to the failure.

**Stack overflow** is what happens when it exceeds its limit:

```javascript
function recurse() { recurse(); }
recurse();   // RangeError: Maximum call stack size exceeded
```

**The callback queue (task queue / macrotask queue)** holds callbacks that are ready to run but must wait for the stack to be empty. When an async operation completes — a timer fires, a response arrives, a click happens — the callback is placed here, not executed directly. That is what prevents async callbacks from interrupting running code.

**How they work together:**

```mermaid
flowchart LR
  Code["Your code"] --> Stack["Call Stack<br/>one frame at a time"]
  Stack -->|"setTimeout / fetch / event"| API["Web APIs<br/>separate threads"]
  API -->|"work complete"| Micro["Microtask queue<br/>promises"]
  API --> Q["Callback (macrotask) queue<br/>timers, I/O, events"]
  Loop{"Event loop:<br/>stack empty?"} -->|"drain all"| Micro
  Loop -->|"then one"| Q
  Micro --> Stack
  Q --> Stack
```

```javascript
console.log('1');                              // straight onto the stack, runs

setTimeout(() => console.log('2'), 1000);      // handed to the timer thread;
                                               // after 1s the callback goes to the queue

fetch('/api').then(() => console.log('3'));    // handed to the network thread;
                                               // the callback goes to the MICROTASK queue

console.log('4');                              // stack, runs

// 1, 4, then 3 (microtask), then 2 (macrotask)
```

**The essential division of responsibility:**

| Component | Role |
| --- | --- |
| **Call stack** | Executes code — one thing at a time |
| **Web APIs / libuv** | Do the actual waiting, on **other threads** |
| **Microtask queue** | Promise callbacks — **drained fully** before any macrotask |
| **Callback (macrotask) queue** | Timers, I/O, DOM events — **one per loop iteration** |
| **Event loop** | Moves callbacks from queue to stack **only when the stack is empty** |

**The two consequences that matter practically:**

**1. A callback never interrupts running code.** Even if a timer expires while a function is executing, its callback waits until the stack empties. This is why there are no race conditions on shared variables in JavaScript — a function always runs to completion.

**2. Blocking the stack blocks everything.** If a function occupies the stack for five seconds, no callback runs, no event is handled and nothing is rendered for five seconds:

```javascript
setTimeout(() => console.log('I wanted to run at 0ms'), 0);
const end = Date.now() + 5000;
while (Date.now() < end) { }        // the callback waits 5 seconds
```

That is the practical reason to never do heavy synchronous work on the main thread, and to move it to a Web Worker or the server instead.

**The priority rule to state, since it is the most commonly missed detail:** the microtask queue is drained **completely** after each macrotask, so all pending promise callbacks run before the next `setTimeout` — regardless of which was scheduled first.

@@@ js-17 @@@

**Dynamically typed** means that types are associated with **values at runtime**, not with variables at compile time. A variable has no declared type, so it can hold any type and can change type freely.

```javascript
let x = 42;          // number
x = 'hello';         // now a string — perfectly legal
x = true;            // now a boolean
x = { a: 1 };        // now an object
x = null;
```

There is no declaration of intent, and no compiler checking whether the usage matches.

**The contrast with Java, which is statically typed:**

```java
int x = 42;
x = "hello";      // compile error: incompatible types
```

Java checks types **before the program runs**; JavaScript discovers them **while it runs**.

**Two things dynamic typing brings with it:**

**1. Type coercion.** Operations on mismatched types are converted rather than rejected:

```javascript
'5' + 3        // '53'   — number coerced to string, concatenation
'5' - 3        // 2      — string coerced to number, subtraction
[] + {}        // '[object Object]'
1 + true       // 2
```

The `+` operator behaving differently from `-` for the same operands is the clearest illustration of why this is a hazard.

**2. Errors surface at runtime, not compile time:**

```javascript
function getLength(x) { return x.length; }
getLength('hello');    // 5
getLength(42);         // undefined — no error, just silently wrong
getLength(null);       // TypeError: Cannot read properties of null — at runtime, in production
```

That second case is the dangerous one: no error, just an `undefined` that propagates until something further downstream breaks in a confusing way.

**A distinction worth drawing, because interviewers probe it: dynamic typing versus weak typing.** They are different axes.

| | Static | Dynamic |
| --- | --- | --- |
| **Strong** | Java, C#, TypeScript | Python |
| **Weak** | C | **JavaScript** |

JavaScript is **dynamically typed and weakly typed** — dynamic because types are checked at runtime, weak because it coerces aggressively rather than erroring. Python is dynamically typed but *strongly* typed: `'5' + 3` raises a `TypeError` rather than guessing. So JavaScript's real problem is the combination of the two.

**Checking types at runtime**, since it is what you have to do without a compiler:

```javascript
typeof 42            // 'number'
typeof 'a'           // 'string'
typeof undefined     // 'undefined'
typeof null          // 'object'   <- a famous bug in the language, kept for compatibility
typeof []            // 'object'   <- not helpful
typeof function(){}  // 'function'

Array.isArray([])            // true — the correct array check
value === null               // the correct null check
Number.isInteger(x)
x instanceof Order
```

**The trade-off honestly stated:**

**Advantages** — less ceremony, faster prototyping, genuinely flexible generic code (a function that handles any shape needs no generics or interfaces), and no compile step.

**Disadvantages** — errors found in production instead of at build time, no reliable IDE autocomplete or safe refactoring, unclear contracts (you cannot tell from a signature what a function expects), and defensive runtime validation scattered through the code.

**Which is exactly why TypeScript exists**, and that is how I would close: TypeScript adds **static type checking at compile time** while compiling to plain JavaScript, so the types are erased at runtime and the language stays dynamically typed underneath. You get the compile-time safety, the IDE support and the self-documenting signatures without changing the runtime model. For any codebase beyond a small script, that trade is clearly worth making — which is why Angular mandates TypeScript and most serious React projects use it.

@@@ js-18 @@@

**TypeScript is JavaScript with static types**, added at compile time and erased in the output. That framing matters: it is a **superset**, so valid JavaScript is valid TypeScript, and it compiles down to plain JavaScript that runs anywhere.

**The benefits, in order of how much they matter day to day:**

**1. Errors caught at compile time instead of in production.** The headline benefit:

```typescript
function getLength(value: string): number { return value.length; }

getLength(42);        // Compile error, before anything runs
getLength(null);      // Compile error with strictNullChecks
```

In JavaScript those are a silent `undefined` and a runtime `TypeError` discovered by a user.

**2. `strictNullChecks` — eliminating the `undefined is not a function` class of bug.** This is the single most valuable flag:

```typescript
interface User { name: string; address?: Address; }

function city(user: User): string {
  return user.address.city;         // Error: 'address' is possibly 'undefined'
  return user.address?.city ?? '';  // Correct — the compiler forced you to handle it
}
```

The compiler makes you handle the missing case, which is the same benefit as `Optional` in Java, enforced rather than optional.

**3. IDE support that actually works.** Autocomplete, inline documentation, jump-to-definition and — most importantly — **safe refactoring**. Renaming a field in a large JavaScript codebase means a text search and hope; in TypeScript the compiler finds every usage. This is what makes large codebases maintainable.

**4. Self-documenting contracts.** A signature tells you what a function needs and returns, so you do not read the implementation or guess:

```typescript
// You know exactly what this does from the signature alone
function paginate<T>(items: T[], page: number, size: number): Page<T>;
```

**5. Safer refactoring at scale.** Change a shared interface and the compiler lists every place that breaks. Without types, you find out from a bug report.

**6. Better modelling of intent** with interfaces, unions, generics and enums:

```typescript
type OrderStatus = 'PENDING' | 'PAID' | 'SHIPPED' | 'CANCELLED';

function transition(order: Order, to: OrderStatus): Order { }
transition(order, 'DELIVERED');    // Error — not a valid status
```

A discriminated union with `switch` gives **exhaustiveness checking**: add a new status and every `switch` that does not handle it becomes a compile error. That is a genuinely powerful safety property.

**7. Team scalability.** With several developers on one codebase, types are an enforced contract between modules rather than a convention documented in a wiki that drifts.

**8. Gradual adoption.** You can rename a `.js` file to `.ts`, allow `any` initially, and tighten over time. `allowJs` lets the two coexist, so migration does not have to be a big bang.

**9. Modern syntax, compiled down.** You write current JavaScript and target older environments via `tsconfig`.

**The trade-offs I would state**, so it does not sound like advocacy:

- **A compile step and slower builds**, though `esbuild` and `swc` have largely solved the speed problem.
- **A learning curve** — generics, conditional types and mapped types get genuinely complex.
- **Type definitions for third-party libraries** may be missing or wrong, meaning `@types` packages or hand-written declarations.
- **Types are erased at runtime**, which is the most important caveat: they give **no runtime validation**. Data from an API is `any` in reality regardless of how you have typed it, so you still need runtime validation — Zod or io-ts — at the boundaries. Believing types protect you from bad API data is a real and common mistake.
- **`any` defeats the purpose**, and it spreads. A codebase full of `any` has the build cost without the benefit, which is why `noImplicitAny` matters.

**The Java parallel worth drawing:** for a Java developer, TypeScript feels immediately familiar — interfaces, generics, access modifiers, enums, and the same compile-time contract discipline. The main conceptual differences are **structural typing** (compatibility by shape, not by declared name) and that types do not exist at runtime, so there is no reflection over them.

**My position:** for anything beyond a small script I would use TypeScript. Angular mandates it, most serious React projects use it, and the productivity gain from IDE support and safe refactoring outweighs the setup cost well before a codebase gets large.

@@@ js-19 @@@

**Static type checking** means verifying type correctness **before the program runs** — at compile time — rather than discovering type errors during execution.

"Static" means the analysis is done on the source code without executing it. The compiler reads the declarations, follows the flow of values, and reports any operation that is not valid for the types involved.

```typescript
function double(n: number): number { return n * 2; }

double('5');       // Error at compile time: string is not assignable to number
double(5);         // fine
```

Compare the dynamic equivalent, where the error is deferred until the line actually runs — possibly in production, possibly only for one user with unusual data:

```javascript
function double(n) { return n * 2; }
double('5');       // '55'? No — NaN... actually '5' * 2 is 10 via coercion. Silent surprise.
```

**Static versus dynamic checking:**

| | **Static** (compile time) | **Dynamic** (runtime) |
| --- | --- | --- |
| When | **Before running** | While running |
| Found by | The compiler | A user, or a test, or a production error |
| Cost of a mistake | A red squiggle | An incident |
| Languages | Java, C#, **TypeScript**, Go, Rust | **JavaScript**, Python, Ruby |
| Requires | Type annotations or inference | Nothing |

**What TypeScript's checker actually does** — more than matching declared types:

**1. Assignability checking**, using **structural typing**. This differs from Java's nominal typing and is worth knowing:

```typescript
interface Point { x: number; y: number; }
const p: Point = { x: 1, y: 2 };            // fine — the shape matches
const q: Point = { x: 1 };                  // Error: property 'y' is missing
```

TypeScript cares about the **shape**, not the declared name. An object literal matching the shape satisfies the interface without declaring `implements`.

**2. Type inference**, so annotations are often unnecessary:

```typescript
const n = 42;                     // inferred: 42 (a literal type)
let s = 'hello';                  // inferred: string
const nums = [1, 2, 3];           // inferred: number[]
const doubled = nums.map(x => x * 2);   // inferred: number[] — x is known to be number
```

**3. Control-flow narrowing** — the checker follows your guards and narrows the type accordingly:

```typescript
function format(value: string | number): string {
  if (typeof value === 'string') {
    return value.toUpperCase();     // narrowed to string here
  }
  return value.toFixed(2);          // narrowed to number here
}
```

**4. Null safety with `strictNullChecks`:**

```typescript
function greet(name: string | null) {
  return name.toUpperCase();        // Error: 'name' is possibly 'null'
}
```

**5. Exhaustiveness checking** on discriminated unions, which is one of the most valuable properties:

```typescript
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; side: number };

function area(s: Shape): number {
  switch (s.kind) {
    case 'circle': return Math.PI * s.radius ** 2;
    case 'square': return s.side ** 2;
    default:
      const _exhaustive: never = s;    // adding a new shape makes this a compile error
      return _exhaustive;
  }
}
```

**The essential limitation to state, because it is the most misunderstood point:** TypeScript's checking is **entirely compile-time and the types are erased**. There is **no runtime type checking at all**:

```typescript
const user: User = await fetch('/api/user').then(r => r.json());
// The compiler believes this. At runtime the API could return anything —
// wrong shape, nulls, a different schema after a backend change. No error is raised.
```

So static checking protects you from your **own** mistakes, not from bad data crossing a boundary. At boundaries — HTTP responses, form input, `localStorage`, message payloads — you need **runtime validation**, with Zod, io-ts or manual guards:

```typescript
const UserSchema = z.object({ id: z.number(), name: z.string() });
const user = UserSchema.parse(await res.json());   // throws on a mismatch, and infers the type
```

**Related concepts worth naming:** **type inference** (deducing types you did not write), **type guards** and **narrowing** (`typeof`, `instanceof`, `in`, and custom `x is T` predicates), **gradual typing** (`any` opting out, which is how migration works), and **soundness** — TypeScript is deliberately not fully sound, allowing some unsafe patterns for pragmatism, which is why `as` casts and `any` can defeat the checker.

@@@ js-20 @@@

**An interface in TypeScript defines the shape of an object** — the properties it has, their types, and the methods it provides. It is a **compile-time-only construct**: it produces no JavaScript output and has no runtime existence.

```typescript
interface Employee {
  readonly id: number;              // cannot be reassigned after creation
  name: string;
  email: string;
  department?: string;              // optional
  salary: number;
  greet(): string;                  // a method signature
  [key: string]: unknown;           // an index signature, for arbitrary extra keys
}

const emp: Employee = {
  id: 1, name: 'Ana', email: 'ana@example.com', salary: 90000,
  greet() { return `Hi, ${this.name}`; }
};
```

**Structural typing is the key concept**, and it is the main difference from Java. TypeScript checks the **shape**, not the declared name — so an object satisfies an interface simply by having the right members, with no `implements` needed:

```typescript
interface Point { x: number; y: number; }

function draw(p: Point) { }

draw({ x: 1, y: 2 });                        // fine — the shape matches
class Vector { constructor(public x: number, public y: number) {} }
draw(new Vector(1, 2));                      // also fine — Vector never mentions Point
```

This is often called duck typing enforced at compile time, and it makes interfaces far more lightweight than in Java.

**What interfaces can do:**

**Extend other interfaces**, including several at once:

```typescript
interface Person { name: string; }
interface Employee extends Person { employeeId: number; }
interface Manager extends Employee, HasReports { level: number; }
```

**Be implemented by classes**, which is where it looks most like Java:

```typescript
interface Repository<T> {
  findById(id: number): Promise<T | undefined>;
  save(entity: T): Promise<T>;
}

class EmployeeRepository implements Repository<Employee> {
  async findById(id: number) { return this.http.get<Employee>(`/api/employees/${id}`); }
  async save(e: Employee) { return this.http.post<Employee>('/api/employees', e); }
}
```

**Be generic:**

```typescript
interface Page<T> { content: T[]; totalElements: number; number: number; size: number; }
```

**Describe functions:**

```typescript
interface Comparator<T> { (a: T, b: T): number; }
const byName: Comparator<Employee> = (a, b) => a.name.localeCompare(b.name);
```

**Merge declarations** — a genuinely distinctive feature. Two interfaces with the same name combine, which is how you augment types from a third-party library:

```typescript
interface Window { myAppConfig: AppConfig; }     // adds to the built-in Window type
```

**`interface` versus `type`**, which is the near-certain follow-up:

| | `interface` | `type` |
| --- | --- | --- |
| Object shapes | Yes | Yes |
| Extends / intersects | `extends` | `&` intersection |
| **Declaration merging** | **Yes** | No |
| Unions | **No** | **Yes** — `type S = 'a' \| 'b'` |
| Primitives, tuples, mapped types | No | **Yes** |
| Class `implements` | Yes | Yes (if it is an object type) |

The practical convention: **`interface` for object shapes and public APIs** (extendable, mergeable, better error messages), and **`type` for unions, tuples, primitives aliases and anything computed**. They overlap heavily for plain object shapes and either is acceptable there.

```typescript
type OrderStatus = 'PENDING' | 'PAID' | 'SHIPPED';       // only `type` can do this
type Coords = [number, number];                          // tuple
type Partial<T> = { [K in keyof T]?: T[K] };             // mapped type
```

**The critical caveat: interfaces do not exist at runtime.** There is no `instanceof` against an interface, and no reflection:

```typescript
if (obj instanceof Employee) { }        // Error — Employee is a type, not a value
```

To check a shape at runtime you need a **type guard**:

```typescript
function isEmployee(value: unknown): value is Employee {
  return typeof value === 'object' && value !== null
      && 'employeeId' in value && typeof (value as Employee).name === 'string';
}
```

Which is why data crossing a boundary — an HTTP response typed as `Employee` — is not actually validated. Typing a `fetch` result does not check it; that needs runtime validation with Zod or a guard. This is the most important practical thing to understand about TypeScript interfaces, and stating it shows you know where the type system's guarantees end.

@@@ js-21 @@@

Both `any` and `unknown` can hold a value of any type. The difference is what you are allowed to **do** with them, and it is the difference between opting out of type checking and deferring it safely.

**`any` disables type checking entirely.** Any operation is permitted, and the compiler stops helping:

```typescript
let value: any = 'hello';

value.toUpperCase();        // allowed
value.nonExistentMethod();  // allowed — no error, TypeError at runtime
value.foo.bar.baz;          // allowed — no error, TypeError at runtime
const n: number = value;    // allowed — assignable to anything

value = 42;
value.toUpperCase();        // allowed — crashes at runtime
```

**`unknown` is the type-safe counterpart.** You can assign anything *to* it, but you must **narrow it before using it**:

```typescript
let value: unknown = 'hello';

value.toUpperCase();        // Error: 'value' is of type 'unknown'
const n: number = value;    // Error: not assignable to 'number'

// You must prove the type first
if (typeof value === 'string') {
  value.toUpperCase();      // fine — narrowed to string
}
```

**The comparison:**

| | **`any`** | **`unknown`** |
| --- | --- | --- |
| Assign anything **to** it | Yes | Yes |
| Assign it **to** another type | **Yes — unsafe** | **No** (except `any`/`unknown`) |
| Access properties / call methods | **Yes — unchecked** | **No** — must narrow first |
| Arithmetic on it | Yes | No |
| Type safety | **None** — opts out | **Preserved** — defers the check |
| Introduced | Always | TypeScript 3.0 |

**Why `unknown` is the better default** — this is the substance of the answer. `any` is **contagious**: it spreads through your codebase silently, because anything derived from an `any` is also effectively unchecked. A single `any` at an API boundary can disable type safety across a whole feature. `unknown` contains the uncertainty at the boundary and forces you to handle it once, explicitly.

**The canonical use — data from outside the program:**

```typescript
// Bad: the compiler believes whatever you claim, and validates nothing
async function getUserBad(): Promise<User> {
  const data: any = await fetch('/api/user').then(r => r.json());
  return data;                     // could be anything at all
}

// Better: unknown forces validation
async function getUser(): Promise<User> {
  const data: unknown = await fetch('/api/user').then(r => r.json());
  if (!isUser(data)) throw new Error('Invalid user response');
  return data;                     // narrowed — genuinely safe
}

function isUser(value: unknown): value is User {
  return typeof value === 'object' && value !== null
      && typeof (value as User).id === 'number'
      && typeof (value as User).name === 'string';
}
```

**In `catch` blocks**, which is where most developers meet `unknown`. Since TypeScript 4.4 with `useUnknownInCatchVariables`, the caught value is `unknown` rather than `any` — because JavaScript lets you `throw` anything, not only an `Error`:

```typescript
try {
  await save();
} catch (err) {                     // err: unknown
  if (err instanceof HttpError) {
    showError(err.status);
  } else if (err instanceof Error) {
    log(err.message);
  } else {
    log(String(err));               // someone threw a string or a number
  }
}
```

**How to narrow `unknown`:**

```typescript
typeof value === 'string'               // primitives
value instanceof Date                   // classes
Array.isArray(value)                    // arrays
value !== null && 'id' in value         // property presence
isUser(value)                           // a custom type predicate
UserSchema.parse(value)                 // Zod — validates and infers in one step
```

Zod is worth naming, because it is the practical modern answer: it validates at runtime **and** gives you the static type, so you get one source of truth instead of a hand-written guard that can drift from the interface.

**When `any` is still defensible**, so the answer is not dogmatic: migrating a large JavaScript codebase gradually, working around a broken third-party type definition, or genuinely dynamic metaprogramming. But it should be a deliberate, commented decision — and `noImplicitAny` should be on so it never happens by accident.

**A related type worth mentioning: `never`.** It is the empty type — no value has it — and its uses are a function that never returns and **exhaustiveness checking** in a `switch` over a discriminated union, where assigning the remaining value to `never` makes any unhandled case a compile error.

**How I would summarise:** `any` means "stop checking", `unknown` means "check this before you use it". The rule I follow is to reach for `unknown` at every boundary where data enters the program, narrow once with a guard or a schema, and treat every `any` as technical debt.
