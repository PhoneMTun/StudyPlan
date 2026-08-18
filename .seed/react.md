@@@ re-01 @@@

**JSX (JavaScript XML)** is a syntax extension for JavaScript that lets you write markup-like structures inside JavaScript. It is not HTML and it is not part of JavaScript — it is compiled away before the browser sees it.

**What it compiles to** is the key insight:

```jsx
const element = <h1 className="title">Hello, {name}</h1>;
```

```javascript
// What Babel produces (React 17+ automatic runtime)
const element = _jsx("h1", { className: "title", children: ["Hello, ", name] });

// Pre-17 / classic runtime
const element = React.createElement("h1", { className: "title" }, "Hello, ", name);
```

So JSX is **syntactic sugar over function calls that create plain JavaScript objects**. Those objects — React elements — describe what the UI should look like, and React uses them to build the virtual DOM.

**How it differs from HTML:**

| | HTML | JSX |
| --- | --- | --- |
| `class` | `class="btn"` | **`className="btn"`** (`class` is a JS reserved word) |
| `for` on a label | `for="name"` | **`htmlFor="name"`** |
| Attribute naming | `onclick`, lowercase | **`onClick`**, camelCase |
| Inline styles | `style="color: red"` string | **`style={{ color: 'red' }}`** — an object, camelCased |
| Self-closing | `<br>` is valid | **All tags must close**: `<br />` |
| Expressions | Not possible | **`{expression}`** interpolation |
| Comments | `<!-- -->` | `{/* */}` |
| Multiple roots | Allowed | **One root** — or a `<>...</>` fragment |

```jsx
function OrderRow({ order, onSelect }) {
  return (
    <>                                          {/* fragment: no extra DOM node */}
      <tr className={order.urgent ? 'row urgent' : 'row'}
          style={{ backgroundColor: order.paid ? '#efe' : '#fee' }}
          onClick={() => onSelect(order.id)}>
        <td>{order.id}</td>
        <td>{order.total.toFixed(2)}</td>
        {/* Conditional rendering uses ordinary JS expressions */}
        <td>{order.paid ? 'Paid' : <button>Pay now</button>}</td>
      </tr>
      {order.notes && <tr><td colSpan={3}>{order.notes}</td></tr>}
    </>
  );
}
```

**How it differs from plain JavaScript:** it is not valid JavaScript at all — a browser cannot parse it. It requires a build step (Babel, TypeScript with `--jsx`, esbuild, swc) to compile it. That is why every React project has a bundler.

**The rules worth stating, because they are the common mistakes:**

1. **Only expressions in braces, not statements.** `{if (x) ...}` is invalid; use a ternary, `&&`, or compute the value before the `return`.
2. **One root element**, or a fragment.
3. **Components must be capitalised.** `<button>` becomes a DOM element; `<Button>` resolves to your component. Lowercase means React looks for an HTML tag.
4. **`key` on list items**, or React cannot reconcile the list correctly.
5. **JSX auto-escapes interpolated values**, which prevents XSS by default. Injecting raw HTML requires the deliberately ugly `dangerouslySetInnerHTML`.

**A trap worth mentioning**, since it appears in real code:

```jsx
{items.length && <List items={items} />}     // renders "0" when the array is empty!
{items.length > 0 && <List items={items} />} // correct
```

`0` is falsy but is a valid React child, so it renders as the text "0". `false`, `null` and `undefined` render nothing.

**Is JSX required?** No — you can call `createElement` directly. But nobody does, because for anything beyond a trivial tree the nesting becomes unreadable. JSX gives you a declarative, markup-shaped view of the component with the full power of JavaScript for logic, which is exactly the point.

@@@ re-02 @@@

Lifecycle methods belong to **class components**. Modern React uses **function components with hooks**, so the honest answer covers both and explains the mapping.

**Class component lifecycle — three phases:**

```mermaid
flowchart TD
  subgraph mount [Mounting]
    A["constructor()"] --> B["static getDerivedStateFromProps()"]
    B --> C["render()"]
    C --> D["componentDidMount()"]
  end
  subgraph update [Updating]
    E["getDerivedStateFromProps()"] --> F["shouldComponentUpdate()"]
    F --> G["render()"]
    G --> H["getSnapshotBeforeUpdate()"]
    H --> I["componentDidUpdate()"]
  end
  subgraph unmount [Unmounting]
    J["componentWillUnmount()"]
  end
  D --> update
  I --> update
  update --> unmount
```

**Mounting**
- **`constructor(props)`** — initialise state and bind methods. Do not cause side effects here.
- **`static getDerivedStateFromProps(props, state)`** — rarely needed; derive state from props.
- **`render()`** — must be **pure**: no side effects, no `setState`.
- **`componentDidMount()`** — runs after the first render, with the DOM available. **This is where you fetch data**, set up subscriptions, and start timers.

**Updating**
- **`shouldComponentUpdate(nextProps, nextState)`** — return `false` to skip re-rendering. A performance escape hatch; `React.PureComponent` does a shallow comparison automatically.
- **`render()`**
- **`getSnapshotBeforeUpdate()`** — capture DOM information (like scroll position) before it changes.
- **`componentDidUpdate(prevProps, prevState)`** — react to a change. **Must be guarded**, or you cause an infinite loop:

```javascript
componentDidUpdate(prevProps) {
  if (prevProps.userId !== this.props.userId) {   // the guard is essential
    this.fetchUser(this.props.userId);
  }
}
```

**Unmounting**
- **`componentWillUnmount()`** — **cleanup**: remove listeners, clear timers, cancel requests, close sockets. Skipping this is the classic React memory leak.

**Error handling**
- **`componentDidCatch(error, info)`** and **`static getDerivedStateFromError(error)`** — these are how you build an **error boundary**, and it is the one thing that still requires a class component. There is no hook equivalent.

**The deprecated ones**, worth naming so you recognise them in old code: `componentWillMount`, `componentWillReceiveProps` and `componentWillUpdate` are legacy (prefixed `UNSAFE_`) because they misbehave with concurrent rendering.

**The hook equivalents**, which is the more useful half of the answer:

| Class lifecycle | Hook equivalent |
| --- | --- |
| `constructor` — state init | `useState(initial)` |
| `componentDidMount` | `useEffect(() => { ... }, [])` — **empty dependency array** |
| `componentDidUpdate` | `useEffect(() => { ... }, [dep])` — runs when `dep` changes |
| Both mount and update | `useEffect(() => { ... })` — no dependency array |
| `componentWillUnmount` | The **returned cleanup function** from `useEffect` |
| `shouldComponentUpdate` | `React.memo`, plus `useMemo` / `useCallback` |
| `getSnapshotBeforeUpdate` | `useLayoutEffect` |
| `componentDidCatch` | **No hook** — still needs a class error boundary |

```jsx
function UserProfile({ userId }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/users/${userId}`, { signal: controller.signal })
      .then(r => r.json())
      .then(setUser)
      .catch(err => { if (err.name !== 'AbortError') console.error(err); });

    return () => controller.abort();     // componentWillUnmount + cleanup on userId change
  }, [userId]);                          // re-runs when userId changes = componentDidUpdate

  return user ? <div>{user.name}</div> : <Spinner />;
}
```

**The conceptual difference worth stating**, because it is what a senior interviewer listens for: `useEffect` is not simply a merged lifecycle method. Lifecycle methods think in terms of *moments in time* ("after mounting"), whereas `useEffect` thinks in terms of **synchronisation** — "keep this side effect in sync with these values". That reframing is why one effect handles mount, update and cleanup together, and why the dependency array is the important part rather than an implementation detail.

@@@ re-03 @@@

Both are memoisation hooks that cache something between renders. The difference is **what** they cache.

- **`useMemo`** caches a **computed value** — the *result* of calling a function.
- **`useCallback`** caches a **function reference** — the function itself.

```jsx
const value = useMemo(() => computeExpensive(a, b), [a, b]);   // returns the RESULT
const fn    = useCallback(() => doSomething(a, b), [a, b]);    // returns the FUNCTION
```

In fact `useCallback(fn, deps)` is equivalent to `useMemo(() => fn, deps)` — it exists purely as a more readable form of that specific case.

**Why either is needed.** On every render, a function component re-executes its whole body, so every object, array and function literal inside it is **recreated with a new identity**. Since React compares props by reference (`Object.is`), a new function or object breaks memoisation in child components.

**`useMemo` — for expensive computation, and for referential stability of objects:**

```jsx
function OrderList({ orders, filter }) {
  // Without useMemo, this sort runs on EVERY render, even a render caused by
  // something unrelated like a hover state change.
  const visible = useMemo(
    () => orders.filter(o => o.status === filter).sort((a, b) => b.total - a.total),
    [orders, filter]
  );

  // Also useMemo: keeping an object reference stable so a memoised child does not re-render
  const config = useMemo(() => ({ currency: 'USD', locale: 'en-US' }), []);

  return <Table rows={visible} config={config} />;
}
```

**`useCallback` — for functions passed to memoised children or used as effect dependencies:**

```jsx
const Row = React.memo(function Row({ order, onSelect }) {
  return <tr onClick={() => onSelect(order.id)}>{order.id}</tr>;
});

function OrderList({ orders }) {
  const [selected, setSelected] = useState(null);

  // WITHOUT useCallback: a new function identity every render, so every memoised
  // Row re-renders even though nothing about it changed. React.memo is defeated.
  const handleSelect = useCallback(id => setSelected(id), []);

  return orders.map(o => <Row key={o.id} order={o} onSelect={handleSelect} />);
}
```

Note `setSelected` is stable — React guarantees state setters do not change identity — so the dependency array can be empty.

**The other important use of `useCallback`: as an effect dependency.**

```jsx
function Search({ term }) {
  // Without useCallback, `search` is a new function each render, so the effect
  // below re-runs every render — an infinite fetch loop.
  const search = useCallback(() => api.search(term), [term]);

  useEffect(() => { search(); }, [search]);
}
```

**The comparison:**

| | **`useMemo`** | **`useCallback`** |
| --- | --- | --- |
| Caches | A **value** | A **function reference** |
| Returns | The result of the factory | The function itself |
| Use for | Expensive calculations; stable object/array props | Functions passed to `React.memo` children; effect dependencies; custom hook return values |
| Called during render | **Yes** — the factory runs | **No** — the function is only stored |

**When NOT to use them — which is the more valuable half of the answer:**

Both have a **cost**: they store the value and the dependency array, and compare dependencies on every render. For a cheap computation, memoising is slower than recomputing.

```jsx
const doubled = useMemo(() => count * 2, [count]);   // pointless — the comparison costs more
const doubled = count * 2;                           // just do this
```

The rules I follow:

1. **Do not memoise by default.** Write the simple version first.
2. **`useMemo` when the computation is genuinely expensive** — sorting or filtering thousands of items, a heavy derivation — or when you need **referential stability** for an object or array prop.
3. **`useCallback` only when it has a consumer that cares** — a `React.memo` child, a `useEffect` dependency, or a custom hook's returned function. A `useCallback` passed to a plain DOM `onClick` achieves nothing.
4. **`useCallback` is pointless without `React.memo` on the child.** This is the most common mistake: a stable function passed to a non-memoised child does not prevent anything, because the child re-renders with its parent anyway. They work as a pair.
5. **Profile before optimising.** Use the React DevTools Profiler to find what actually re-renders too often.

**Worth mentioning as forward-looking:** the **React Compiler** (formerly React Forget) automatically inserts this memoisation, which will make most manual `useMemo` and `useCallback` unnecessary. Knowing that is a sign of keeping current — but understanding *why* they exist still matters, because the underlying referential-identity problem is what all of it is about.

@@@ re-04 @@@

The answer depends on whether you mean a class component's `render()` method or a function component — and covering both is the complete answer.

**In a class component, `render()` is a required method** that describes what the UI should look like:

```jsx
class OrderRow extends React.Component {
  render() {
    return (
      <tr onClick={this.handleClick}>
        <td>{this.props.order.id}</td>
        <td>{this.props.order.total}</td>
      </tr>
    );
  }
}
```

**In a function component, the component function *is* the render function** — it is called on every render, and what it returns is the output:

```jsx
function OrderRow({ order, onSelect }) {
  return <tr onClick={() => onSelect(order.id)}><td>{order.id}</td></tr>;
}
```

**What it returns.** Not HTML, and not DOM nodes — it returns **React elements**, which are plain JavaScript objects describing the intended UI:

```jsx
const el = <h1 className="x">Hi</h1>;
// compiles to createElement('h1', { className: 'x' }, 'Hi'), which evaluates to roughly:
// { type: 'h1', props: { className: 'x', children: 'Hi' }, key: null, ref: null, ... }
```

React takes that object tree — the **virtual DOM** — diffs it against the previous tree, and applies the minimal set of real DOM mutations. So `render` **describes** the UI; it does not touch the DOM itself.

**All the valid return values:**

| Return | Renders |
| --- | --- |
| JSX element | That element |
| **Array** of elements | All of them (each needs a `key`) |
| **Fragment** `<>...</>` | Children with no wrapper DOM node |
| **String** or **number** | A text node |
| **`null`** or **`false`** | **Nothing** — the standard way to render conditionally |
| `undefined` | **Error** in class components; allowed in function components |
| Portal | Children rendered into a different DOM subtree |

```jsx
function Alert({ message }) {
  if (!message) return null;                  // renders nothing — perfectly valid
  return <div className="alert">{message}</div>;
}
```

**The most important property: `render` must be pure.** Given the same props and state it must produce the same output, and it must have **no side effects**:

```jsx
function Bad({ userId }) {
  fetch(`/api/users/${userId}`);          // WRONG — a side effect during render
  document.title = 'Orders';              // WRONG — mutating outside React
  setCount(count + 1);                    // WRONG — infinite render loop
  return <div />;
}

function Good({ userId }) {
  useEffect(() => {
    fetch(`/api/users/${userId}`);        // side effects belong in an effect
    document.title = 'Orders';
  }, [userId]);
  return <div />;
}
```

Purity matters more than it used to, because **React 18's concurrent rendering may call your component function more than once**, pause it, or discard the result. An impure render produces bugs that are hard to reproduce. Strict Mode in development deliberately double-invokes components to surface exactly these problems — which is why people see effects running twice in development and think something is broken.

**When does render run?** On the initial mount, and then whenever state changes, props change, the parent re-renders, or a consumed context value changes. Note that **a parent re-rendering re-renders its children by default**, whether or not their props changed — which is what `React.memo` exists to prevent.

**The distinction I would state to close:** `render` is a **description**, not a DOM operation. That is the core of React's model — you declare what the UI should be for the current state, and React works out the minimal DOM changes to get there. It is the difference between declarative and imperative UI, and it is why you never call `document.getElementById` in normal React code.

@@@ re-05 @@@

A **Single Page Application** is a web application that loads a single HTML document once and then updates the content **dynamically in the browser** as the user navigates, rather than requesting a new page from the server for each view.

**The contrast with a traditional multi-page application:**

```mermaid
flowchart LR
  subgraph mpa [Traditional MPA]
    B1["Browser"] -->|"GET /orders"| S1["Server renders full HTML"]
    S1 -->|"full page + assets"| B1
    B1 -->|"GET /orders/42 — full reload"| S1
  end
  subgraph spa [SPA]
    B2["Browser"] -->|"GET / — once"| S2["Server sends index.html + JS bundle"]
    S2 --> B2
    B2 -->|"navigate: client-side router swaps components"| B2
    B2 -->|"GET /api/orders — JSON only"| API["REST API"]
  end
```

In an SPA, the initial request returns a nearly empty HTML shell plus a JavaScript bundle. From then on, navigation is handled **client-side** by a router that swaps components, and data comes from the API as **JSON** rather than as rendered HTML.

```jsx
// The router intercepts navigation — no server round trip, no page reload
<BrowserRouter>
  <nav><Link to="/orders">Orders</Link><Link to="/profile">Profile</Link></nav>
  <Routes>
    <Route path="/orders" element={<OrderList />} />
    <Route path="/orders/:id" element={<OrderDetail />} />
    <Route path="/profile" element={<Profile />} />
    <Route path="*" element={<NotFound />} />
  </Routes>
</BrowserRouter>
```

The mechanism is the **History API** — `pushState` changes the URL without a request, so the address bar and the back button still work while the page never reloads.

**Advantages:**

1. **Fast navigation after the initial load** — swapping components is near-instant, with no white flash and no re-downloading of the shell, CSS or scripts.
2. **A more application-like experience** — state is preserved across views, so a form's contents or a scroll position survives navigation.
3. **Less server load and less bandwidth** — the server sends JSON rather than rendering HTML, and the payload per navigation is much smaller.
4. **Clean separation of concerns** — the back end is a REST API consumed by web, mobile and third parties alike, which is exactly what a microservices architecture wants.
5. **Rich interactivity** — real-time updates, optimistic UI, drag and drop.
6. **Straightforward hosting** — static files on S3 behind CloudFront, which is cheap and scales trivially.

**Disadvantages, honestly stated:**

1. **Slower initial load.** The user waits for the JavaScript bundle before seeing anything meaningful. Mitigated with code splitting, lazy routes and tree shaking.
2. **SEO is harder.** Crawlers historically saw an empty shell. Google executes JavaScript now, but not all crawlers do, and it is less reliable. The fixes are **server-side rendering** (Next.js, Angular Universal) or static generation.
3. **Client-side routing needs server configuration.** A direct request to `/orders/42` must return `index.html`, not a 404 — the classic SPA deployment gotcha, solved with a rewrite rule on S3/CloudFront or nginx.
4. **JavaScript is required.** No JS, no application.
5. **Browser memory and leaks.** A long-lived page accumulates state, and uncleaned listeners or timers leak — which is why `useEffect` cleanup matters.
6. **Security surface.** Tokens live in the browser, so XSS is a more serious concern. This is why an access token in memory with a refresh token in an HttpOnly cookie is preferable to `localStorage`.
7. **Manual handling of things the browser used to do** — loading indicators, error states, scroll restoration, focus management for accessibility.

**Where I would say the answer sits today:** the framing has shifted from "SPA versus MPA" to a spectrum. **Next.js and Remix** combine server-side rendering for the first paint with client-side navigation afterwards, which gets the SEO and initial-load benefits of an MPA and the fast navigation of an SPA. If I were starting a new public-facing application, I would reach for that rather than a pure client-rendered SPA. A pure SPA remains the right choice for an internal or authenticated application where SEO is irrelevant — which is what ours was.

@@@ re-06 @@@

React has no built-in concept called a "route guard" — that is Angular terminology (`CanActivate`). In React the equivalent is a **wrapper component** that checks a condition and either renders the route's children or redirects.

**The standard pattern — a protected route component:**

```jsx
import { Navigate, useLocation, Outlet } from 'react-router-dom';

function ProtectedRoute({ children, requiredRole }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  // Important: wait for the auth check before deciding, or you redirect
  // an authenticated user to login on every refresh.
  if (isLoading) return <Spinner />;

  if (!user) {
    // Remember where they were going, so login can send them back
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && !user.roles.includes(requiredRole)) {
    return <Navigate to="/forbidden" replace />;
  }

  return children ?? <Outlet />;
}
```

```jsx
<Routes>
  <Route path="/login" element={<Login />} />

  {/* Guarding a single route */}
  <Route path="/orders" element={
    <ProtectedRoute><OrderList /></ProtectedRoute>
  } />

  {/* Guarding a whole subtree with a layout route — the cleaner approach */}
  <Route element={<ProtectedRoute requiredRole="ADMIN" />}>
    <Route path="/admin" element={<AdminDashboard />} />
    <Route path="/admin/users" element={<UserAdmin />} />
  </Route>
</Routes>
```

The `<Outlet />` version is worth showing, because guarding a whole nested subtree with one wrapper is much better than repeating the guard on every route.

**Redirecting back after login** — the other half of the pattern:

```jsx
function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const from = location.state?.from?.pathname ?? '/';

  const handleSubmit = async credentials => {
    await login(credentials);
    navigate(from, { replace: true });     // back to where they were headed
  };
}
```

Note `replace: true` in both places: it replaces the history entry rather than pushing, so the back button does not bounce the user between login and the protected page.

**Two other guard flavours worth knowing:**

**A "can leave" guard** — blocking navigation away from a dirty form. React Router v6.4+ provides `useBlocker`; the simpler cross-browser fallback for closing the tab is `beforeunload`:

```jsx
useEffect(() => {
  const warn = e => { if (isDirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', warn);
  return () => window.removeEventListener('beforeunload', warn);
}, [isDirty]);
```

**Data loading guards** — React Router 6.4+ `loader` functions run before the route renders and can redirect, which moves the check out of the component entirely:

```jsx
{
  path: '/orders',
  loader: async () => {
    if (!getToken()) throw redirect('/login');
    return fetchOrders();
  },
  element: <OrderList />
}
```

**The security point I would make emphatically**, because it is what a senior interviewer is checking: **route guards are UX, not security.** They control what the user *sees*, not what the user can *do*. Anyone can open DevTools, modify the client bundle, or call the API directly with curl. So:

- **Every endpoint must enforce authorisation server-side** — in our case a JWT validated at the gateway and again in each service, with `@PreAuthorize` for fine-grained rules.
- The client-side guard exists to avoid showing a broken page and to redirect helpfully, nothing more.
- The same applies to conditionally hiding a "Delete" button: hiding the button is not access control.

**The comparison to Angular**, since the question uses Angular's vocabulary: Angular's `CanActivate`, `CanActivateChild` and `CanDeactivate` are framework features with dependency injection and a declarative `canActivate: [authGuard]` on the route. React has no equivalent primitive — you compose it from ordinary components, which is characteristic of React's philosophy of providing primitives rather than framework features.

@@@ re-07 @@@

**Props** are data passed **into** a component from its parent. They are **read-only** — a component must never modify its own props. **State** is data **owned and managed by** the component, and changing it triggers a re-render.

| | **Props** | **State** |
| --- | --- | --- |
| Owner | The **parent** | The **component itself** |
| Mutability | **Immutable** — read-only inside the component | Mutable, via the setter |
| Purpose | Configure and pass data down | Track data that changes over time |
| Triggers re-render | When the parent passes new values | When the setter is called |
| Analogy | Function parameters | A local variable that persists across calls |

```jsx
function OrderList({ orders, onSelect }) {        // props: destructured
  const [filter, setFilter] = useState('ALL');    // state: owned here

  const visible = orders.filter(o => filter === 'ALL' || o.status === filter);

  return (
    <>
      <select value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="ALL">All</option>
        <option value="PENDING">Pending</option>
      </select>
      {visible.map(o => <OrderRow key={o.id} order={o} onSelect={onSelect} />)}
    </>
  );
}
```

**Passing data parent → child: props.** Straightforward — pass values as attributes:

```jsx
function Parent() {
  const [order, setOrder] = useState(initialOrder);
  return <OrderDetail order={order} currency="USD" editable />;
}
```

**Passing data child → parent: a callback prop.** This is the important direction and the one interviewers probe, because React data flow is **one-way (top-down)**. A child cannot push data upward directly; instead the parent passes down a **function**, and the child calls it:

```jsx
function Parent() {
  const [selectedId, setSelectedId] = useState(null);

  // The parent owns the state and passes down a way to change it
  return (
    <>
      <OrderRow order={order} onSelect={setSelectedId} />
      <p>Selected: {selectedId}</p>
    </>
  );
}

function OrderRow({ order, onSelect }) {
  // The child does not own selectedId — it just reports the event upward
  return <tr onClick={() => onSelect(order.id)}>{order.id}</tr>;
}
```

This is often called **"inverse data flow"** or lifting the handler down. The pattern that goes with it is **"lifting state up"**: when two sibling components need the same data, you move the state to their nearest common parent and pass it down to both, with callbacks for updates.

```jsx
function Page() {
  const [query, setQuery] = useState('');        // lifted so both children can use it
  return (
    <>
      <SearchBox value={query} onChange={setQuery} />
      <Results query={query} />
    </>
  );
}
```

**Sibling → sibling** therefore goes **up to the parent and back down**. There is no direct sibling communication, and for deeper trees the options are Context or a state library.

**The rules that matter:**

**1. Never mutate props.** They belong to the parent:

```jsx
function Bad({ order }) { order.status = 'PAID'; }          // never do this
function Good({ order, onChange }) {
  onChange({ ...order, status: 'PAID' });                    // report upward immutably
}
```

**2. Never mutate state either — replace it.** React compares by reference, so mutating an object or array does not trigger a re-render:

```jsx
items.push(newItem); setItems(items);          // BROKEN — same reference, no re-render
setItems([...items, newItem]);                 // correct
setUser({ ...user, name: 'Bo' });              // correct
setItems(items.map(i => i.id === id ? { ...i, done: true } : i));   // correct
```

**3. State updates are asynchronous and batched.** Use the functional form when the new value depends on the old one:

```jsx
setCount(count + 1); setCount(count + 1);      // increments by 1 — both read the same value
setCount(c => c + 1); setCount(c => c + 1);    // increments by 2
```

**4. `children` is a prop**, which is what enables composition:

```jsx
function Card({ title, children }) {
  return <div className="card"><h3>{title}</h3>{children}</div>;
}
<Card title="Order"><OrderDetail order={order} /></Card>
```

**Controlled versus uncontrolled** is the concept that ties this together, and it is worth naming: a **controlled** component receives its value as a prop and reports changes via a callback, so the parent owns the state; an **uncontrolled** one manages its own internal state. Controlled is the default choice in React because it makes the data flow explicit and the state single-sourced.

**When props stop being enough:** passing data through many intermediate layers is **prop drilling**, and the answers are Context, composition, or a state manager — which is the natural next question.

@@@ re-08 @@@

**Prop drilling** is passing props through multiple intermediate components that do not use them, purely to reach a deeply nested component that does.

```jsx
// The user is needed only by Avatar, but three components must forward it
function App() {
  const [user, setUser] = useState(null);
  return <Layout user={user} setUser={setUser} />;
}
function Layout({ user, setUser })  { return <Header user={user} setUser={setUser} />; }
function Header({ user, setUser })  { return <Nav user={user} setUser={setUser} />; }
function Nav({ user, setUser })     { return <Avatar user={user} onLogout={setUser} />; }
function Avatar({ user })           { return <img src={user.avatarUrl} />; }   // finally used
```

**Why it is a problem:**

1. **Noisy intermediate components** whose signatures advertise props they do not care about.
2. **Refactoring friction** — adding one field to `Avatar` means editing four files.
3. **Tight coupling** — `Layout` cannot be reused without supplying a `user` it never touches.
4. **Unnecessary re-renders** — every component in the chain re-renders when `user` changes, even though only `Avatar` uses it.
5. **Harder to read** — you cannot tell from `Header` what the prop is for.

**Solution 1 — Component composition, which is underrated and should be tried first.** Instead of passing data down, pass the *rendered element* down:

```jsx
function App() {
  const [user, setUser] = useState(null);
  return (
    <Layout header={<Header avatar={<Avatar user={user} />} />} />
  );
}
function Layout({ header }) { return <div>{header}<main>…</main></div>; }
function Header({ avatar })  { return <nav>{avatar}</nav>; }
```

Now `Layout` and `Header` know nothing about `user` at all. This is often the cleanest fix and needs no extra machinery — React's `children` prop is the general form of it.

**Solution 2 — Context API**, for genuinely global or wide-scoped data:

```jsx
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const value = useMemo(() => ({ user, login, logout }), [user]);   // memoise!
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
```

```jsx
function Avatar() {
  const { user } = useAuth();          // reads directly, no drilling
  return <img src={user.avatarUrl} />;
}
```

The intermediate components are now completely unaware of `user`. Note the custom hook wrapper — it hides the context object, gives a clear error if the provider is missing, and means consumers import one function.

**Solution 3 — A state management library** for complex, frequently changing global state:

- **Redux Toolkit** — a predictable single store with devtools and time-travel debugging; the right choice for large applications with complex state interactions.
- **Zustand** — much lighter, hook-based, no provider needed. What I would reach for in most new projects.
- **Jotai / Recoil** — atomic state.
- **TanStack Query** — for **server** state specifically, which is a point worth making: a great deal of "global state" is actually cached server data, and a data-fetching library handles caching, invalidation and loading states far better than Redux does.

**Solution 4 — Custom hooks** to encapsulate the logic, so components share behaviour rather than threading props.

**How I would choose:**

| Situation | Solution |
| --- | --- |
| Two or three levels, one or two props | **Just drill it** — it is fine, and simpler than the alternatives |
| The intermediate component only needs to *place* the child | **Composition** |
| Genuinely app-wide, rarely changing — theme, auth, locale | **Context** |
| Complex, frequently changing global state with many interactions | **Redux Toolkit / Zustand** |
| Cached data from an API | **TanStack Query / RTK Query** |

**The caution about Context**, which is the mature part of this answer: Context is not a performance optimisation. **Every consumer re-renders whenever the context value changes**, and there is no selector to subscribe to part of it. So putting fast-changing state in one large context makes performance *worse* than drilling. The mitigations are splitting into several focused contexts (a stable `AuthContext` separate from a volatile `UIContext`), memoising the provider value with `useMemo` — otherwise a new object every render re-renders every consumer — and reaching for a store with selectors when the state changes often.

And the honest framing: **prop drilling two levels deep is not a problem worth solving.** Reaching for Redux to avoid passing one prop through one component adds far more complexity than it removes.

@@@ re-09 @@@

**The Context API** lets you share a value across a component tree without passing it through props at every level. It is React's built-in answer to prop drilling.

**Three parts:**

```jsx
// 1. Create the context
const ThemeContext = createContext('light');       // the argument is the default value

// 2. Provide a value to a subtree
function App() {
  const [theme, setTheme] = useState('light');
  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      <Layout />
    </ThemeContext.Provider>
  );
}

// 3. Consume it at any depth
function ThemeToggle() {
  const { theme, setTheme } = useContext(ThemeContext);
  return <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme}</button>;
}
```

Any component inside the provider reads the value with `useContext`, no matter how deeply nested, and the components in between know nothing about it.

**The pattern I would actually write** — a provider plus a custom hook, which is the idiomatic form:

```jsx
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    restoreSession().then(setUser).finally(() => setLoading(false));
  }, []);

  const login  = useCallback(async creds => setUser(await api.login(creds)), []);
  const logout = useCallback(async () => { await api.logout(); setUser(null); }, []);

  // Memoise, or every render creates a new object and re-renders EVERY consumer
  const value = useMemo(() => ({ user, isLoading, login, logout }),
                        [user, isLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside an AuthProvider');
  return ctx;
}
```

The custom hook is worth doing every time: it hides the context object, throws a clear error if the provider is missing rather than silently giving `null`, and gives consumers one clean import.

**What Context is good for** — values that are genuinely wide-scoped and change infrequently:

- **Authentication** — the current user, login and logout.
- **Theme** — light/dark, design tokens.
- **Localisation** — locale and translation function.
- **Feature flags** and configuration.
- **A router or form context**, which is how React Router and React Hook Form work internally.

**The limitation that matters most, and the reason Context is not a Redux replacement:** **every consumer re-renders whenever the context value changes**, and there is no way to subscribe to only part of it. There are no selectors.

```jsx
// An anti-pattern: one giant context with fast-changing state
<AppContext.Provider value={{ user, theme, cart, notifications, mousePosition }}>
```

A change to `mousePosition` re-renders every component consuming this context, including ones that only read `theme`. That can be **worse** than prop drilling.

**The mitigations:**

1. **Split into focused contexts.** A stable `AuthContext` separate from a volatile `CartContext`, so consumers only subscribe to what changes for reasons relevant to them.
2. **Split state from dispatch.** Actions are stable; state is not. Two contexts means components that only dispatch never re-render on state changes:

```jsx
<StateContext.Provider value={state}>
  <DispatchContext.Provider value={dispatch}>   {/* dispatch is stable */}
    {children}
  </DispatchContext.Provider>
</StateContext.Provider>
```

3. **Always `useMemo` the provider value.** Without it, a new object identity on every render defeats everything.
4. **`React.memo` on expensive consumers.**

**Context versus Redux**, which is the standard follow-up:

| | **Context** | **Redux Toolkit** |
| --- | --- | --- |
| Built in | **Yes** | External dependency |
| Purpose | **Dependency injection** — passing values down | **State management** — predictable updates |
| Selective subscription | **No** — all consumers re-render | **Yes** — selectors |
| Devtools / time travel | No | **Yes** |
| Middleware, async logic | No | **Yes** |
| Best for | Low-frequency global values | Complex, frequently updated state with many interactions |

The precise framing worth stating: **Context is a transport mechanism, not a state manager.** It solves "how does this value reach that component", not "how should this state be structured and updated". `useState` or `useReducer` provide the state; Context distributes it.

**And what I would actually reach for today:** Context for auth, theme and config; **TanStack Query** for server data (which is most of what people wrongly put in global state); and **Zustand** or Redux Toolkit only when there is genuinely complex client state with high update frequency.

@@@ re-10 @@@

**Redux** is a predictable state container: application state lives in a **single immutable store**, and the only way to change it is to **dispatch an action** describing what happened, which a **reducer** turns into a new state. **React Redux** is the binding library that connects that store to React components.

**The three principles:**

1. **Single source of truth** — one store for the whole application.
2. **State is read-only** — you never mutate it; you dispatch an action.
3. **Changes are made by pure functions** — reducers take `(state, action)` and return new state.

```mermaid
flowchart LR
  UI["Component"] -->|"dispatch(action)"| Store["Store"]
  Store -->|"(state, action)"| Reducer["Reducer — pure function"]
  Reducer -->|"new state"| Store
  Store -->|"useSelector"| UI
  Middleware["Middleware: thunks, logging"] -.- Store
```

**Redux Toolkit (RTK) is the modern way to write it**, and this is important to say — classic Redux with hand-written action types, action creators and switch-statement reducers was famously verbose, and RTK is now the officially recommended approach:

```javascript
// A slice: actions + reducer together, with Immer so you can "mutate" safely
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

export const fetchOrders = createAsyncThunk('orders/fetch', async (userId) => {
  const res = await fetch(`/api/orders?userId=${userId}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
});

const ordersSlice = createSlice({
  name: 'orders',
  initialState: { items: [], status: 'idle', error: null },
  reducers: {
    orderSelected(state, action) {
      state.selectedId = action.payload;      // looks like mutation; Immer makes it immutable
    }
  },
  extraReducers: builder => builder
    .addCase(fetchOrders.pending,   s => { s.status = 'loading'; })
    .addCase(fetchOrders.fulfilled, (s, a) => { s.status = 'succeeded'; s.items = a.payload; })
    .addCase(fetchOrders.rejected,  (s, a) => { s.status = 'failed'; s.error = a.error.message; })
});

export const { orderSelected } = ordersSlice.actions;
export default ordersSlice.reducer;
```

```javascript
// The store
import { configureStore } from '@reduxjs/toolkit';
export const store = configureStore({ reducer: { orders: ordersReducer, auth: authReducer } });
```

```jsx
// Wiring React
<Provider store={store}><App /></Provider>
```

```jsx
// Using it in a component — the two hooks that matter
function OrderList({ userId }) {
  const dispatch = useDispatch();
  const orders = useSelector(state => state.orders.items);      // subscribes to this slice only
  const status = useSelector(state => state.orders.status);

  useEffect(() => { dispatch(fetchOrders(userId)); }, [dispatch, userId]);

  if (status === 'loading') return <Spinner />;
  return orders.map(o => (
    <div key={o.id} onClick={() => dispatch(orderSelected(o.id))}>{o.id}</div>
  ));
}
```

`useSelector` is the important part: it **subscribes to a slice of state**, so a component only re-renders when the value it selected actually changes. That selective subscription is the main thing Context cannot do.

**What Redux gives you:**

1. **Predictability.** Every state change is an explicit, logged action produced by a pure function.
2. **Redux DevTools** — inspect every action, see state diffs, and **time-travel debug** by stepping backwards. This is genuinely valuable on a complex application and has no equivalent in Context.
3. **Selective subscription** via selectors, so re-renders are targeted.
4. **Middleware** for async logic, logging, analytics and persistence.
5. **Testability** — reducers are pure functions, so testing state transitions needs no React at all.
6. **Shared state across distant components** without drilling.

**When Redux is worth it, and when it is not** — this is the part that matters, and where an inexperienced answer overreaches:

**Use it when** state is genuinely complex with many interdependent pieces, many distant components read and write the same state, you need the debugging story, or the team benefits from an enforced, uniform pattern.

**Do not use it when** the state is local to a component (`useState`), when it is low-frequency global config (Context is enough), or — most importantly — when **the "state" is actually cached server data**. That last point is the modern insight: most of what people historically put in Redux was API responses, and a data-fetching library handles that far better:

| State kind | Best tool |
| --- | --- |
| Local UI state | `useState` / `useReducer` |
| Low-frequency global (auth, theme) | **Context** |
| **Server data / cache** | **TanStack Query** or **RTK Query** |
| Complex, high-frequency client state | **Redux Toolkit** or **Zustand** |

**RTK Query** is worth naming specifically, because it is Redux's own answer to this — it handles caching, invalidation, loading and error states declaratively, eliminating most hand-written thunks and reducers.

**How I would close honestly:** Redux Toolkit is a good choice for a large application with genuinely complex client state, and the DevTools alone can justify it. But Redux was over-applied for years, and I would not add it to a new project by default. I would start with `useState` and Context, use TanStack Query for server data, and introduce Redux Toolkit or Zustand only when the client state's complexity actually demands it.

@@@ re-11 @@@

**A React component is a reusable, self-contained piece of UI** — a function (or class) that takes inputs called props and returns a description of what should appear on screen. Components are the fundamental building block: a React application is a tree of them.

**Function components** are the modern standard:

```jsx
function OrderRow({ order, onSelect }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <tr onClick={() => onSelect(order.id)}>
      <td>{order.id}</td>
      <td>{order.total.toFixed(2)}</td>
    </tr>
  );
}
```

**Class components** are the legacy form. Still supported, still present in older codebases, and required for one thing only — error boundaries:

```jsx
class OrderRow extends React.Component {
  state = { expanded: false };
  render() { return <tr>{this.props.order.id}</tr>; }
}
```

| | **Function component** | **Class component** |
| --- | --- | --- |
| Syntax | A function returning JSX | A class with a `render()` method |
| State | `useState`, `useReducer` | `this.state`, `setState` |
| Side effects | `useEffect` | Lifecycle methods |
| `this` | **None** — no binding problems | Requires binding or class properties |
| Code volume | Less | More boilerplate |
| Logic reuse | **Custom hooks** | HOCs, render props — clumsier |
| Status | **The standard** | Legacy; only needed for error boundaries |

**The rules every component must follow:**

**1. Capitalised names.** `<button>` is a DOM element; `<Button>` resolves to your component. Lowercase means React looks for an HTML tag.

**2. Return a single root**, or a fragment `<>...</>`.

**3. Render must be pure.** Same props and state must give the same output, with no side effects during render. This matters more with React 18 concurrent rendering, where a component may be invoked more than once or its result discarded.

**4. Props are read-only.** A component never modifies its own props.

**5. Hooks only at the top level**, never inside conditions or loops.

**Composition is how components are combined**, and React strongly prefers it over inheritance:

```jsx
// `children` makes a component a container
function Card({ title, children, footer }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="body">{children}</div>
      {footer && <div className="footer">{footer}</div>}
    </div>
  );
}

<Card title="Order #42" footer={<Button>Pay</Button>}>
  <OrderDetail order={order} />
</Card>
```

Passing elements as props — `children`, or named slots like `footer` — is how you build flexible components without inheritance. React's documentation is explicit that composition should be used instead of extending components.

**The categorisation worth knowing**, since interviewers sometimes ask about component types:

- **Presentational (dumb)** — receives props, renders UI, holds no business logic. Easy to test and reuse.
- **Container (smart)** — fetches data, holds state, and renders presentational components. This split is less rigid now that hooks let any component own logic, but the principle of separating data concerns from rendering still holds.
- **Higher-Order Component (HOC)** — a function taking a component and returning an enhanced one (`withAuth(Component)`). Largely superseded by custom hooks.
- **Render props** — a component taking a function as a prop to decide what to render. Also largely superseded by hooks.
- **Pure component** — `React.memo` for functions, `React.PureComponent` for classes: skips re-rendering when props are shallowly equal.

**The design principles I would state:**

- **Single responsibility.** A component that fetches, filters, sorts and renders is doing too much. Split it.
- **Extract logic into custom hooks** rather than duplicating it. `useOrders()`, `useDebounce()`, `useLocalStorage()` — this is hooks' biggest practical advantage over classes.
- **Keep state as local as possible**, and lift it only when two components genuinely need it.
- **Prefer controlled components**, so data flow is explicit.
- **Name by what it is, not how it looks** — `OrderRow`, not `BlueTableLine`.

@@@ re-12 @@@

**Hooks are functions that let function components use React features** — state, lifecycle, context — which previously required class components. They were added in React 16.8 and are now the standard way to write React.

**Why they exist**, which is the more interesting part of the answer. Classes had three real problems:

1. **Logic reuse was awkward.** Sharing stateful behaviour between components meant higher-order components or render props, which produced deeply nested "wrapper hell" in the component tree.
2. **Related logic was split across lifecycle methods.** Setting up a subscription in `componentDidMount`, updating it in `componentDidUpdate` and tearing it down in `componentWillUnmount` scattered one concern across three places — while three unrelated concerns were mixed together in each method.
3. **`this` was a persistent source of bugs**, requiring `.bind(this)` in constructors.

Hooks fix all three: **one `useEffect` per concern** keeps setup and cleanup together, **custom hooks** make stateful logic composable without changing the tree, and there is no `this` at all.

**The built-in hooks:**

| Hook | Purpose |
| --- | --- |
| **`useState`** | Local state |
| **`useEffect`** | Side effects — fetching, subscriptions, timers, DOM |
| **`useContext`** | Read a context value |
| `useReducer` | State with complex transitions, Redux-style |
| `useRef` | A mutable value that persists without re-rendering; DOM access |
| `useMemo` | Memoise an expensive computed value |
| `useCallback` | Memoise a function reference |
| `useLayoutEffect` | Like `useEffect`, but synchronously before paint |
| `useImperativeHandle` | Customise the ref exposed by a component |
| `useId` | Stable unique ids for accessibility attributes |
| `useTransition`, `useDeferredValue` | Concurrent rendering — keep the UI responsive |
| `useOptimistic`, `useActionState` | React 19 — optimistic UI and form actions |

**The two rules of hooks**, which are not stylistic — they are required for correctness:

**1. Only call hooks at the top level.** Never inside a condition, loop, or nested function:

```jsx
// WRONG — the hook call order changes between renders
if (isLoggedIn) { const [name, setName] = useState(''); }

// Correct — always called, condition inside
const [name, setName] = useState('');
if (isLoggedIn) { /* use it */ }
```

The reason is that React tracks hooks **by call order**, not by name. It maintains an array of hook state per component and matches them positionally. A conditional hook shifts the indices and React returns the wrong state — which is why the ESLint rule for this is not optional.

**2. Only call hooks from React function components or other hooks.** Not from plain functions, not from class components.

**Custom hooks are the real payoff.** Any function starting with `use` that calls other hooks is a custom hook, and this is how you extract and share stateful logic:

```jsx
function useFetch(url) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    fetch(url, { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setData)
      .catch(e => { if (e.name !== 'AbortError') setError(e); })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [url]);

  return { data, loading, error };
}

// Now any component gets fetching, loading, error and cancellation in one line
function OrderList() {
  const { data: orders, loading, error } = useFetch('/api/orders');
  if (loading) return <Spinner />;
  if (error) return <Error message={error.message} />;
  return orders.map(o => <OrderRow key={o.id} order={o} />);
}
```

Two other examples worth having ready:

```jsx
function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);        // cleanup cancels the pending update
  }, [value, delay]);
  return debounced;
}

function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) ?? initial; }
    catch { return initial; }
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(value)); }, [key, value]);
  return [value, setValue];
}
```

The crucial property of custom hooks: **each component using a hook gets its own independent state.** Calling `useFetch` in two components does not share anything between them — hooks share *logic*, not *state*. That distinction catches people out, and stating it clearly shows real understanding.

**The mistakes I would name:** a missing or wrong **dependency array** on `useEffect` (causing stale closures or infinite loops), forgetting the **cleanup function** (leaking listeners and timers), and mutating state instead of replacing it. The `eslint-plugin-react-hooks` `exhaustive-deps` rule catches most of the first category and is worth treating as mandatory.

@@@ re-13 @@@

The three most-used hooks, each answering a different need.

**`useState` — local state.** Returns the current value and a setter; calling the setter triggers a re-render.

```jsx
function Counter() {
  const [count, setCount] = useState(0);              // initial value
  const [user, setUser]   = useState(() => expensiveInit());   // lazy init: runs once

  return <button onClick={() => setCount(c => c + 1)}>{count}</button>;
}
```

The details that matter:

```jsx
// 1. Use the FUNCTIONAL form when the new value depends on the old one.
setCount(count + 1); setCount(count + 1);      // +1 — both read the same stale value
setCount(c => c + 1); setCount(c => c + 1);    // +2 — correct

// 2. Updates are asynchronous and batched. Reading state right after setting is stale.
setCount(5);
console.log(count);                            // still the old value

// 3. Never mutate — replace, because React compares by reference.
user.name = 'Bo'; setUser(user);               // BROKEN — same reference, no re-render
setUser({ ...user, name: 'Bo' });              // correct
setItems([...items, newItem]);                 // correct

// 4. Pass a FUNCTION for expensive initial values, or it recomputes every render.
useState(expensiveInit());                     // called on every render
useState(() => expensiveInit());               // called once
```

**`useEffect` — side effects.** Runs *after* render, for anything that reaches outside React: fetching, subscriptions, timers, DOM manipulation, logging.

```jsx
function UserProfile({ userId }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/users/${userId}`, { signal: controller.signal })
      .then(r => r.json())
      .then(setUser)
      .catch(e => { if (e.name !== 'AbortError') console.error(e); });

    return () => controller.abort();     // CLEANUP: runs before the next effect and on unmount
  }, [userId]);                          // DEPENDENCIES: re-run when userId changes
}
```

The dependency array is the whole mechanism:

| Dependencies | Runs |
| --- | --- |
| `[]` | **Once**, after mount — like `componentDidMount` |
| `[a, b]` | After mount, and whenever `a` or `b` changes |
| omitted | **After every render** — usually a bug |

**The cleanup function is what people forget**, and skipping it is the classic React memory leak:

```jsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  window.addEventListener('resize', onResize);
  const sub = socket.subscribe(handler);

  return () => {                        // all three must be undone
    clearInterval(id);
    window.removeEventListener('resize', onResize);
    sub.unsubscribe();
  };
}, []);
```

**The two classic `useEffect` bugs:**

```jsx
// Infinite loop: setting state that is also a dependency
useEffect(() => { setCount(count + 1); }, [count]);

// Stale closure: the effect captures the FIRST `count` and never sees updates
useEffect(() => {
  const id = setInterval(() => setCount(count + 1), 1000);   // always 0 + 1
  return () => clearInterval(id);
}, []);
// Fix: setCount(c => c + 1) — the functional form needs no dependency
```

**A point worth volunteering:** `useEffect` is not a lifecycle method — it is a **synchronisation** mechanism. The right question is not "when should this run?" but "what values should this side effect stay in sync with?" That reframing is what makes dependency arrays obvious rather than arbitrary. And React's own guidance is that **you often do not need an effect at all** — derived values should be computed during render, and event responses belong in event handlers, not effects.

**`useContext` — read a context value** without prop drilling:

```jsx
const AuthContext = createContext(null);

function Avatar() {
  const { user, logout } = useContext(AuthContext);      // any depth, no props
  return <img src={user.avatarUrl} onClick={logout} />;
}
```

The important caveat: **every consumer re-renders whenever the context value changes**, with no way to subscribe to just part of it. So memoise the provider value, and split large contexts into focused ones. Wrapping it in a custom hook is the idiom:

```jsx
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
```

**The three together in one component:**

```jsx
function OrderDashboard() {
  const { user } = useContext(AuthContext);           // shared app state
  const [orders, setOrders] = useState([]);           // local state
  const [filter, setFilter] = useState('ALL');

  useEffect(() => {                                    // side effect, synced to user + filter
    const controller = new AbortController();
    fetchOrders(user.id, filter, controller.signal).then(setOrders);
    return () => controller.abort();
  }, [user.id, filter]);

  return <OrderTable orders={orders} onFilter={setFilter} />;
}
```

@@@ re-14 @@@

**A ref is a mutable container that persists across renders without triggering a re-render when it changes.** `useRef(initial)` returns an object `{ current: initial }`, and you read and write `ref.current`.

It has two distinct uses, and separating them is the clearest way to answer.

**Use 1 — accessing a DOM element.** The main reason refs exist:

```jsx
function SearchBox() {
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current.focus();          // imperative DOM action
  }, []);

  return <input ref={inputRef} type="search" />;
}
```

Legitimate DOM uses: **focus management** (focusing a field on mount or after an error, which matters for accessibility), **scrolling** (`scrollIntoView`), **measuring** (`getBoundingClientRect`), **media control** (`video.play()`), **text selection**, and integrating **third-party libraries** that expect a DOM node — a charting library, a map, a rich text editor.

```jsx
function VideoPlayer({ src }) {
  const videoRef = useRef(null);
  return (
    <>
      <video ref={videoRef} src={src} />
      <button onClick={() => videoRef.current.play()}>Play</button>
      <button onClick={() => videoRef.current.pause()}>Pause</button>
    </>
  );
}
```

**Use 2 — a mutable value that should not cause a re-render.** This is the use people miss:

```jsx
function Timer() {
  const [seconds, setSeconds] = useState(0);
  const intervalRef = useRef(null);        // holding an id: no need to re-render

  const start = () => {
    if (intervalRef.current) return;
    intervalRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
  };
  const stop = () => {
    clearInterval(intervalRef.current);
    intervalRef.current = null;
  };

  useEffect(() => () => clearInterval(intervalRef.current), []);   // cleanup on unmount
}
```

Other examples: tracking the **previous value** of a prop, storing an `AbortController`, a mutable counter, or a flag for whether the component is still mounted.

```jsx
function usePrevious(value) {
  const ref = useRef();
  useEffect(() => { ref.current = value; });
  return ref.current;              // the value from the previous render
}
```

**`useRef` versus `useState`** — the key distinction:

| | **`useState`** | **`useRef`** |
| --- | --- | --- |
| Triggers re-render on change | **Yes** | **No** |
| Value read during render | Safe | **Should not be** — it is not part of render output |
| Updates | Asynchronous, batched | **Synchronous and immediate** |
| Use for | Anything the UI displays | DOM nodes; values the UI does not display |

The rule: **if changing it should update the screen, use state; if not, use a ref.** Using a ref for displayed data means the screen never updates; using state for an interval id causes needless re-renders.

**`forwardRef`** — a ref cannot be passed to a function component as a normal prop, so to expose a child's DOM node you forward it:

```jsx
const TextInput = forwardRef(function TextInput(props, ref) {
  return <input ref={ref} {...props} />;
});

function Form() {
  const inputRef = useRef(null);
  return <TextInput ref={inputRef} />;      // reaches the underlying <input>
}
```

(In React 19 `ref` is a regular prop for function components, so `forwardRef` is no longer needed — worth mentioning as current knowledge.)

**Callback refs**, for when you need to react to the node being attached, or to collect several:

```jsx
<div ref={node => { if (node) observer.observe(node); }} />
```

**The cautions**, which are the substance of a good answer:

**1. Refs are an escape hatch. Prefer the declarative approach.** React's model is that the UI is a function of state. Reaching into the DOM bypasses that, so it should be a deliberate exception:

```jsx
// Wrong — manipulating the DOM directly
useEffect(() => { document.getElementById('msg').textContent = message; }, [message]);

// Right — let React render it
return <div>{message}</div>;
```

**2. `ref.current` is `null` on the first render.** The ref is attached after the DOM is created, so accessing it during render fails. Read it in an effect or an event handler.

**3. Do not read or write refs during render.** It makes the render impure, which breaks with concurrent rendering. Refs belong in effects and handlers.

**4. Refs do not work on class components the same way** — a ref to a class component gives the instance, not a DOM node.

**The one-line summary:** a ref is React's escape hatch for imperative code — reaching a DOM node, or holding a mutable value that must survive renders without causing them. Necessary and legitimate for focus, scrolling, measurement, media and third-party integration; a smell when used for anything the UI actually displays.

@@@ re-15 @@@

There are several approaches, and the honest answer covers what I would do now versus the basic mechanism.

**1. `fetch` in `useEffect` — the built-in approach:**

```jsx
function OrderList({ userId }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`/api/orders?userId=${userId}`, {
      headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' },
      signal: controller.signal
    })
      .then(res => {
        // fetch does NOT reject on 4xx/5xx — you must check explicitly
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(setOrders)
      .catch(err => { if (err.name !== 'AbortError') setError(err); })
      .finally(() => setLoading(false));

    return () => controller.abort();     // cancel on unmount or when userId changes
  }, [userId]);

  if (loading) return <Spinner />;
  if (error)   return <ErrorMessage error={error} />;
  return orders.map(o => <OrderRow key={o.id} order={o} />);
}
```

Two details that matter: **`fetch` only rejects on a network failure**, so a 500 response fulfils the promise and needs an `res.ok` check; and the **`AbortController` cleanup** prevents both a memory leak and a race condition where a slow earlier request resolves after a newer one and overwrites the correct data.

**2. Axios with an interceptor**, which is what I would use for a real application's HTTP layer:

```javascript
const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL,
  timeout: 10000
});

// Attach the token to every request in one place
api.interceptors.request.use(config => {
  const token = authService.getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers['X-Correlation-Id'] = crypto.randomUUID();
  return config;
});

// Handle 401 centrally: refresh the token and retry once
api.interceptors.response.use(
  res => res,
  async error => {
    if (error.response?.status === 401 && !error.config._retried) {
      error.config._retried = true;
      await authService.refresh();
      return api(error.config);
    }
    return Promise.reject(error);
  }
);
```

Axios advantages over `fetch`: automatic JSON handling, **rejects on 4xx/5xx**, request and response interceptors, timeouts, and better error objects. The interceptor pattern in particular is why I prefer it — token attachment and refresh logic live in one place instead of in every call.

**3. A service layer**, so components never contain URLs:

```javascript
// services/orderService.js
export const orderService = {
  getAll: (params) => api.get('/orders', { params }).then(r => r.data),
  getById: (id)    => api.get(`/orders/${id}`).then(r => r.data),
  create: (order)  => api.post('/orders', order).then(r => r.data),
  update: (id, o)  => api.put(`/orders/${id}`, o).then(r => r.data),
  remove: (id)     => api.delete(`/orders/${id}`)
};
```

**4. TanStack Query — what I would actually reach for.** This is the answer that shows current practice, because hand-rolling `useEffect` fetching means reimplementing caching, deduplication, retries, background refetching and invalidation badly:

```jsx
function OrderList({ userId }) {
  const { data: orders, isLoading, error } = useQuery({
    queryKey: ['orders', userId],
    queryFn: () => orderService.getAll({ userId }),
    staleTime: 30_000
  });

  const queryClient = useQueryClient();
  const createOrder = useMutation({
    mutationFn: orderService.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['orders'] })
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  return orders.map(o => <OrderRow key={o.id} order={o} />);
}
```

What it gives you for free: **caching** with automatic deduplication of identical in-flight requests, **background refetching** so data stays fresh, **retries with backoff**, request cancellation, pagination and infinite scroll helpers, **optimistic updates**, and devtools. The reframing worth stating is that **server data is a cache, not application state** — and treating it as such removes most of the loading-flag and stale-data code people write by hand.

The Redux equivalent is **RTK Query**, and for a Redux-based application that is the natural choice.

**The framing I would give:** the mechanism is `fetch` or Axios inside an effect, and I would show that because it demonstrates understanding of the dependency array, cleanup and race conditions. But for production I would use TanStack Query, an Axios instance with interceptors for auth, and a service layer so components stay declarative. And the concerns to get right regardless are loading and error states, request cancellation, centralised token handling, and a `.env`-driven base URL rather than hard-coded hosts.

@@@ re-16 @@@

Several options, and the right answer depends on what the data is — the security dimension matters most.

**1. `localStorage`** — persists indefinitely, survives browser restarts, roughly 5–10 MB, synchronous, string-only, per-origin:

```javascript
localStorage.setItem('theme', 'dark');
localStorage.setItem('prefs', JSON.stringify({ pageSize: 20 }));
const prefs = JSON.parse(localStorage.getItem('prefs') ?? '{}');
localStorage.removeItem('theme');
```

**2. `sessionStorage`** — identical API, but cleared when the tab closes and **not shared between tabs**. Useful for a multi-step form's in-progress state.

**3. Cookies** — small (~4 KB), sent with every HTTP request automatically, and the only option that can be made **`HttpOnly`** so JavaScript cannot read it:

```javascript
document.cookie = 'locale=en-US; max-age=31536000; path=/; Secure; SameSite=Strict';
```

**4. IndexedDB** — an asynchronous, transactional database in the browser, hundreds of MB, stores structured objects rather than strings. For offline-capable applications and large datasets, usually via a wrapper like `idb` or Dexie.

**5. Cache API** — used with service workers for offline asset and response caching.

**6. In-memory (React state)** — not persistence at all, but the right place for anything that should not survive a refresh.

| | Size | Lifetime | Server-accessible | JS-readable |
| --- | --- | --- | --- | --- |
| `localStorage` | 5–10 MB | Forever | No | **Yes** |
| `sessionStorage` | 5–10 MB | The tab | No | **Yes** |
| Cookie | ~4 KB | Configurable | **Yes — sent automatically** | Unless `HttpOnly` |
| IndexedDB | Large | Forever | No | Yes |
| Memory | — | Until refresh | No | Yes |

**A reusable hook**, which is how I would actually use it in React:

```jsx
function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored !== null ? JSON.parse(stored) : initialValue;
    } catch {
      return initialValue;      // private browsing, quota exceeded, or corrupt JSON
    }
  });

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { console.warn('localStorage write failed', e); }
  }, [key, value]);

  return [value, setValue];
}

// Usage
const [theme, setTheme] = useLocalStorage('theme', 'light');
```

Note the `try`/`catch` in both directions — `localStorage` throws in Safari private browsing and when the quota is exceeded, and `JSON.parse` throws on corrupt data. Unguarded storage access is a real source of white-screen crashes.

**The security point, which is the most important part of this answer:**

**Never store a JWT or any sensitive token in `localStorage`.** Anything in `localStorage` is readable by **any JavaScript on the page**, so a single XSS vulnerability — including one in a third-party dependency or an analytics script — exfiltrates the token. Nor should you store PII, API keys or anything you would not want in a browser extension's reach.

**What we did instead:**

- **Access token in memory** (a module variable or React state) — lost on refresh, which is the point.
- **Refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie** — JavaScript cannot read it at all, so XSS cannot steal it. On refresh, the app silently re-authenticates using that cookie.
- The trade-off to acknowledge: cookies introduce **CSRF** exposure, which `SameSite=Strict` plus a CSRF token on the refresh endpoint addresses.

```javascript
// In-memory token store — no persistence, deliberately
let accessToken = null;
export const tokenStore = {
  get: () => accessToken,
  set: t => { accessToken = t; },
  clear: () => { accessToken = null; }
};
```

**What `localStorage` is genuinely fine for:** theme preference, language, UI layout state (sidebar collapsed, table column widths), a draft form, a recently-viewed list, and non-sensitive cached reference data. Nothing that grants access to anything.

**Two other practical notes:** `localStorage` is **synchronous**, so writing large objects on every keystroke blocks the main thread — debounce it or use IndexedDB. And the **`storage` event** fires in *other* tabs when a value changes, which is a neat way to synchronise state across tabs (for example, logging out everywhere at once).

@@@ re-17 @@@

**The virtual DOM is an in-memory JavaScript representation of the UI.** React builds a tree of plain objects describing what the DOM should look like, compares it with the previous tree, and applies only the differences to the real DOM.

**Why it exists.** Direct DOM manipulation is expensive — not the JavaScript, but the **layout, reflow and repaint** the browser performs. Naively re-rendering the whole page on every state change would be unusably slow, and manually working out the minimal set of changes is exactly the error-prone imperative code React exists to remove.

```mermaid
flowchart LR
  S["State changes"] --> New["Build a NEW virtual DOM tree"]
  New --> Diff["Diffing / reconciliation<br/>compare new vs previous"]
  Diff --> Patch["Compute the minimal change set"]
  Patch --> Real["Commit: apply only those changes to the real DOM"]
  Real --> Paint["Browser reflow + repaint — once"]
```

**A virtual DOM node is just an object:**

```jsx
const el = <div className="row"><span>Hi</span></div>;
// approximately:
{ type: 'div', props: { className: 'row', children: { type: 'span', props: { children: 'Hi' } } } }
```

Creating and comparing these objects is cheap; touching the real DOM is not. That asymmetry is the entire justification.

**The three phases:**

1. **Render** — your component functions run and return a new element tree.
2. **Reconciliation (diff)** — React compares the new tree against the previous one.
3. **Commit** — React applies the computed changes to the real DOM in one batch, so the browser reflows once rather than per change.

**The diffing heuristics**, which is what makes it fast enough. A general tree-diff is O(n³); React uses two assumptions to get O(n):

**1. Different element types produce a completely new subtree.** If a `<div>` becomes a `<span>`, React does not try to reconcile the children — it destroys the old subtree and builds a new one. So changing a component's type unmounts everything below it, losing state.

**2. `key` identifies which children are the same across renders.** This is why keys matter and why the answer must cover them:

```jsx
// Without keys — React matches children by POSITION.
// Prepending an item makes React think every item changed.
{items.map(item => <Row item={item} />)}                  // warning, and wrong behaviour

// With a stable key — React matches by identity and only inserts one node.
{items.map(item => <Row key={item.id} item={item} />)}    // correct

// Using the index as a key is nearly as bad as no key for a reorderable list:
{items.map((item, i) => <Row key={i} item={item} />)}     // avoid
```

Using an array index as a key breaks when items are inserted, removed or reordered: React reuses the wrong component instances, so component state and uncontrolled input values attach to the wrong rows. This is a genuinely common production bug and a good thing to be able to explain.

**The clarification worth making**, because the common claim is imprecise: **the virtual DOM is not inherently faster than optimal hand-written DOM code.** A carefully hand-optimised imperative update will beat it. What the virtual DOM buys you is that you get **near-optimal updates from declarative code** — you describe the target state and React works out the transition. The win is developer productivity and correctness, with performance that is good enough that you rarely need to think about it. Saying that shows you understand the trade-off rather than repeating marketing.

**Fiber**, worth naming as the modern implementation: React 16 rewrote reconciliation as **Fiber**, which makes rendering **interruptible**. Work is split into units that can be paused, prioritised and resumed, which is what enables React 18's concurrent features — `useTransition`, `useDeferredValue`, Suspense — so a large re-render no longer blocks user input.

**The alternative approaches**, which is a good sign of breadth: **Svelte** and **Solid** have no virtual DOM at all, compiling to fine-grained direct DOM updates, and are faster as a result. **Angular** uses change detection with zones rather than a virtual DOM. So the virtual DOM is one solution to the problem, not the only one — but it remains a very good trade-off between performance and a simple mental model.

**How I would summarise:** the virtual DOM lets you write declarative UI — "here is what it should look like for this state" — while React handles the minimal, batched DOM updates. The practical things that follow are: give lists stable keys, keep renders pure, and remember that a parent re-render re-renders children by default, which is what `React.memo` addresses.
