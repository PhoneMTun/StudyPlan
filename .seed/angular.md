@@@ ng-01 @@@

**Angular is a TypeScript-based front-end framework** for building single-page applications, developed and maintained by Google. The key word is **framework** rather than library — it is opinionated and comes with everything you need, in contrast to React, which is a view library you assemble a stack around.

**What comes built in:**

| Concern | Angular provides |
| --- | --- |
| Components and templates | Declarative templates with data binding |
| **Dependency injection** | A full hierarchical DI container |
| **Routing** | `@angular/router` — official, with guards and lazy loading |
| **HTTP** | `HttpClient` with interceptors |
| **Forms** | Two systems: template-driven and reactive |
| **Reactive programming** | RxJS observables throughout |
| **Testing** | Jasmine and Karma configured out of the box |
| **CLI** | Scaffolding, build, test, and upgrade tooling |
| Language | **TypeScript, mandatory** |

That breadth is the defining characteristic: with React you choose a router, an HTTP client, a form library and a state manager separately; with Angular those decisions are made for you and are consistent across every Angular project.

**The core building blocks:**

- **Components** — a TypeScript class with a template and styles; the unit of UI.
- **Templates** — HTML with Angular syntax: interpolation `{{ }}`, property binding `[prop]`, event binding `(event)`, and two-way `[(ngModel)]`.
- **Directives** — structural (`*ngIf`, `*ngFor`) change the DOM; attribute directives change appearance or behaviour.
- **Services** — injectable classes holding business logic and HTTP calls.
- **Modules** (`NgModule`) — organise the application; largely replaced by **standalone components** in modern Angular.
- **Pipes** — transform values in templates (`{{ date | date:'short' }}`).

```typescript
@Component({
  selector: 'app-order-list',
  standalone: true,
  imports: [CommonModule],
  template: `
    <input [(ngModel)]="filter" placeholder="Filter">
    <div *ngFor="let order of filtered(); trackBy: trackById" (click)="select(order)">
      {{ order.id }} — {{ order.total | currency:'USD' }}
    </div>
    <p *ngIf="!orders.length">No orders</p>
  `
})
export class OrderListComponent implements OnInit {
  orders: Order[] = [];
  filter = '';

  // Dependency injection via the constructor — a defining Angular pattern
  constructor(private orderService: OrderService) {}

  ngOnInit(): void {
    this.orderService.getAll().subscribe(orders => this.orders = orders);
  }
}
```

**Angular versus AngularJS**, a distinction worth making because interviewers test it: **AngularJS (1.x)** is a different framework — JavaScript-based, using `$scope`, controllers and two-way digest-cycle binding. **Angular (2+)** was a complete rewrite in TypeScript with a component architecture. They share a name and nothing else. Angular now has a predictable **twice-yearly release cadence** — Angular 17, 18, 19 and so on — with a stable upgrade path via `ng update`.

**Modern Angular features worth naming**, to show current knowledge:

- **Standalone components** — no `NgModule` required, which greatly simplifies the mental model.
- **Signals** — a fine-grained reactivity primitive, moving away from Zone.js-based change detection.
- **The new control flow** — `@if`, `@for`, `@switch` in templates, replacing `*ngIf` and `*ngFor`.
- **`inject()`** as an alternative to constructor injection.

```typescript
@Component({
  standalone: true,
  template: `
    @if (orders().length) {
      @for (order of orders(); track order.id) { <div>{{ order.id }}</div> }
    } @else {
      <p>No orders</p>
    }
  `
})
export class OrderListComponent {
  private service = inject(OrderService);      // modern injection
  orders = signal<Order[]>([]);                 // signal-based state
}
```

**Where Angular fits, honestly:** its strengths are enterprise applications and large teams — the opinionated structure means every Angular codebase looks similar, TypeScript and DI are enforced rather than optional, and the built-in router, HTTP and forms mean fewer architectural arguments. The cost is a steeper learning curve (RxJS, DI, modules, change detection) and more ceremony for a small application. For a Java developer, though, it often feels the most natural of the front-end frameworks, because DI, classes, decorators and strong typing are all familiar concepts.

@@@ ng-02 @@@

**Structural directives change the DOM structure** — they add, remove or repeat elements. They are marked with an asterisk (`*`), which is shorthand for wrapping the element in an `<ng-template>`.

**The three built-in ones:**

**1. `*ngIf` — conditionally include an element:**

```html
<div *ngIf="user">Welcome, {{ user.name }}</div>

<!-- with an else branch -->
<div *ngIf="orders.length; else empty">{{ orders.length }} orders</div>
<ng-template #empty><p>No orders found</p></ng-template>

<!-- with `as`, avoiding repeated subscriptions to an observable -->
<div *ngIf="user$ | async as user">{{ user.name }}</div>
```

The critical point: `*ngIf` **removes the element from the DOM entirely** — it does not merely hide it. That destroys the component and its state, and stops its change detection. That is the difference from `[hidden]` or `display: none`.

**2. `*ngFor` — repeat an element for each item:**

```html
<tr *ngFor="let order of orders; let i = index; trackBy: trackById">
  <td>{{ i + 1 }}</td>
  <td>{{ order.id }}</td>
</tr>
```

```typescript
trackById(index: number, order: Order): number { return order.id; }
```

The local variables available are `index`, `first`, `last`, `even`, `odd`, and `count`.

**`trackBy` is the detail that matters** and the one interviewers probe: without it, Angular tracks items by object identity, so replacing the array with new objects from an HTTP call destroys and recreates **every** DOM element. With `trackBy` returning a stable id, Angular reuses the existing DOM for unchanged items. On a large list this is a significant performance difference, and it also preserves component state and input focus within rows — the same problem React solves with `key`.

**3. `*ngSwitch` — one of several branches:**

```html
<div [ngSwitch]="order.status">
  <span *ngSwitchCase="'PENDING'" class="warn">Awaiting payment</span>
  <span *ngSwitchCase="'PAID'" class="ok">Paid</span>
  <span *ngSwitchDefault>Unknown</span>
</div>
```

Note that `[ngSwitch]` is a property binding on the container while the cases are structural directives on the children.

**The `*` is syntactic sugar**, and explaining this shows real understanding:

```html
<!-- What you write -->
<div *ngIf="show">Content</div>

<!-- What Angular desugars it to -->
<ng-template [ngIf]="show">
  <div>Content</div>
</ng-template>
```

That desugaring is why **you cannot put two structural directives on the same element** — each needs its own template:

```html
<!-- ERROR: two structural directives on one element -->
<div *ngIf="show" *ngFor="let x of items">{{ x }}</div>

<!-- Fix: use ng-container as a wrapper that renders no DOM -->
<ng-container *ngIf="show">
  <div *ngFor="let x of items">{{ x }}</div>
</ng-container>
```

**Attribute directives, for contrast** — they change appearance or behaviour without altering structure: `ngClass`, `ngStyle`, `ngModel`, and custom ones like a `appHighlight` directive.

```html
<div [ngClass]="{ active: isActive, urgent: order.urgent }"></div>
<div [ngStyle]="{ color: order.paid ? 'green' : 'red' }"></div>
```

**A custom structural directive**, since it is a natural follow-up:

```typescript
@Directive({ selector: '[appHasRole]', standalone: true })
export class HasRoleDirective {
  constructor(
    private templateRef: TemplateRef<unknown>,
    private viewContainer: ViewContainerRef,
    private auth: AuthService
  ) {}

  @Input() set appHasRole(role: string) {
    this.viewContainer.clear();
    if (this.auth.hasRole(role)) {
      this.viewContainer.createEmbeddedView(this.templateRef);
    }
  }
}
```

```html
<button *appHasRole="'ADMIN'">Delete order</button>
```

The two injected pieces are what define a structural directive: **`TemplateRef`** (the content to render) and **`ViewContainerRef`** (where to render it).

**Modern Angular replaces these with built-in control flow blocks**, which are more readable and do not need `CommonModule` imported:

```html
@if (orders.length) {
  @for (order of orders; track order.id) { <div>{{ order.id }}</div> }
} @else {
  <p>No orders</p>
}

@switch (order.status) {
  @case ('PAID') { <span>Paid</span> }
  @default { <span>Unknown</span> }
}
```

Note that `track` is **mandatory** in `@for`, which is a deliberate design decision — the framework now forces the performance-correct choice that `trackBy` made optional.

@@@ ng-03 @@@

The bootstrap sequence, from the browser loading a file to the first component rendering.

```mermaid
flowchart TD
  A["index.html loads the bundles"] --> B["main.ts — the entry point"]
  B --> C["bootstrapApplication(AppComponent, config)<br/>or platformBrowserDynamic().bootstrapModule(AppModule)"]
  C --> D["Angular creates the platform + Zone.js patches async APIs"]
  D --> E["The root injector is built from providers"]
  E --> F["AppComponent is instantiated; its selector is matched in index.html"]
  F --> G["The component tree is created; templates compiled to render functions"]
  G --> H["First change detection pass — bindings evaluated"]
  H --> I["The DOM is rendered"]
```

**1. `index.html`** contains the root element that the application attaches to:

```html
<body>
  <app-root></app-root>            <!-- matches AppComponent's selector -->
  <script src="main.js"></script>
</body>
```

**2. `main.ts` is the entry point** configured in `angular.json`. In modern standalone Angular:

```typescript
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: API_URL, useValue: environment.apiUrl }
  ]
}).catch(err => console.error(err));
```

The older module-based form, still very common:

```typescript
platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch(err => console.error(err));
```

```typescript
@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule, HttpClientModule, AppRoutingModule],
  providers: [{ provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }],
  bootstrap: [AppComponent]          // <- names the root component
})
export class AppModule {}
```

**3. Angular creates the platform.** `platformBrowser` sets up the browser-specific rendering layer, and **Zone.js** patches the browser's asynchronous APIs — `setTimeout`, `addEventListener`, `Promise`, XHR. That patching is how Angular knows when something asynchronous completed and change detection should run, without you telling it.

**4. The root injector is built** from the providers, establishing the dependency injection container. Services declared `providedIn: 'root'` are registered here as singletons.

**5. The root component is instantiated.** Angular finds `<app-root>` in `index.html`, matches it to `AppComponent`, creates the instance and injects its dependencies.

**6. The component tree is built recursively.** Each component's template is processed, child components are created, and their dependencies injected — down the whole tree.

**7. The first change detection cycle runs**, evaluating every binding and producing the initial DOM.

**The build side, worth mentioning since it precedes all of this:** the Angular CLI compiles TypeScript, and the **Ivy compiler with AOT (ahead-of-time) compilation** converts templates into JavaScript render instructions at **build time**. AOT is the default for production and matters for three reasons: faster startup (no compiler shipped to the browser), a smaller bundle, and **template errors caught at build time** rather than at runtime.

**Lifecycle hooks that fire during bootstrap**, in order, for the root component: `constructor` → `ngOnChanges` (if it has inputs) → `ngOnInit` → `ngDoCheck` → `ngAfterContentInit` → `ngAfterViewInit`. `ngOnInit` is where initialisation logic belongs — the constructor should only take dependencies, because inputs are not yet set when it runs.

**What is worth volunteering:** the modern `bootstrapApplication` API with standalone components eliminates `AppModule` entirely, and `provideX()` functions replace module imports. Angular is also moving toward **signals** to replace Zone.js-based change detection, which will remove Zone.js from the bootstrap process altogether — that is the direction the framework is heading, and knowing it signals current awareness.

@@@ ng-04 @@@

**The Shadow DOM is a web platform standard** — not an Angular feature — that provides **encapsulation** for a DOM subtree. It attaches a hidden, separate DOM tree to an element, and styles inside that tree do not leak out while styles outside do not leak in.

It is one of the four Web Components standards, alongside custom elements, HTML templates and ES modules. Native examples: `<video>` and `<input type="range">` both have internal structure implemented as shadow DOM that you cannot see in the inspector by default.

```javascript
// Plain web platform, no framework
const host = document.querySelector('#host');
const shadow = host.attachShadow({ mode: 'open' });
shadow.innerHTML = `
  <style>p { color: red; }</style>     <!-- scoped: affects nothing outside -->
  <p>Inside the shadow tree</p>
`;
```

**How Angular relates to it — `ViewEncapsulation`.** Angular gives you three strategies for scoping component styles, and only one uses the real Shadow DOM:

```typescript
@Component({
  selector: 'app-order',
  encapsulation: ViewEncapsulation.Emulated,   // the DEFAULT
  styles: [`.total { font-weight: bold; }`],
  template: `<span class="total">{{ order.total }}</span>`
})
```

| Strategy | Mechanism |
| --- | --- |
| **`Emulated`** (default) | Angular **simulates** scoping by rewriting the CSS with generated attributes (`_ngcontent-abc-1`) and adding matching attributes to the elements. No real Shadow DOM |
| **`ShadowDom`** | Uses the **native** Shadow DOM API — genuine browser-level encapsulation |
| **`None`** | No encapsulation at all — styles are global and leak everywhere |

The emulated default is the important one to understand, because it explains behaviour people find confusing:

```html
<!-- What you write -->
<span class="total">100</span>

<!-- What Angular renders with Emulated encapsulation -->
<span class="total" _ngcontent-abc-1>100</span>
<style>.total[_ngcontent-abc-1] { font-weight: bold; }</style>
```

**Why Angular defaults to emulated rather than native:**

1. **Broader compatibility** — it works everywhere, including older browsers and server-side rendering, where native Shadow DOM is problematic.
2. **Styles still cascade in** from global stylesheets, which is usually what you want — a design system, Bootstrap or Material theme applies naturally. With native Shadow DOM, global styles do **not** penetrate, which is often a surprise and a source of frustration.
3. **Easier debugging and easier testing** — the DOM is inspectable normally.

**When native `ShadowDom` is the right choice:** when you are building genuinely reusable **web components** to be embedded in applications you do not control, and you need guaranteed isolation from the host page's CSS. That is the case where leakage in either direction is unacceptable.

**The consequences of native Shadow DOM to be aware of:**

- **Global styles do not apply inside it**, so you must supply everything the component needs.
- **`document.querySelector` cannot see into it** — you must go through `shadowRoot`, which breaks some third-party libraries and some testing approaches.
- **Events retarget** as they cross the shadow boundary, so `event.target` reports the host rather than the inner element.
- `::ng-deep` and the modern `::part` / `::slotted` selectors exist for deliberately piercing the boundary.

**The `::ng-deep` note**, since it comes up in real code: it forces a style past the emulated encapsulation of child components, and it is **deprecated** — but still widely used, typically to style a third-party component's internals. The better approaches are the library's own theming API or a global stylesheet with a specific selector.

```css
:host { display: block; }                        /* styles the component's own element */
:host(.active) { border-color: blue; }           /* conditional on a host class */
:host ::ng-deep .mat-form-field-wrapper { }      /* pierce into a child — use sparingly */
```

**How I would summarise:** the Shadow DOM is a browser standard for DOM and style encapsulation. Angular does not use it by default — it emulates scoping with generated attributes, which gives you component-scoped styles while still letting global styles cascade in. You opt into the real thing with `ViewEncapsulation.ShadowDom` when you need genuine isolation, typically for distributable web components.

@@@ ng-05 @@@

**An HTTP interceptor sits in the middle of every `HttpClient` request and response**, letting you inspect or modify them centrally. It is the Angular equivalent of a servlet filter or a Spring `RestTemplate` interceptor.

**The keywords** — this is what the question is asking for:

| Keyword | Role |
| --- | --- |
| **`HttpInterceptor`** | The interface to implement (class-based) |
| **`intercept(req, next)`** | The single method — receives the request and the handler |
| **`HttpRequest`** | The **immutable** request object |
| **`HttpHandler`** / **`next`** | Passes the request along the chain |
| **`next.handle(req)`** | **Must be called**, or the request never happens |
| **`req.clone()`** | How you "modify" an immutable request |
| **`HTTP_INTERCEPTORS`** | The multi-provider token for registration |
| **`multi: true`** | Required — allows several interceptors |
| **`HttpEvent`** | What the returned observable emits |
| **`HttpErrorResponse`** | The error type in a `catchError` |

**The class-based form**, which is what most existing code uses:

```typescript
@Injectable()
export class AuthInterceptor implements HttpInterceptor {

  constructor(private auth: AuthService, private router: Router) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const token = this.auth.getAccessToken();

    // HttpRequest is IMMUTABLE — you must clone to change it
    const authReq = token
      ? req.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`,
            'X-Correlation-Id': crypto.randomUUID()
          }
        })
      : req;

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          this.auth.logout();
          this.router.navigate(['/login']);
        }
        return throwError(() => error);
      })
    );
  }
}
```

```typescript
// Registration — multi: true is essential, or you replace rather than add
providers: [
  { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor,    multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: LoggingInterceptor, multi: true },
  { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor,   multi: true }
]
```

**The modern functional form** (Angular 15+), which is simpler and what I would write now:

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.getAccessToken();

  const authReq = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(authReq);
};

// Registered at bootstrap
bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withInterceptors([authInterceptor, errorInterceptor]))]
});
```

**What interceptors are used for** — the practical value:

**1. Attaching auth tokens.** The canonical use, and it means no component or service ever handles the token.

**2. Centralised error handling**, so you are not writing the same `catchError` in fifty services:

```typescript
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const message = error.status === 0 ? 'Network error'
                    : error.status === 403 ? 'You do not have permission'
                    : error.error?.message ?? 'Something went wrong';
      toast.error(message);
      return throwError(() => error);
    })
  );
};
```

**3. A global loading indicator**, using `finalize` so it decrements on success and failure alike:

```typescript
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  const loader = inject(LoadingService);
  loader.start();
  return next(req).pipe(finalize(() => loader.stop()));
};
```

**4. Token refresh on 401** — retrying the original request transparently after refreshing:

```typescript
return next(req).pipe(
  catchError(error => {
    if (error.status === 401 && !req.url.includes('/refresh')) {
      return auth.refresh().pipe(
        switchMap(() => next(req.clone({
          setHeaders: { Authorization: `Bearer ${auth.getAccessToken()}` }
        })))
      );
    }
    return throwError(() => error);
  })
);
```

**5. Retries** with `retry({ count: 2, delay: 1000 })`, **caching** GET responses, **URL rewriting** to prepend a base URL, and **logging** request timings.

**The details worth volunteering:**

- **`HttpRequest` is immutable.** `req.headers.set(...)` does nothing useful — you must `clone`. This is the most common interceptor mistake.
- **Order matters.** Interceptors run in registration order for the request and in **reverse** order for the response, like a middleware chain.
- **Always call `next.handle()`** — forgetting it silently swallows the request.
- **Guard against infinite loops.** An interceptor that calls a refresh endpoint must exclude that endpoint, or it intercepts its own retry.
- **`HttpErrorResponse` with `status === 0`** means a network or CORS failure rather than an HTTP error, which is a useful distinction for the user-facing message.

@@@ ng-06 @@@

Angular offers two form systems, and the choice is a real architectural decision.

| | **Template-Driven** | **Reactive (Model-Driven)** |
| --- | --- | --- |
| Where the form is defined | **In the template** | **In the component class** |
| Module | `FormsModule` | `ReactiveFormsModule` |
| Source of truth | The template directives | The `FormGroup` in code |
| Setup | `ngModel`, `ngForm` | `FormControl`, `FormGroup`, `FormBuilder` |
| Data flow | **Asynchronous** | **Synchronous** |
| Mutability | Mutates the model | **Immutable** — returns a new value |
| Validation | Directives in the template | Validator **functions** in code |
| Testability | Harder — needs the DOM | **Easy** — plain unit tests, no DOM |
| Dynamic fields | Difficult | **Straightforward** |
| Scalability | Small, simple forms | **Complex forms** |
| Type safety | Weak | **Strong** (typed forms since Angular 14) |

**Template-driven** — the form structure lives in the HTML:

```typescript
@Component({
  imports: [FormsModule],
  template: `
    <form #orderForm="ngForm" (ngSubmit)="submit(orderForm)">
      <input name="email" [(ngModel)]="model.email" required email #email="ngModel">
      <div *ngIf="email.invalid && email.touched">
        <span *ngIf="email.errors?.['required']">Email is required</span>
        <span *ngIf="email.errors?.['email']">Invalid email</span>
      </div>

      <input name="quantity" [(ngModel)]="model.quantity" required min="1">
      <button [disabled]="orderForm.invalid">Submit</button>
    </form>
  `
})
export class OrderFormComponent {
  model = { email: '', quantity: 1 };
  submit(form: NgForm) { if (form.valid) this.service.create(this.model).subscribe(); }
}
```

**Reactive** — the form is an explicit object in the class:

```typescript
@Component({
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="orderForm" (ngSubmit)="submit()">
      <input formControlName="email">
      <div *ngIf="email.invalid && email.touched">
        <span *ngIf="email.errors?.['required']">Email is required</span>
      </div>

      <div formGroupName="address">
        <input formControlName="city">
      </div>

      <div formArrayName="items">
        <div *ngFor="let item of items.controls; let i = index" [formGroupName]="i">
          <input formControlName="sku">
          <button type="button" (click)="removeItem(i)">Remove</button>
        </div>
      </div>
      <button type="button" (click)="addItem()">Add item</button>

      <button [disabled]="orderForm.invalid || submitting">Submit</button>
    </form>
  `
})
export class OrderFormComponent implements OnInit {
  private fb = inject(FormBuilder);

  orderForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    quantity: [1, [Validators.required, Validators.min(1)]],
    address: this.fb.nonNullable.group({
      city: ['', Validators.required],
      postcode: ['', [Validators.required, Validators.pattern(/^\d{5}$/)]]
    }),
    items: this.fb.array<FormGroup>([])
  }, { validators: crossFieldValidator });      // form-level validation

  get email() { return this.orderForm.controls.email; }
  get items() { return this.orderForm.controls.items; }

  ngOnInit(): void {
    // Reacting to changes is trivial, because the form is an observable stream
    this.orderForm.controls.email.valueChanges.pipe(
      debounceTime(400),
      distinctUntilChanged(),
      switchMap(email => this.service.checkAvailable(email)),
      takeUntilDestroyed()
    ).subscribe(available => { /* ... */ });
  }

  addItem() { this.items.push(this.fb.nonNullable.group({ sku: ['', Validators.required] })); }
  removeItem(i: number) { this.items.removeAt(i); }

  submit() {
    if (this.orderForm.invalid) { this.orderForm.markAllAsTouched(); return; }
    this.service.create(this.orderForm.getRawValue()).subscribe();
  }
}
```

**Why reactive forms are the right default for anything non-trivial**, which is the substance of the answer:

**1. Testability.** The form is a plain object, so you unit test validation with no template and no DOM:

```typescript
it('rejects an invalid email', () => {
  component.orderForm.patchValue({ email: 'not-an-email' });
  expect(component.orderForm.controls.email.hasError('email')).toBe(true);
});
```

**2. Synchronous access.** `form.value` is available immediately. Template-driven forms update asynchronously, which causes subtle timing bugs.

**3. Dynamic forms.** `FormArray` makes adding and removing fields at runtime natural. Doing that template-driven is genuinely painful.

**4. Complex and cross-field validation.** Validators are functions, so they are composable, reusable and testable — including async validators hitting the API:

```typescript
const passwordsMatch: ValidatorFn = group =>
  group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
```

**5. Reactive streams.** `valueChanges` and `statusChanges` are observables, so debounced async validation, dependent fields and autosave are natural rather than bolted on.

**6. Type safety.** Since Angular 14, forms are strictly typed, so `form.value.email` is `string` and a typo is a compile error.

**The one thing template-driven is better for:** a genuinely simple form — a login box, a search field, a single-field settings toggle. Less code, and `[(ngModel)]` is quicker to write. Anything beyond that, and reactive wins.

**Two practical notes:** you should not mix `[(ngModel)]` with `formControlName` on the same control — it was deprecated and produces confusing behaviour. And `markAllAsTouched()` on submit is the idiom for showing all validation messages at once, since errors are usually hidden until a field is touched.

@@@ ng-07 @@@

**A component is a directive with a template.** That is the precise relationship: `@Component` extends `@Directive`, adding a view. Everything a directive can do, a component can do — plus render its own HTML.

| | **Component** | **Directive** |
| --- | --- | --- |
| Has a template | **Yes** — required | **No** |
| Decorator | `@Component` | `@Directive` |
| Selector | Usually an **element**: `app-order` | Usually an **attribute**: `[appHighlight]` |
| Purpose | A piece of **UI** | Add **behaviour** to an existing element |
| Per element | One component | **Many** directives |
| Creates DOM | Yes | No (except structural directives) |
| Styles | Can have its own | No |

**Three kinds of directive**, which is the framing that makes this clear:

**1. Components** — directives with a template. The most common kind.

**2. Structural directives** — change the DOM layout by adding or removing elements: `*ngIf`, `*ngFor`, `*ngSwitch`. Marked with `*`, and they inject `TemplateRef` and `ViewContainerRef`.

**3. Attribute directives** — change the appearance or behaviour of an existing element: `ngClass`, `ngStyle`, `ngModel`, and your own.

```typescript
// A component — owns a piece of UI
@Component({
  selector: 'app-order-card',
  standalone: true,
  template: `<div class="card"><h3>{{ order.id }}</h3><p>{{ order.total }}</p></div>`,
  styles: [`.card { border: 1px solid #ddd; padding: 1rem; }`]
})
export class OrderCardComponent {
  @Input() order!: Order;
}
```

```typescript
// An attribute directive — adds behaviour to whatever element it is placed on
@Directive({ selector: '[appHighlight]', standalone: true })
export class HighlightDirective {
  @Input() appHighlight = 'yellow';

  constructor(private el: ElementRef<HTMLElement>) {}

  @HostListener('mouseenter') onEnter() { this.setColour(this.appHighlight); }
  @HostListener('mouseleave') onLeave() { this.setColour(''); }

  private setColour(colour: string) { this.el.nativeElement.style.backgroundColor = colour; }
}
```

```html
<!-- One component element, with two directives applied to it -->
<app-order-card [order]="order" appHighlight="lightblue" appTrackClicks></app-order-card>

<!-- The same directive works on any element — that is the point -->
<p appHighlight="pink">Highlight me too</p>
<button appHighlight>And me</button>
```

**When to use which** — the decision that matters:

**Use a component** when you are creating a piece of UI with its own markup — a card, a table, a modal, a page.

**Use a directive** when you want to add behaviour to elements you do not own, and reuse it across many different element types. The clearest signal that you want a directive is that the behaviour should apply to a `<p>`, a `<button>` and a component alike.

**Real directive use cases** worth naming, because they show you understand why directives exist rather than treating everything as a component:

```typescript
// Role-based visibility, reusable on any element
@Directive({ selector: '[appHasRole]', standalone: true })
export class HasRoleDirective {
  constructor(
    private templateRef: TemplateRef<unknown>,
    private viewContainer: ViewContainerRef,
    private auth: AuthService
  ) {}

  @Input() set appHasRole(role: string) {
    this.viewContainer.clear();
    if (this.auth.hasRole(role)) this.viewContainer.createEmbeddedView(this.templateRef);
  }
}
```

Others: auto-focusing an input, restricting keystrokes to digits, click-outside detection, lazy-loading an image on scroll, debouncing a click, and adding tracking analytics.

**The technical details worth mentioning:**

- **`@HostListener`** binds to events on the host element; **`@HostBinding`** binds to its properties. Together they are how a directive interacts with its host without touching the DOM directly.
- **Prefer `Renderer2` over `ElementRef.nativeElement`** for DOM manipulation, because it keeps the code compatible with server-side rendering where there is no real DOM.
- **Always prefix custom directive selectors** (`appHighlight`, not `highlight`) to avoid collisions with future HTML attributes and third-party libraries.
- A directive **has lifecycle hooks too** — `ngOnInit`, `ngOnChanges`, `ngOnDestroy` — because those come from the directive layer, not the component layer.

**The comparison to React**, since it clarifies the concept: React has no directive equivalent. The same problem is solved with custom hooks (behaviour), higher-order components, or wrapper components. Angular's directive is a distinctive feature — a way to attach reusable behaviour declaratively to arbitrary elements in the template.

@@@ ng-08 @@@

**A view is the smallest grouping of elements that Angular creates and destroys together.** Views are the unit of change detection and of DOM manipulation — Angular does not track individual elements, it tracks views.

**What a view consists of:**

1. **A template** — the HTML with Angular syntax.
2. **The bindings** in that template: interpolation `{{ }}`, property `[prop]`, event `(event)`, attribute, class and style bindings.
3. **The directives and child components** the template instantiates.
4. **The component instance** that provides the context — the properties and methods the template refers to.

**Two kinds of view**, and this distinction is what the question is really after:

| | **Host / Embedded view** | |
| --- | --- | --- |
| **Host view** | Created for a **component**. Rooted at the component's host element and defined by its own template | The view of `AppComponent`, `OrderListComponent` |
| **Embedded view** | Created from an **`<ng-template>`** by a structural directive, and inserted into a `ViewContainerRef` | Each iteration of `*ngFor`; the content of `*ngIf` |

```html
<!-- OrderListComponent's HOST view -->
<div class="list">
  <!-- Each *ngFor iteration creates an EMBEDDED view -->
  <app-order-card *ngFor="let order of orders; track order.id" [order]="order">
  </app-order-card>
  <!-- Each OrderCardComponent has its own HOST view -->
</div>
```

**The view hierarchy.** Views form a tree mirroring the component tree, with the root view created at bootstrap from the root component. Change detection walks this tree from the root downward.

```mermaid
flowchart TD
  Root["Root view — AppComponent"] --> Nav["View — NavComponent"]
  Root --> List["View — OrderListComponent"]
  List --> E1["Embedded view — *ngFor iteration 1"]
  List --> E2["Embedded view — *ngFor iteration 2"]
  E1 --> C1["View — OrderCardComponent"]
  E2 --> C2["View — OrderCardComponent"]
```

**Why views matter — the practical consequences:**

**1. Views are the unit of change detection.** Angular checks bindings **per view**, and a view is checked as a whole. This is why `ChangeDetectionStrategy.OnPush` operates at the component (view) level: marking a component `OnPush` means Angular skips that view unless its inputs changed, an event fired in it, or it was explicitly marked dirty.

**2. Views are created and destroyed atomically.** `*ngIf` becoming false destroys the entire embedded view — every element in it, every child component, and their state. This is why toggling `*ngIf` resets a form inside it, while `[hidden]` does not.

**3. `trackBy` / `track` controls view reuse.** Without it, replacing the array destroys and recreates every embedded view, losing DOM state and focus.

**The APIs that work with views directly:**

```typescript
@Component({
  template: `
    <ng-template #rowTemplate let-order>
      <tr><td>{{ order.id }}</td></tr>
    </ng-template>
    <ng-container #container></ng-container>
  `
})
export class DynamicRowsComponent {
  @ViewChild('rowTemplate') rowTemplate!: TemplateRef<{ $implicit: Order }>;
  @ViewChild('container', { read: ViewContainerRef }) container!: ViewContainerRef;

  addRow(order: Order) {
    this.container.createEmbeddedView(this.rowTemplate, { $implicit: order });
  }
}
```

| API | Purpose |
| --- | --- |
| **`TemplateRef`** | A reference to an `<ng-template>` — the blueprint for an embedded view |
| **`ViewContainerRef`** | A location where views can be inserted, moved or removed |
| **`ViewRef` / `EmbeddedViewRef`** | A handle to a created view — can be detached, reattached or destroyed |
| **`@ViewChild` / `@ViewChildren`** | Query elements or components in **this component's own** view |
| **`@ContentChild` / `@ContentChildren`** | Query elements **projected in** via `<ng-content>` |

**The view versus content distinction** is worth drawing, because it explains a set of lifecycle hooks:

- **View** — what the component's own template declares. Ready at `ngAfterViewInit`.
- **Content** — what a parent projects in through `<ng-content>`. Ready at `ngAfterContentInit`, which fires **before** `ngAfterViewInit`.

```typescript
ngAfterContentInit() { /* projected content is available */ }
ngAfterViewInit()    { /* the component's own view and @ViewChild refs are available */ }
```

Accessing a `@ViewChild` in `ngOnInit` gives `undefined`, because the view has not been created yet — that is the practical reason `ngAfterViewInit` exists, and a common Angular mistake.

**How I would summarise:** a view is a template plus its bindings plus the component context, created and destroyed as a unit. Host views come from components; embedded views come from `<ng-template>` via structural directives. Views form the tree that change detection walks, which is why they are the level at which `OnPush` and `markForCheck` operate.

@@@ ng-09 @@@

Routing is handled by the official **`@angular/router`**. The pieces are a route configuration, a `<router-outlet>` to render into, and navigation via links or the `Router` service.

**1. Define the routes:**

```typescript
export const routes: Routes = [
  { path: '', redirectTo: 'orders', pathMatch: 'full' },

  { path: 'login', component: LoginComponent },

  {
    path: 'orders',
    component: OrderListComponent,
    canActivate: [authGuard],                      // route guard
    title: 'Orders',
    data: { breadcrumb: 'Orders' },
    resolve: { orders: ordersResolver }            // pre-fetch before activation
  },

  { path: 'orders/:id', component: OrderDetailComponent, canActivate: [authGuard] },

  {
    // Nested / child routes rendered in the parent's own <router-outlet>
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [authGuard, roleGuard('ADMIN')],
    children: [
      { path: '', component: AdminDashboardComponent },
      { path: 'users', component: UserAdminComponent }
    ]
  },

  {
    // Lazy loading — this bundle is only downloaded when the route is visited
    path: 'reports',
    loadChildren: () => import('./reports/reports.routes').then(m => m.REPORT_ROUTES)
  },

  { path: '**', component: NotFoundComponent }     // wildcard — MUST be last
];
```

**2. Register it** (modern standalone form):

```typescript
bootstrapApplication(AppComponent, {
  providers: [provideRouter(routes, withComponentInputBinding())]
});
```

**3. Provide an outlet** where the matched component renders:

```html
<nav>
  <a routerLink="/orders" routerLinkActive="active">Orders</a>
  <a [routerLink]="['/orders', order.id]">Order {{ order.id }}</a>
</nav>
<router-outlet></router-outlet>
```

**4. Navigate programmatically:**

```typescript
export class OrderListComponent {
  private router = inject(Router);

  view(id: number) {
    this.router.navigate(['/orders', id], { queryParams: { tab: 'items' } });
  }

  logout() {
    this.router.navigate(['/login'], { replaceUrl: true });   // no history entry
  }
}
```

**5. Read route parameters** — and the observable form is the important one:

```typescript
export class OrderDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  order$!: Observable<Order>;

  ngOnInit(): void {
    // paramMap is an OBSERVABLE, because navigating from /orders/1 to /orders/2
    // reuses the component — a snapshot read would not update
    this.order$ = this.route.paramMap.pipe(
      map(params => Number(params.get('id'))),
      switchMap(id => this.service.getById(id))
    );

    this.route.queryParamMap.subscribe(qp => this.tab = qp.get('tab') ?? 'summary');
  }
}
```

That is a genuine trap worth mentioning: `this.route.snapshot.paramMap.get('id')` works on first load but does **not** update when navigating between two instances of the same route, because Angular reuses the component.

With `withComponentInputBinding()` the modern approach is cleaner — route params bind straight to `@Input()`:

```typescript
export class OrderDetailComponent {
  @Input() id!: string;         // bound automatically from the :id route param
}
```

**Route guards** — the mechanism for protecting routes. Modern functional form:

```typescript
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) return true;

  // Remember where they were going, so login can return them there
  router.navigate(['/login'], { queryParams: { returnUrl: state.url } });
  return false;
};
```

| Guard | Fires |
| --- | --- |
| **`CanActivate`** | Before activating a route — the auth check |
| **`CanActivateChild`** | Before activating any child route |
| **`CanDeactivate`** | Before leaving — "you have unsaved changes" |
| **`CanMatch`** | Whether the route should match at all — useful for feature flags and A/B routes |
| **`Resolve`** | Pre-fetch data before the component is created |

**Lazy loading** is the feature I would emphasise, because it is the main performance lever: `loadChildren` (or `loadComponent` for a single standalone component) creates a separate bundle downloaded only when the route is visited. Combined with `PreloadAllModules` or a custom preloading strategy, you get a small initial bundle without a delay on navigation.

```typescript
provideRouter(routes, withPreloading(PreloadAllModules))
```

**Two other details worth volunteering:**

**Router events** for a global loading indicator or analytics:

```typescript
this.router.events.pipe(
  filter(e => e instanceof NavigationEnd)
).subscribe(() => this.analytics.pageView(this.router.url));
```

**The deployment requirement**, which is the classic SPA routing gotcha: because routing is client-side, a direct request to `/orders/42` must return `index.html` rather than a 404. That means a rewrite rule on nginx, S3/CloudFront, or `PathLocationStrategy` with server support. The alternative is `HashLocationStrategy` (`/#/orders/42`), which needs no server configuration but produces uglier URLs and is worse for SEO.

**The comparison to React** is that all of this is built in and official, whereas React Router is a separate community library — and guards, resolvers and lazy loading in Angular are declarative route configuration rather than wrapper components.

@@@ ng-10 @@@

**`FormBuilder` is an injectable service that provides a shorter, more readable syntax for constructing reactive forms.** It is purely a convenience — it creates the same `FormGroup`, `FormControl` and `FormArray` instances you could write by hand.

**Without `FormBuilder`** — verbose, with a lot of `new`:

```typescript
orderForm = new FormGroup({
  email: new FormControl('', [Validators.required, Validators.email]),
  quantity: new FormControl(1, [Validators.required, Validators.min(1)]),
  address: new FormGroup({
    city: new FormControl('', Validators.required),
    postcode: new FormControl('', Validators.required)
  }),
  items: new FormArray([])
});
```

**With `FormBuilder`** — the same thing, using array shorthand:

```typescript
private fb = inject(FormBuilder);

orderForm = this.fb.group({
  email: ['', [Validators.required, Validators.email]],
  quantity: [1, [Validators.required, Validators.min(1)]],
  address: this.fb.group({
    city: ['', Validators.required],
    postcode: ['', Validators.required]
  }),
  items: this.fb.array<FormGroup>([])
});
```

**The array shorthand** is the key convention: `[initialValue, syncValidators, asyncValidators]`.

```typescript
name:  ['']                                              // value only
email: ['', Validators.required]                         // one validator
phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]]   // several
user:  ['', [Validators.required], [uniqueUsernameValidator]]        // + async
```

**The three factory methods:**

| Method | Creates |
| --- | --- |
| **`fb.control(value, validators)`** | A `FormControl` |
| **`fb.group({ ... })`** | A `FormGroup` — a fixed set of named controls |
| **`fb.array([ ... ])`** | A `FormArray` — a dynamic, indexed list of controls |

**`nonNullable`** is worth showing, because it is the modern typed-forms detail:

```typescript
// Without nonNullable, control types are `string | null` because reset() sets null
orderForm = this.fb.nonNullable.group({
  email: ['', Validators.required]          // typed as string, not string | null
});
```

With `nonNullable`, `reset()` restores the initial value rather than `null`, and the resulting types are cleaner to work with. Since Angular 14, reactive forms are strictly typed, so `orderForm.value.email` is a `string` and a typo is a compile error.

**Form-level validators** as the second argument:

```typescript
signupForm = this.fb.nonNullable.group({
  password: ['', [Validators.required, Validators.minLength(8)]],
  confirm:  ['', Validators.required]
}, { validators: passwordsMatchValidator });     // cross-field validation

const passwordsMatchValidator: ValidatorFn = group =>
  group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
```

**Dynamic fields with `FormArray`** — the case where `FormBuilder` earns its place:

```typescript
get items(): FormArray<FormGroup> {
  return this.orderForm.controls.items;
}

addItem(): void {
  this.items.push(this.fb.nonNullable.group({
    sku: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(1)]]
  }));
}

removeItem(index: number): void {
  this.items.removeAt(index);
}
```

```html
<div formArrayName="items">
  <div *ngFor="let item of items.controls; let i = index" [formGroupName]="i">
    <input formControlName="sku">
    <input formControlName="quantity" type="number">
    <button type="button" (click)="removeItem(i)">Remove</button>
  </div>
</div>
```

**Patching values from an API** — the common editing flow:

```typescript
ngOnInit(): void {
  this.service.getById(this.id).subscribe(order => {
    this.orderForm.patchValue(order);          // partial update, ignores missing keys
    // setValue() requires EVERY control to be provided, and errors otherwise
    order.items.forEach(() => this.addItem());  // FormArray length must match first
    this.orderForm.controls.items.patchValue(order.items);
  });
}
```

The `patchValue` versus `setValue` distinction is worth stating: `patchValue` updates the keys you supply and ignores the rest; `setValue` requires the complete structure and throws if anything is missing. `patchValue` is what you want for loading server data.

**Two practical notes:** `FormBuilder` must be injected, which means the component needs `ReactiveFormsModule` imported (or `provideForms` at bootstrap) — a very common "no provider for FormBuilder" error. And `getRawValue()` rather than `value` is what you want on submit, because `value` **omits disabled controls** while `getRawValue()` includes them.

@@@ ng-11 @@@

An `NgModule` is a decorator that groups related code and tells Angular how to compile and inject it. Each property has a specific meaning.

```typescript
@NgModule({
  declarations: [ OrderListComponent, OrderCardComponent, HighlightDirective, CurrencyPipe ],
  imports:      [ CommonModule, ReactiveFormsModule, HttpClientModule, OrderRoutingModule ],
  exports:      [ OrderListComponent, HighlightDirective ],
  providers:    [ OrderService, { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true } ],
  bootstrap:    [ AppComponent ],
  schemas:      [ CUSTOM_ELEMENTS_SCHEMA ]
})
export class OrderModule {}
```

| Property | Meaning |
| --- | --- |
| **`declarations`** | **Components, directives and pipes that belong to this module.** Each declarable belongs to **exactly one** module — declaring it twice is an error |
| **`imports`** | **Other modules** whose exported declarables this module's templates need. Note: modules only, never components |
| **`exports`** | What this module makes **available to modules that import it**. Anything not exported is private to the module |
| **`providers`** | **Services and injection tokens** registered with the injector |
| **`bootstrap`** | The **root component** to instantiate at startup. Only in the root `AppModule` |
| **`entryComponents`** | Legacy — components created imperatively rather than in a template. Unnecessary since Ivy |
| **`schemas`** | Relaxes template validation. `CUSTOM_ELEMENTS_SCHEMA` allows unknown elements (web components); `NO_ERRORS_SCHEMA` disables checking entirely |
| **`id`** | An optional module identifier, rarely used |

**The three distinctions that cause the most confusion:**

**1. `declarations` versus `imports`.** `declarations` takes **components, directives and pipes**; `imports` takes **modules**. Putting a component in `imports` is one of the most common Angular errors:

```typescript
declarations: [OrderListComponent]      // a component — correct
imports: [OrderListComponent]           // ERROR in module-based Angular
imports: [CommonModule]                 // a module — correct
```

(Standalone components changed this — a standalone component *does* go in `imports`, which is worth noting because it is a genuine source of confusion when working across both styles.)

**2. `declarations` versus `exports`.** Declaring makes something usable **inside this module**; exporting makes it usable by **other modules**. A component declared but not exported is private:

```typescript
declarations: [OrderListComponent, InternalHelperComponent],
exports: [OrderListComponent]     // InternalHelperComponent stays private
```

**3. `providers` and the injector.** Providers registered in an `NgModule` go into the **root injector**, so they are application-wide singletons — even if the module is imported by a feature module. The exception is a **lazy-loaded** module, which gets its own child injector, so its providers are scoped to it. This catches people out: two lazy modules providing the same service get two instances.

The modern preference avoids `providers` for services entirely:

```typescript
@Injectable({ providedIn: 'root' })    // tree-shakable, no module registration needed
export class OrderService {}
```

`providedIn: 'root'` is better because if nothing injects the service, it is **tree-shaken out of the bundle** — which a `providers` entry cannot be.

**`forRoot` and `forChild`**, worth naming as the pattern behind the router:

```typescript
imports: [RouterModule.forRoot(routes)]      // once, in AppModule — registers the service
imports: [RouterModule.forChild(routes)]     // in feature modules — routes only, no duplicate services
```

This static-method pattern exists so a module can be imported many times while its singleton services are registered once.

**The common module types in a real application:**

| Module | Role |
| --- | --- |
| **`AppModule`** | Root — has `bootstrap`, imports `BrowserModule` |
| **Feature modules** | One per domain area, usually lazy loaded |
| **`SharedModule`** | Common components, directives and pipes; **exports** them, and should have **no providers** |
| **`CoreModule`** | App-wide singletons and interceptors; imported **only** by `AppModule` |

**`BrowserModule` versus `CommonModule`** is a classic question: `BrowserModule` is imported **once** in `AppModule` and re-exports `CommonModule` plus browser-specific providers. Feature modules import **`CommonModule`**, which provides `NgIf`, `NgFor`, `NgSwitch` and the pipes. Importing `BrowserModule` in a feature module is an error.

**The modern context worth stating:** since Angular 14/15, **standalone components** make `NgModule` optional, and new applications generally have none. A standalone component declares its own dependencies:

```typescript
@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, OrderCardComponent],   // components allowed here
  template: `...`
})
export class OrderListComponent {}
```

That removes an entire layer of indirection — you no longer have to trace which module declares a component to work out why a directive is not available. Knowing both is necessary, because most existing codebases are module-based.

@@@ ng-12 @@@

**A service is an ordinary class that holds logic not tied to a specific view** — HTTP calls, business rules, shared state, logging, validation. **Dependency injection** is the mechanism Angular uses to create those classes and supply them to whoever needs them.

**A service:**

```typescript
@Injectable({ providedIn: 'root' })          // registered as an app-wide singleton
export class OrderService {

  private readonly baseUrl = '/api/orders';

  constructor(private http: HttpClient) {}   // the service itself uses DI

  getAll(params?: OrderQuery): Observable<Page<Order>> {
    return this.http.get<Page<Order>>(this.baseUrl, { params: { ...params } }).pipe(
      retry({ count: 2, delay: 1000 }),
      catchError(this.handleError)
    );
  }

  getById(id: number): Observable<Order> {
    return this.http.get<Order>(`${this.baseUrl}/${id}`);
  }

  create(order: CreateOrderRequest): Observable<Order> {
    return this.http.post<Order>(this.baseUrl, order);
  }

  private handleError(error: HttpErrorResponse) {
    return throwError(() => new Error(error.error?.message ?? 'Request failed'));
  }
}
```

**Consuming it — the component asks for it in the constructor:**

```typescript
@Component({ /* ... */ })
export class OrderListComponent implements OnInit {

  // Angular sees the type, resolves the provider, and passes the instance in.
  // The component never calls `new OrderService(...)`.
  constructor(private orderService: OrderService) {}

  // Or the modern functional form:
  // private orderService = inject(OrderService);

  ngOnInit(): void {
    this.orderService.getAll().subscribe(page => this.orders = page.content);
  }
}
```

**How DI works mechanically.** Angular maintains a hierarchy of **injectors**. When a class is constructed, Angular reads its constructor parameter types (from TypeScript metadata), looks up a **provider** for each in the injector tree, creates or reuses the instance, and passes it in.

```mermaid
flowchart TD
  Root["Root injector — providedIn: 'root'"] --> Mod["Module injector (lazy modules get their own)"]
  Mod --> Comp["Component injector — providers: [...] on @Component"]
  Comp --> Child["Child component injector"]
  Child -->|"resolution walks UPWARD until found"| Root
```

Resolution walks **upward** from the requesting component to the root, and the first provider found wins. That is what makes component-level providers useful for scoping.

**The provider types**, which is where DI becomes genuinely powerful:

```typescript
providers: [
  OrderService,                                              // shorthand for useClass
  { provide: OrderService, useClass: MockOrderService },      // swap the implementation
  { provide: API_URL, useValue: 'https://api.example.com' },  // a constant
  { provide: Logger, useFactory: (cfg: Config) => cfg.debug ? new DebugLogger()
                                                            : new NoopLogger(),
    deps: [Config] },                                        // computed at runtime
  { provide: LegacyService, useExisting: OrderService },      // an alias
  { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }  // several for one token
]
```

**Injection tokens** for non-class dependencies, since you cannot use an interface as a token (interfaces do not exist at runtime):

```typescript
export const API_URL = new InjectionToken<string>('API_URL');

constructor(@Inject(API_URL) private apiUrl: string) {}
```

**Scoping — the three options:**

| Registration | Scope |
| --- | --- |
| **`providedIn: 'root'`** | One instance for the whole application; **tree-shakable** |
| `providers` on an `@NgModule` | Root injector (or the lazy module's injector) |
| **`providers` on a `@Component`** | **A new instance per component instance** — useful for per-form or per-widget state |

```typescript
@Component({
  providers: [OrderFormState]        // each OrderFormComponent gets its own instance
})
export class OrderFormComponent {}
```

**Why DI is worth having**, which is the point of the question:

1. **Testability — the biggest benefit.** A component receives its dependencies, so a test supplies a mock:

```typescript
TestBed.configureTestingModule({
  providers: [{ provide: OrderService, useValue: jasmine.createSpyObj('OrderService', ['getAll']) }]
});
```

Without DI you would need to intercept a `new` call, which is much harder.

2. **Loose coupling.** The component depends on a type, not on how the instance is built. Swapping the implementation — a mock, a different backend, a feature-flagged variant — needs no component change.
3. **Singleton sharing.** One `AuthService` instance shared by twenty components, so state is consistent.
4. **Lifecycle management.** Angular creates and destroys instances, calling `ngOnDestroy` on services scoped to a component.
5. **Hierarchical scoping**, so you can deliberately have per-component instances where that is the right model.

**The Spring parallel worth drawing**, since this is a Java-oriented interview: `@Injectable({providedIn: 'root'})` is `@Service` with singleton scope; constructor injection works identically; `@Inject(TOKEN)` is `@Qualifier`; and component-level providers are like a prototype-scoped bean. If you understand Spring's DI container, Angular's is immediately familiar — the main differences are the injector *hierarchy* and that tokens are values rather than types resolved by reflection.

**Two things I would state as good practice:** keep components thin and put logic in services, so components are about presentation and services are testable in isolation; and prefer `providedIn: 'root'` over module `providers`, because unused services are then tree-shaken out of the bundle.

@@@ ng-13 @@@

Both represent asynchronous values, but they differ in almost every other respect.

| | **Promise** | **Observable** |
| --- | --- | --- |
| Values emitted | **One** value (or one error) | **Zero to many** values, over time |
| Execution | **Eager** — starts on creation | **Lazy** — nothing happens until `subscribe()` |
| Cancellable | **No** | **Yes** — `unsubscribe()` |
| Operators | `.then` chaining only | **A large operator library** — `map`, `filter`, `debounceTime`, `switchMap`, `retry` |
| Retry | Manual | **Built in** — `retry()` |
| Multiple consumers | Shared result | Each subscriber gets its own execution (unless shared) |
| Native | **Yes** | Requires RxJS |
| Sync or async | Always async | Can be either |

```typescript
// Promise — starts immediately, resolves once, cannot be stopped
const p = fetch('/api/orders');            // the request is already in flight
p.then(r => r.json()).then(console.log);

// Observable — nothing happens until subscribe
const o$ = this.http.get<Order[]>('/api/orders');   // NO request yet
const sub = o$.subscribe(console.log);               // NOW the request fires
sub.unsubscribe();                                   // and it can be cancelled
```

**1. Laziness** is the most consequential difference. An observable is a *blueprint* for work, not the work itself. That means you can build it up with operators, pass it around, and decide later whether and when to execute it — and each `subscribe()` runs it again:

```typescript
const orders$ = this.http.get<Order[]>('/api/orders');
orders$.subscribe();       // request 1
orders$.subscribe();       // request 2 — a NEW request, not a shared result
```

That surprises people coming from promises, and it is why `shareReplay()` exists.

**2. Cancellation** is the difference that matters most in practice. When a user navigates away or types a new search term, an in-flight promise cannot be stopped; an observable subscription can:

```typescript
// The classic search box: cancel the previous request when a new keystroke arrives
this.searchControl.valueChanges.pipe(
  debounceTime(300),                       // wait for typing to pause
  distinctUntilChanged(),                  // ignore unchanged values
  switchMap(term => this.service.search(term)),   // CANCELS the previous request
  takeUntilDestroyed()
).subscribe(results => this.results = results);
```

Writing that with promises means manual `AbortController` handling plus race-condition logic to discard stale responses. `switchMap` does it in one operator — and this pipeline is the single best example of why Angular chose observables.

**3. Multiple values over time.** A promise resolves once. An observable is a stream, which is the right model for WebSocket messages, form value changes, route parameter changes, and interval timers:

```typescript
this.route.paramMap.subscribe(...)          // emits again on every navigation
this.form.valueChanges.subscribe(...)       // emits on every keystroke
interval(1000).subscribe(...)               // emits forever
```

**4. The operator library.** This is where observables become genuinely more powerful — declarative composition of asynchronous logic:

```typescript
this.http.get<Order[]>('/api/orders').pipe(
  retry({ count: 3, delay: 1000 }),
  timeout(5000),
  map(orders => orders.filter(o => o.status === 'PENDING')),
  catchError(() => of([])),
  shareReplay(1)
);
```

**Why Angular uses observables everywhere:** `HttpClient`, the router's `paramMap`, reactive forms' `valueChanges`, and `@Output` `EventEmitter` all return observables, so the same operators and the same subscription management apply throughout.

**Converting between them:**

```typescript
firstValueFrom(observable$)      // Observable → Promise (replaces the deprecated toPromise)
from(promise)                    // Promise → Observable
```

**The one caution**, which is the responsibility that comes with observables: **you must unsubscribe**, or long-lived subscriptions leak. Four approaches, best first:

```typescript
// 1. The async pipe — Angular handles subscribe AND unsubscribe. Preferred.
orders$ = this.service.getAll();
// template: <div *ngFor="let o of orders$ | async">

// 2. takeUntilDestroyed() — Angular 16+, the cleanest imperative option
this.service.getAll().pipe(takeUntilDestroyed()).subscribe(...);

// 3. The destroy-subject pattern, in older code
private destroy$ = new Subject<void>();
ngOnDestroy() { this.destroy$.next(); this.destroy$.complete(); }
this.service.getAll().pipe(takeUntil(this.destroy$)).subscribe(...);

// 4. Manual — error-prone
private sub = this.service.getAll().subscribe(...);
ngOnDestroy() { this.sub.unsubscribe(); }
```

Worth noting: an `HttpClient` observable **completes** after one emission, so it self-unsubscribes and technically does not leak. But it still cannot be cancelled without unsubscribing, and being consistent is better than reasoning case by case.

**When a promise is fine:** a single one-off asynchronous operation with no cancellation, retry or composition needs. `async`/`await` is more readable for a simple sequential flow, and `firstValueFrom` lets you use it with Angular's observable APIs. I would not force observables on genuinely simple cases — but for anything involving user input, cancellation or composition, observables are clearly the better tool.

@@@ ng-14 @@@

**A pipe transforms a value for display in a template**, using the `|` syntax. It is a presentation-layer transformation — the underlying data is unchanged.

```html
{{ order.createdAt | date:'medium' }}
{{ order.total | currency:'USD' }}
{{ order.description | slice:0:100 }}
{{ user.name | uppercase }}
{{ orders | json }}
```

**The built-in pipes:**

| Pipe | Example |
| --- | --- |
| `date` | `{{ d \| date:'dd/MM/yyyy' }}` |
| `currency` | `{{ 1234.5 \| currency:'USD':'symbol':'1.2-2' }}` → `$1,234.50` |
| `decimal` / `number` | `{{ 3.14159 \| number:'1.2-2' }}` → `3.14` |
| `percent` | `{{ 0.259 \| percent }}` → `26%` |
| `uppercase` / `lowercase` / `titlecase` | `{{ 'ana' \| titlecase }}` → `Ana` |
| `slice` | `{{ items \| slice:0:5 }}` |
| `json` | `{{ obj \| json }}` — debugging |
| `keyvalue` | Iterate an object's entries with `*ngFor` |
| **`async`** | **Unwraps an observable or promise** — the most important one |
| `i18nPlural` / `i18nSelect` | Localisation |

**Chaining** — applied left to right:

```html
{{ order.createdAt | date:'short' | uppercase }}
```

**A custom pipe:**

```typescript
@Pipe({ name: 'truncate', standalone: true })
export class TruncatePipe implements PipeTransform {
  transform(value: string, limit = 50, suffix = '…'): string {
    if (!value) return '';
    return value.length <= limit ? value : value.slice(0, limit) + suffix;
  }
}
```

```html
{{ order.notes | truncate:100:'...' }}
```

The interface is a single `transform(value, ...args)` method — the first parameter is the piped value, and the rest come from the colon-separated arguments.

**Pure versus impure pipes** — the most important concept here, and the one interviewers probe:

```typescript
@Pipe({ name: 'filterOrders', pure: false })     // impure: runs on EVERY change detection
export class FilterOrdersPipe implements PipeTransform {
  transform(orders: Order[], status: string): Order[] {
    return orders.filter(o => o.status === status);
  }
}
```

| | **Pure** (default) | **Impure** |
| --- | --- | --- |
| Runs when | The **input reference** changes | On **every change detection cycle** |
| Performance | Cached and cheap | **Potentially very expensive** |
| Detects mutation | **No** — `array.push()` does not trigger it | Yes |
| Examples | `date`, `currency`, `uppercase` | **`async`**, `keyvalue`, `slice` |

A pure pipe only re-runs when its input **reference** changes. That is why mutating an array in place does not update a pipe's output — a genuinely confusing behaviour with a simple explanation:

```typescript
this.orders.push(newOrder);            // a pure pipe on `orders` does NOT re-run
this.orders = [...this.orders, newOrder];   // new reference — it does
```

**The `async` pipe** deserves special mention, because it is the one you should use most:

```typescript
orders$ = this.orderService.getAll();
```

```html
<div *ngFor="let order of orders$ | async">{{ order.id }}</div>
```

It subscribes, unwraps emitted values, and — critically — **unsubscribes automatically when the component is destroyed**. That eliminates the most common Angular memory leak, and it also marks the component for check, which is what makes `OnPush` work naturally with observables.

**The anti-pattern worth warning about — filtering and sorting in a pipe:**

```html
<!-- Angular deliberately provides no built-in filter or orderBy pipe -->
<div *ngFor="let o of orders | filterByStatus:'PENDING' | sortBy:'total'">
```

Angular's team removed these deliberately. The reasons: a pure pipe will not react to array mutation, so it appears broken; making it impure means it runs on **every change detection cycle**, which for a large list is a serious performance problem; and it prevents minification-safe property access. The recommended approach is to filter and sort **in the component**, storing the derived result:

```typescript
get visibleOrders(): Order[] { /* still runs often — better to compute on change */ }

// Best: compute when the inputs change
private recompute() {
  this.visibleOrders = this.orders.filter(...).sort(...);
}
```

Or with signals in modern Angular, a `computed()` which caches correctly:

```typescript
orders = signal<Order[]>([]);
filter = signal('ALL');
visible = computed(() => this.orders().filter(o => this.filter() === 'ALL'
                                              || o.status === this.filter()));
```

**Two other notes:** pipes must be **declared or imported** to be usable (`CommonModule` provides the built-ins; a standalone pipe goes in the component's `imports`), and pipes can be injected with services and used in TypeScript directly by injecting them — which is occasionally useful for reusing formatting logic outside a template.

@@@ ng-15 @@@

With **route guards** — specifically `CanActivate` — plus an HTTP interceptor and, most importantly, server-side enforcement.

**1. The guard.** Modern functional form:

```typescript
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) return true;

  // Remember the target so login can return the user there
  router.navigate(['/login'], { queryParams: { returnUrl: state.url } });
  return false;
};
```

Applied to routes:

```typescript
export const routes: Routes = [
  { path: 'login', component: LoginComponent },

  { path: 'orders', component: OrderListComponent, canActivate: [authGuard] },

  {
    // Guarding a whole subtree with one guard
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [authGuard, roleGuard('ADMIN')],
    canActivateChild: [authGuard],
    children: [
      { path: 'users', component: UserAdminComponent },
      { path: 'settings', component: SettingsComponent }
    ]
  }
];
```

**A role guard using a factory**, which is the clean way to parameterise a guard:

```typescript
export function roleGuard(...roles: string[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    if (roles.some(r => auth.hasRole(r))) return true;

    router.navigate(['/forbidden']);
    return false;
  };
}
```

**Handling asynchronous auth checks** — the case that catches people out. If the auth state is restored from a refresh token on startup, a synchronous check redirects an authenticated user to login on every page refresh. A guard may return an `Observable<boolean>`:

```typescript
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.isReady$.pipe(          // wait for the session restore to finish
    filter(ready => ready),
    take(1),
    map(() => {
      if (auth.isAuthenticated()) return true;
      router.navigate(['/login'], { queryParams: { returnUrl: state.url } });
      return false;
    })
  );
};
```

**Returning the user after login:**

```typescript
export class LoginComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  submit() {
    this.auth.login(this.form.getRawValue()).subscribe(() => {
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';
      this.router.navigateByUrl(returnUrl, { replaceUrl: true });
    });
  }
}
```

**The full set of guards:**

| Guard | Use |
| --- | --- |
| **`CanActivate`** | The auth check — can the user enter this route? |
| **`CanActivateChild`** | Applies to all child routes |
| **`CanDeactivate`** | Can the user **leave**? — unsaved-changes warning |
| **`CanMatch`** | Should this route match at all? — feature flags, or serving different components per role |
| **`Resolve`** | Pre-fetch data before activation |

**`CanDeactivate` for an unsaved form:**

```typescript
export const unsavedChangesGuard: CanDeactivateFn<OrderFormComponent> = component =>
  component.form.pristine || confirm('You have unsaved changes. Leave anyway?');
```

**2. The HTTP interceptor**, which is the necessary companion to the guard — attaching the token and reacting to a 401:

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.getAccessToken();

  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        auth.logout();
        router.navigate(['/login']);
      }
      return throwError(() => error);
    })
  );
};
```

**3. Hiding UI elements** — the same authorisation applied to the template, best done with a directive so it is reusable:

```typescript
@Directive({ selector: '[appHasRole]', standalone: true })
export class HasRoleDirective {
  constructor(
    private templateRef: TemplateRef<unknown>,
    private viewContainer: ViewContainerRef,
    private auth: AuthService
  ) {}

  @Input() set appHasRole(role: string) {
    this.viewContainer.clear();
    if (this.auth.hasRole(role)) this.viewContainer.createEmbeddedView(this.templateRef);
  }
}
```

```html
<button *appHasRole="'ADMIN'" (click)="delete()">Delete order</button>
```

**The security point I would state emphatically**, because it is what a senior interviewer is checking: **route guards are user experience, not security.** They control what the user *sees*; they do nothing to control what the user can *do*. Anyone can open DevTools, edit the bundle, or call the API directly with curl.

So the real protection is server-side:

- **Every endpoint enforces authorisation** — for us, a JWT validated at the API gateway and **again** in each microservice, with `@PreAuthorize` for fine-grained and ownership rules.
- Hiding a Delete button is not access control; the `DELETE` endpoint must reject an unauthorised caller.
- The guard exists so the user gets a helpful redirect instead of a broken page full of 403s.

Stating that unprompted is the difference between an answer that lists Angular APIs and one that demonstrates security judgement.

@@@ ng-16 @@@

**A `BehaviorSubject` is a `Subject` that holds a current value.** Two properties follow from that: it **requires an initial value**, and it **emits its current value immediately to every new subscriber**.

```typescript
const status$ = new BehaviorSubject<string>('IDLE');    // initial value required

status$.subscribe(v => console.log('A:', v));   // A: IDLE  — immediately
status$.next('LOADING');                         // A: LOADING
status$.subscribe(v => console.log('B:', v));   // B: LOADING — gets the CURRENT value
status$.next('DONE');                            // A: DONE, B: DONE

console.log(status$.value);                      // 'DONE' — synchronous access
```

**The comparison with the other subject types:**

| | Initial value | New subscriber receives | Use for |
| --- | --- | --- | --- |
| **`Subject`** | No | **Nothing** — only future emissions | Events, notifications |
| **`BehaviorSubject`** | **Required** | **The current value** | **State** |
| **`ReplaySubject(n)`** | No | The **last n** values | History, recent messages |
| **`AsyncSubject`** | No | Only the **final** value, on complete | A one-off result |

The one-sentence distinction: a plain `Subject` is for **events** (a click happened), a `BehaviorSubject` is for **state** (the current user). If a late subscriber needs to know the value, it must be a `BehaviorSubject`.

**The main use — shared state in a service.** This is the classic Angular state pattern before signals:

```typescript
@Injectable({ providedIn: 'root' })
export class AuthService {

  // private so nothing outside can call next()
  private readonly currentUser = new BehaviorSubject<User | null>(null);

  // exposed as a read-only Observable
  readonly currentUser$ = this.currentUser.asObservable();
  readonly isAuthenticated$ = this.currentUser$.pipe(map(u => u !== null));

  login(credentials: Credentials): Observable<User> {
    return this.http.post<AuthResponse>('/api/auth/login', credentials).pipe(
      tap(res => this.currentUser.next(res.user))
    );
  }

  logout(): void {
    this.currentUser.next(null);
  }

  // Synchronous access, for guards and interceptors
  get user(): User | null { return this.currentUser.value; }
}
```

```html
<!-- Any component, at any time, gets the current user immediately -->
<div *ngIf="auth.currentUser$ | async as user">Welcome, {{ user.name }}</div>
```

**Why the `BehaviorSubject` matters here.** With a plain `Subject`, a component created *after* login would receive nothing until the next `next()` call — so a navigation to a new page would show no user. The `BehaviorSubject` replays the current value, so every subscriber is immediately correct regardless of when it subscribed.

**Other typical uses:**

```typescript
// A global loading indicator
private loading = new BehaviorSubject<boolean>(false);
readonly loading$ = this.loading.asObservable();

// A shopping cart
private items = new BehaviorSubject<CartItem[]>([]);
readonly items$ = this.items.asObservable();
readonly total$ = this.items$.pipe(map(items => items.reduce((t, i) => t + i.price, 0)));

addItem(item: CartItem) {
  this.items.next([...this.items.value, item]);   // immutable update
}

// A filter that drives a data stream
private filter = new BehaviorSubject<string>('ALL');
readonly orders$ = this.filter.pipe(
  switchMap(f => this.http.get<Order[]>('/api/orders', { params: { status: f } })),
  shareReplay(1)
);
```

**The practices worth stating:**

1. **Keep the subject private and expose `asObservable()`.** Otherwise any component can call `next()` and the state has no single owner — the same reasoning as not making a field public in Java.
2. **Update immutably.** `this.items.value.push(x)` mutates the array in place, so a pure pipe or an `OnPush` component will not see a change. Emit a new array.
3. **`.value` is convenient but be careful.** It is genuinely useful in guards and interceptors where you need a synchronous answer. But reaching for `.value` inside a component instead of subscribing usually means you are stepping outside the reactive flow and will end up with stale reads.
4. **`shareReplay(1)` versus `BehaviorSubject`.** Both give late subscribers a value, but `shareReplay` is an operator on an existing stream while a `BehaviorSubject` is a writable state holder. Use `shareReplay` to cache an HTTP result; use a `BehaviorSubject` when you need to push new values.

**The modern alternative — signals.** In current Angular, this pattern is increasingly written with signals, which are simpler for synchronous state:

```typescript
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly userSignal = signal<User | null>(null);
  readonly user = this.userSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.userSignal() !== null);

  login(creds: Credentials) {
    this.http.post<AuthResponse>('/api/auth/login', creds)
      .subscribe(res => this.userSignal.set(res.user));
  }
}
```

```html
<div>Welcome, {{ user()?.name }}</div>          <!-- no async pipe needed -->
```

Signals give the same "always has a current value" behaviour with synchronous reads, no subscription management, and fine-grained change detection. `BehaviorSubject` remains the right tool when you need RxJS operators over the stream — debouncing, switching to HTTP calls, combining streams. Knowing both, and when each fits, is the current answer.

@@@ ng-17 @@@

Six mechanisms, and the right one depends on the relationship between the components.

```mermaid
flowchart TD
  P["Parent"] -->|"1 @Input()  — data down"| C["Child"]
  C -->|"2 @Output() EventEmitter — events up"| P
  P -->|"3 @ViewChild — direct access"| C
  S1["Sibling A"] -->|"4 shared service + BehaviorSubject"| Svc["Service"]
  Svc --> S2["Sibling B"]
  R["Route"] -->|"5 route params / state"| Any["Any component"]
  P -->|"6 ng-content / template context"| C
```

**1. Parent → child: `@Input()`**

```typescript
@Component({ selector: 'app-order-card', template: `<h3>{{ order.id }}</h3>` })
export class OrderCardComponent {
  @Input({ required: true }) order!: Order;        // required inputs, Angular 16+
  @Input() editable = false;
  @Input({ transform: numberAttribute }) index = 0;

  // A setter input, when you need to react to a change
  @Input() set status(value: OrderStatus) { this.updateBadge(value); }
}
```

```html
<app-order-card [order]="selectedOrder" [editable]="canEdit" index="3" />
```

**2. Child → parent: `@Output()` with an `EventEmitter`**

```typescript
export class OrderCardComponent {
  @Output() selected = new EventEmitter<number>();
  @Output() deleted = new EventEmitter<Order>();

  select() { this.selected.emit(this.order.id); }
}
```

```html
<app-order-card (selected)="onSelect($event)" (deleted)="onDelete($event)" />
```

`$event` carries whatever was emitted. This is the standard, loosely coupled way for a child to report upward — the child does not know or care what the parent does with it.

**3. Parent → child, direct access: `@ViewChild`**

```typescript
export class OrderPageComponent implements AfterViewInit {
  @ViewChild(OrderCardComponent) card!: OrderCardComponent;
  @ViewChild('searchInput') searchInput!: ElementRef<HTMLInputElement>;

  ngAfterViewInit(): void {
    this.card.refresh();                       // call a child method directly
    this.searchInput.nativeElement.focus();
  }
}
```

Note it must be `ngAfterViewInit`, not `ngOnInit` — the view does not exist yet in `ngOnInit`, which is a common source of `undefined` errors. `@ViewChildren` returns a `QueryList` for multiple matches, and `@ContentChild` queries projected content instead of the component's own view. This is a tighter coupling than inputs and outputs, so I would use it for imperative actions (focus, scroll, play) rather than for data flow.

**4. Unrelated components: a shared service with a `BehaviorSubject`** — the most important mechanism, because siblings and distant components have no other route:

```typescript
@Injectable({ providedIn: 'root' })
export class OrderStateService {
  private readonly selected = new BehaviorSubject<Order | null>(null);
  readonly selected$ = this.selected.asObservable();

  select(order: Order): void { this.selected.next(order); }
}
```

```typescript
// Component A writes
export class OrderListComponent {
  constructor(private state: OrderStateService) {}
  onClick(order: Order) { this.state.select(order); }
}

// Component B reads — anywhere in the tree, no props involved
export class OrderDetailComponent {
  order$ = inject(OrderStateService).selected$;
}
```

```html
<div *ngIf="order$ | async as order">{{ order.id }}</div>
```

The `BehaviorSubject` is what makes this work reliably: a component created after the value was set still receives the current value immediately.

**5. Via the router** — parameters, query parameters, or navigation state:

```typescript
this.router.navigate(['/orders', order.id], { queryParams: { tab: 'items' } });
this.router.navigate(['/orders'], { state: { fromDashboard: true } });   // not in the URL
```

```typescript
// Reading — the observable form, because the component is reused across param changes
this.route.paramMap.pipe(
  map(p => Number(p.get('id'))),
  switchMap(id => this.service.getById(id))
).subscribe(order => this.order = order);
```

**6. Content projection** — passing template content rather than data:

```typescript
@Component({
  selector: 'app-card',
  template: `<div class="card"><h3><ng-content select="[title]"></ng-content></h3>
             <ng-content></ng-content></div>`
})
export class CardComponent {}
```

```html
<app-card><span title>Order 42</span><app-order-detail [order]="order" /></app-card>
```

**How I would choose:**

| Relationship | Mechanism |
| --- | --- |
| Parent → child | **`@Input()`** |
| Child → parent | **`@Output()`** |
| Parent needs to call a child method | `@ViewChild` |
| Siblings, or distant components | **A shared service with `BehaviorSubject`** |
| Across a navigation | Route params, query params, or router state |
| Complex app-wide state with many interactions | **NgRx** (or a service with signals) |

**Two things worth adding:** `@Input`/`@Output` should be preferred whenever the relationship is direct, because it keeps components reusable and the data flow visible; and for deeply nested trees, a shared service is better than threading inputs through five intermediate components that do not use them — Angular's DI makes this much less painful than React's prop drilling, because any component can simply inject the service.

The modern refinement is **signals** in the service instead of a `BehaviorSubject`, plus **`model()`** for two-way bindable inputs — the same patterns with synchronous reads and no subscription management.

@@@ ng-18 @@@

Three levels: the `catchError` operator, the `subscribe` error callback, and a global `ErrorHandler`.

**1. `catchError` — the main tool.** It intercepts an error in the stream and must return a **replacement observable**, which determines what happens next:

```typescript
getOrders(): Observable<Order[]> {
  return this.http.get<Order[]>('/api/orders').pipe(
    catchError((error: HttpErrorResponse) => {
      console.error('Failed to load orders', error);
      return of([]);                 // RECOVER: emit a fallback, the stream completes normally
    })
  );
}
```

```typescript
// Or rethrow, so the caller decides
catchError((error: HttpErrorResponse) => {
  this.logger.error(error);
  return throwError(() => new AppError(this.messageFor(error)));   // PROPAGATE
})
```

That choice is the key decision: `of(fallback)` **recovers** and the subscriber's `next` runs; `throwError` **propagates** and the subscriber's `error` runs. `EMPTY` completes with no emission at all.

**2. The `subscribe` error callback** — the last line of defence:

```typescript
this.service.getOrders().subscribe({
  next: orders => this.orders = orders,
  error: err => { this.error = err.message; this.loading = false; },
  complete: () => this.loading = false
});
```

Note that `error` and `complete` are **mutually exclusive** — an errored observable never completes, so cleanup belongs in `finalize` rather than `complete` if it must always run:

```typescript
.pipe(finalize(() => this.loading = false))     // runs on success, error and unsubscribe
```

**3. The critical behaviour to understand: an error terminates the stream.** This is the point most candidates miss:

```typescript
// A search box: if one request errors, the stream DIES and no further keystrokes work
this.searchControl.valueChanges.pipe(
  switchMap(term => this.service.search(term)),      // an error here kills everything
  catchError(() => of([]))                            // WRONG PLACE — catches once, then dead
).subscribe(...);

// Correct: catch INSIDE switchMap, so only the inner request fails
this.searchControl.valueChanges.pipe(
  switchMap(term => this.service.search(term).pipe(
    catchError(() => of([]))                          // the outer stream survives
  ))
).subscribe(...);
```

The placement of `catchError` relative to the flattening operator determines whether a single failure is recoverable or fatal to the whole subscription. That is a genuinely important and commonly misunderstood detail.

**4. Retrying**, for transient failures:

```typescript
this.http.get<Order[]>('/api/orders').pipe(
  retry({ count: 3, delay: 1000 }),                   // simple fixed delay

  // Or exponential backoff with a condition
  retry({
    count: 3,
    delay: (error, retryCount) => {
      if (error.status < 500) throw error;             // do not retry client errors
      return timer(Math.pow(2, retryCount) * 500);
    }
  }),
  catchError(() => of([]))
);
```

**5. `timeout`**, which converts a hang into an error you can handle:

```typescript
this.http.get('/api/slow').pipe(
  timeout(5000),
  catchError(err => err instanceof TimeoutError
    ? throwError(() => new Error('The request took too long'))
    : throwError(() => err))
);
```

**6. Centralised handling in an HTTP interceptor**, which is where most HTTP error handling should live so it is not duplicated in every service:

```typescript
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 0)        toast.error('Network error — check your connection');
      else if (error.status === 401) router.navigate(['/login']);
      else if (error.status === 403) toast.error('You do not have permission');
      else if (error.status >= 500)  toast.error('Server error — please try again');
      else                          toast.error(error.error?.message ?? 'Request failed');

      return throwError(() => error);
    })
  );
};
```

The `status === 0` case is worth knowing: it means a **network or CORS failure** rather than an HTTP error, which needs a different message.

**7. A global `ErrorHandler`** for anything that escapes:

```typescript
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    console.error(error);
    // report to Sentry / CloudWatch
  }
}

providers: [{ provide: ErrorHandler, useClass: GlobalErrorHandler }]
```

**The operators worth naming as a summary:**

| Operator | Behaviour |
| --- | --- |
| **`catchError`** | Intercept and return a replacement observable |
| **`retry`** | Resubscribe on error, with count and delay |
| **`throwError`** | Create an errored observable |
| **`of` / `EMPTY`** | Recover with a fallback value / with nothing |
| **`finalize`** | Cleanup on any termination — success, error or unsubscribe |
| **`timeout`** | Error if nothing emits in time |
| `tap({ error })` | Side effect on error **without** handling it |

**The pattern I would describe as our approach:** a `catchError` in the HTTP interceptor for cross-cutting concerns (401 handling, network errors, user-facing toasts), `catchError` inside services to translate HTTP errors into domain errors, `catchError` inside `switchMap` so a long-lived stream survives an individual failure, `finalize` for loading flags, and a global `ErrorHandler` reporting anything unexpected to the monitoring system.

@@@ ng-19 @@@

**Jasmine** is the default **testing framework** (assertions, spies, structure) and **Karma** was the default **test runner** (launching browsers, executing tests, reporting).

The distinction matters and is what the question is checking:

| | Role |
| --- | --- |
| **Jasmine** | The framework — `describe`, `it`, `expect`, `beforeEach`, and spies |
| **Karma** | The runner — starts a real browser, loads the tests, collects results |
| **`TestBed`** | Angular's own utility for configuring a testing module and creating components |
| **Protractor** | The old end-to-end tool — **deprecated and removed** |

**Important current context:** **Karma is deprecated.** The Angular CLI now scaffolds new projects with **Vitest** (or Jest in some setups), and **Protractor** has been removed in favour of **Cypress** or **Playwright** for end-to-end testing. Saying "Jasmine and Karma" is correct for existing projects; adding that Karma is deprecated and being replaced shows current knowledge.

**A component test with `TestBed`:**

```typescript
describe('OrderListComponent', () => {
  let component: OrderListComponent;
  let fixture: ComponentFixture<OrderListComponent>;
  let orderService: jasmine.SpyObj<OrderService>;

  beforeEach(async () => {
    orderService = jasmine.createSpyObj('OrderService', ['getAll', 'delete']);

    await TestBed.configureTestingModule({
      imports: [OrderListComponent],                  // standalone component
      providers: [
        { provide: OrderService, useValue: orderService }    // DI makes mocking trivial
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(OrderListComponent);
    component = fixture.componentInstance;
  });

  it('renders the orders returned by the service', () => {
    orderService.getAll.and.returnValue(of([{ id: 1, total: 100 } as Order]));

    fixture.detectChanges();                          // triggers change detection

    const rows = fixture.nativeElement.querySelectorAll('.order-row');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('100');
  });

  it('shows an error message when loading fails', () => {
    orderService.getAll.and.returnValue(throwError(() => new Error('boom')));

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.error')).toBeTruthy();
  });
});
```

`fixture.detectChanges()` is the piece that catches people out: Angular does not run change detection automatically in tests, so without it the template never reflects the component state and assertions fail confusingly.

**Testing HTTP with `HttpTestingController`** — the proper way, rather than mocking `HttpClient`:

```typescript
describe('OrderService', () => {
  let service: OrderService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [OrderService, provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(OrderService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());        // fails the test on unexpected requests

  it('requests orders from the correct URL', () => {
    service.getAll().subscribe(orders => expect(orders.length).toBe(2));

    const req = httpMock.expectOne('/api/orders');
    expect(req.request.method).toBe('GET');
    req.flush([{ id: 1 }, { id: 2 }]);       // supply the mock response
  });

  it('surfaces a server error', () => {
    service.getAll().subscribe({ error: e => expect(e).toBeTruthy() });
    httpMock.expectOne('/api/orders').flush('fail', { status: 500, statusText: 'Error' });
  });
});
```

**Asynchronous testing** — three utilities worth naming:

```typescript
// fakeAsync + tick: control virtual time synchronously
it('debounces the search', fakeAsync(() => {
  component.searchControl.setValue('abc');
  tick(299);
  expect(service.search).not.toHaveBeenCalled();
  tick(1);
  expect(service.search).toHaveBeenCalledWith('abc');
}));

// waitForAsync + whenStable, for real promises
it('loads data', waitForAsync(async () => {
  fixture.detectChanges();
  await fixture.whenStable();
  expect(component.orders.length).toBe(2);
}));
```

**Jasmine spies**, since they are the framework's distinctive feature:

```typescript
spyOn(service, 'getAll').and.returnValue(of([]));
spyOn(service, 'delete').and.callThrough();
spyOn(router, 'navigate');

expect(service.getAll).toHaveBeenCalled();
expect(router.navigate).toHaveBeenCalledWith(['/orders', 42]);
expect(service.delete).toHaveBeenCalledTimes(1);
```

**The commands and the wider picture:**

```bash
ng test                      # unit tests, watch mode
ng test --code-coverage      # coverage report
ng e2e                       # end-to-end
```

| Layer | Tool |
| --- | --- |
| Unit and component | **Jasmine** + Karma (legacy) or **Vitest**/Jest (current) |
| Angular test utilities | **`TestBed`**, `ComponentFixture`, `HttpTestingController` |
| Component harnesses | Angular Material's `TestbedHarnessEnvironment` |
| End-to-end | **Cypress** or **Playwright** (Protractor is removed) |

**What I would say about practice:** dependency injection is what makes Angular genuinely testable — replacing a real service with a spy is a one-line provider override, which is much easier than intercepting a constructor call. The habits that matter are testing behaviour through the rendered template rather than internal fields, using `HttpTestingController` rather than mocking `HttpClient` by hand, calling `httpMock.verify()` so unexpected requests fail the test, and keeping components thin so most logic is testable in a plain service test with no `TestBed` at all.

@@@ ng-20 @@@

**Property binding sets a DOM property (or a directive input) from a component expression**, using square brackets: `[property]="expression"`. Data flows **one way, from the component into the template**.

```html
<img [src]="order.imageUrl">
<button [disabled]="form.invalid">Submit</button>
<app-order-card [order]="selectedOrder" [editable]="canEdit"></app-order-card>
<div [class.urgent]="order.urgent" [style.color]="order.paid ? 'green' : 'red'"></div>
```

**The four binding syntaxes**, which is the framing that makes this clear:

| Syntax | Direction | Purpose |
| --- | --- | --- |
| `{{ expression }}` | Component → view | **Interpolation** — text content |
| `[property]="expr"` | Component → view | **Property binding** |
| `(event)="handler()"` | View → component | **Event binding** |
| `[(ngModel)]="prop"` | **Both** | **Two-way** — `[( )]`, the "banana in a box" |

**The critical distinction: properties versus attributes.** Property binding sets the **DOM property**, not the HTML attribute. This is the detail interviewers probe:

```html
<!-- Property binding: sets the element's `value` PROPERTY, evaluating the expression -->
<input [value]="order.name">

<!-- No brackets: sets the ATTRIBUTE to the literal string "order.name" -->
<input value="order.name">
```

HTML attributes are the **initial** values from the markup; DOM properties are the element's **current** state. Once a page is live, they can diverge — typing in an input changes the `value` property while the `value` attribute still holds the original. Angular binds to the property, which is why it reflects the live state.

**Interpolation is property binding underneath.** These are equivalent:

```html
<p>{{ order.name }}</p>
<p [textContent]="order.name"></p>
```

Interpolation also stringifies the result, so it is right for text and property binding is right for non-string values — booleans, objects, arrays:

```html
<!-- WRONG: passes the string "false", which is truthy -->
<app-child disabled="{{ false }}"></app-child>

<!-- RIGHT: passes the boolean -->
<app-child [disabled]="false"></app-child>
```

**Attribute binding with `attr.`**, needed when there is no corresponding DOM property — ARIA attributes, `colspan`, SVG attributes:

```html
<td [attr.colspan]="span">…</td>
<button [attr.aria-label]="'Delete order ' + order.id">×</button>
```

Using `[colspan]` fails with "Can't bind to 'colspan' since it isn't a known property of 'td'", because `colspan` is an attribute only. That error message is a good thing to be able to explain.

**Class and style binding**, which are special forms:

```html
<div [class.active]="isActive"></div>                    <!-- one class, conditional -->
<div [class]="cssClasses"></div>                          <!-- a string or object -->
<div [ngClass]="{ active: isActive, urgent: order.urgent }"></div>

<div [style.width.px]="width"></div>                     <!-- with a unit -->
<div [ngStyle]="{ color: colour, 'font-weight': weight }"></div>
```

**Property binding into components — this is how `@Input()` works.** `[order]="selectedOrder"` sets the child's `@Input() order`. So property binding is not only a DOM feature; it is the primary parent-to-child data mechanism.

**Two-way binding** decomposed, which is worth showing because it demystifies the syntax:

```html
<!-- What you write -->
<input [(ngModel)]="order.name">

<!-- Exactly equivalent to -->
<input [ngModel]="order.name" (ngModelChange)="order.name = $event">
```

`[(x)]` is sugar for `[x]` plus `(xChange)`. That convention means you can make **your own** two-way bindable property:

```typescript
@Input() quantity = 1;
@Output() quantityChange = new EventEmitter<number>();
```

```html
<app-counter [(quantity)]="order.quantity"></app-counter>
```

In modern Angular, `model()` does this in one line:

```typescript
quantity = model<number>(1);      // creates both the input and the change output
```

**The safety points worth mentioning:**

- **Angular sanitises bound values** for security-sensitive properties — `[innerHTML]` is stripped of scripts, and unsafe URLs in `[src]` and `[href]` are neutralised. Bypassing that requires `DomSanitizer` explicitly, which is deliberately awkward because it is a real XSS risk.
- **Template expressions should be simple and side-effect free**, because they run on **every change detection cycle**. Calling a method in a binding — `[total]="calculateTotal()"` — means recalculating many times a second. Precompute the value, or use a `computed()` signal.

@@@ ng-21 @@@

Create a class, decorate it with `@Directive`, and give it an **attribute selector** in square brackets so it can be applied to any element.

**An attribute directive** — the common case:

```typescript
@Directive({
  selector: '[appHighlight]',        // an ATTRIBUTE selector, so it applies to any element
  standalone: true
})
export class HighlightDirective {

  @Input() appHighlight = '#ffff99';         // config via the directive's own name
  @Input() appHighlightDelay = 0;

  // @HostBinding binds to a property of the HOST element
  @HostBinding('style.backgroundColor') background = '';
  @HostBinding('class.highlighted') isHighlighted = false;

  // @HostListener subscribes to an event on the HOST element
  @HostListener('mouseenter') onEnter(): void {
    this.background = this.appHighlight;
    this.isHighlighted = true;
  }

  @HostListener('mouseleave') onLeave(): void {
    this.background = '';
    this.isHighlighted = false;
  }
}
```

```html
<!-- Works on any element, which is the whole point of a directive -->
<p appHighlight>Default yellow</p>
<div [appHighlight]="'lightblue'">Custom colour</div>
<app-order-card appHighlight [order]="order"></app-order-card>
```

**The two decorators that define a directive's interaction with its host:**

| Decorator | Purpose |
| --- | --- |
| **`@HostBinding('prop')`** | Bind a directive field to a **property, class or style** of the host element |
| **`@HostListener('event', ['$event'])`** | Handle an **event** on the host element |

Using these is preferable to touching `ElementRef.nativeElement` directly, because they are declarative and work with change detection.

**When you do need DOM manipulation, prefer `Renderer2`:**

```typescript
@Directive({ selector: '[appTooltip]', standalone: true })
export class TooltipDirective implements OnDestroy {
  @Input() appTooltip = '';
  private tooltip?: HTMLElement;

  constructor(private el: ElementRef<HTMLElement>, private renderer: Renderer2) {}

  @HostListener('mouseenter') show(): void {
    this.tooltip = this.renderer.createElement('div');
    this.renderer.addClass(this.tooltip, 'tooltip');
    this.renderer.appendChild(this.tooltip, this.renderer.createText(this.appTooltip));
    this.renderer.appendChild(document.body, this.tooltip);
  }

  @HostListener('mouseleave') hide(): void {
    if (this.tooltip) { this.renderer.removeChild(document.body, this.tooltip); this.tooltip = undefined; }
  }

  ngOnDestroy(): void { this.hide(); }        // essential — clean up detached DOM
}
```

`Renderer2` is the right choice because it keeps the code working under **server-side rendering** and in web workers, where `document` does not exist. Direct `nativeElement` access is also a mild XSS risk if you build markup from user input.

**A structural directive** — the two injections that define one:

```typescript
@Directive({ selector: '[appHasRole]', standalone: true })
export class HasRoleDirective {

  constructor(
    private templateRef: TemplateRef<unknown>,      // the content to render
    private viewContainer: ViewContainerRef,        // where to render it
    private auth: AuthService
  ) {}

  @Input() set appHasRole(role: string) {
    this.viewContainer.clear();
    if (this.auth.hasRole(role)) {
      this.viewContainer.createEmbeddedView(this.templateRef);
    }
  }
}
```

```html
<button *appHasRole="'ADMIN'" (click)="delete()">Delete order</button>
```

The `*` desugars to an `<ng-template>` wrapper, which is why `TemplateRef` is injectable here — and why an attribute directive, which has no template, cannot inject it.

**Registration.** Standalone directives go in the consuming component's `imports`; in a module-based application they are `declarations` in a module and `exports` if other modules need them:

```typescript
// Standalone
@Component({ standalone: true, imports: [HighlightDirective], template: `...` })

// Module-based
@NgModule({ declarations: [HighlightDirective], exports: [HighlightDirective] })
```

**Directives I have found genuinely useful** — worth naming, because it shows you use directives for the right reasons rather than reaching for a component:

```typescript
// Autofocus an input
@Directive({ selector: '[appAutofocus]', standalone: true })
export class AutofocusDirective implements AfterViewInit {
  constructor(private el: ElementRef<HTMLElement>) {}
  ngAfterViewInit() { this.el.nativeElement.focus(); }
}

// Restrict typing to digits
@Directive({ selector: '[appDigitsOnly]', standalone: true })
export class DigitsOnlyDirective {
  @HostListener('keypress', ['$event']) onKeypress(e: KeyboardEvent) {
    if (!/\d/.test(e.key)) e.preventDefault();
  }
}

// Debounce a click, to stop double submission
@Directive({ selector: '[appDebounceClick]', standalone: true })
export class DebounceClickDirective implements OnInit, OnDestroy {
  @Input() debounceTime = 500;
  @Output() debounceClick = new EventEmitter<void>();
  private clicks = new Subject<void>();
  private sub?: Subscription;

  @HostListener('click', ['$event']) onClick(e: Event) {
    e.preventDefault(); e.stopPropagation(); this.clicks.next();
  }

  ngOnInit() { this.sub = this.clicks.pipe(debounceTime(this.debounceTime))
                                     .subscribe(() => this.debounceClick.emit()); }
  ngOnDestroy() { this.sub?.unsubscribe(); }
}
```

Others: click-outside detection for dropdowns, lazy image loading with `IntersectionObserver`, and copy-to-clipboard.

**Three practices worth stating:** always **prefix** your selectors (`appHighlight`, not `highlight`) to avoid clashing with future HTML attributes or third-party libraries; directives have the **full lifecycle** (`ngOnInit`, `ngOnChanges`, `ngOnDestroy`), and `ngOnDestroy` matters because directives commonly attach listeners or create DOM; and choose a directive over a component when the behaviour should be applicable to **many different element types** — if it needs its own markup, it is a component.

@@@ ng-22 @@@

The order the CLI's build pipeline follows, from configuration to a runnable bundle.

```mermaid
flowchart TD
  A["angular.json — build configuration"] --> B["tsconfig.json — compiler options"]
  B --> C["main.ts — the entry point declared in angular.json"]
  C --> D["polyfills — loaded first, before application code"]
  D --> E["The TypeScript + Ivy compiler walks the import graph from main.ts"]
  E --> F["AOT: templates and decorators compiled to JS render instructions"]
  F --> G["Bundling: tree-shaking, minification, code splitting per lazy route"]
  G --> H["index.html gets script tags injected: polyfills, main, per-route chunks"]
  H --> I["Runtime: polyfills → main.ts → bootstrapApplication → root component"]
```

**1. `angular.json`** is read first. It defines the entry point, the output path, the assets, the styles, and the budgets:

```json
{
  "architect": {
    "build": {
      "options": {
        "browser": "src/main.ts",
        "index": "src/index.html",
        "polyfills": ["zone.js"],
        "tsConfig": "tsconfig.app.json",
        "styles": ["src/styles.scss"]
      }
    }
  }
}
```

**2. `tsconfig.json`** supplies the TypeScript and Angular compiler options — target, module system, strictness, path aliases, and the `angularCompilerOptions` such as `strictTemplates`.

**3. Polyfills load before application code**, because they patch the environment the application assumes. `zone.js` is the important one — it must monkey-patch the async APIs before Angular runs.

**4. `main.ts` is the root of the import graph.** The compiler does not compile files in "folder order"; it follows imports transitively from `main.ts`. Anything not reachable from `main.ts` is not in the bundle at all — which is why an unused component is silently dropped.

**5. AOT compilation.** The **Ivy** compiler transforms each component's template into JavaScript instructions and each decorator into static class fields, at **build time**:

```typescript
// You write
@Component({ template: `<p>{{ name }}</p>` })
export class HelloComponent { name = 'World'; }

// Ivy emits, roughly
export class HelloComponent {
  static ɵcmp = ɵɵdefineComponent({
    type: HelloComponent,
    template: function (rf, ctx) {
      if (rf & 1) { ɵɵelementStart(0, 'p'); ɵɵtext(1); ɵɵelementEnd(); }
      if (rf & 2) { ɵɵadvance(1); ɵɵtextInterpolate(ctx.name); }
    }
  });
}
```

The consequences of AOT are worth stating, since this is the substance of the question: **template errors become build errors** rather than runtime errors, the **compiler is not shipped** to the browser (a smaller bundle), startup is faster because there is nothing to compile at runtime, and templates cannot be manipulated dynamically.

**6. Bundling.** Tree-shaking removes unreachable code — which is why `providedIn: 'root'` services can be dropped if unused, and module `providers` cannot. Lazy routes become **separate chunks**:

```typescript
{ path: 'reports', loadChildren: () => import('./reports/reports.routes').then(m => m.ROUTES) }
```

That dynamic `import()` is the signal to the bundler to split. Then minification, and hashed filenames for cache busting.

**7. `index.html` is generated** with the script tags injected in dependency order: polyfills, then the runtime, then main.

**8. At runtime**, the order is: polyfills execute → `main.ts` runs → `bootstrapApplication` creates the platform and root injector → the root component is instantiated → the component tree is built → the first change detection pass → DOM rendered.

**AOT versus JIT**, which is the natural follow-up:

| | **AOT** (default) | **JIT** |
| --- | --- | --- |
| When templates compile | **Build time** | **In the browser, at runtime** |
| Bundle | Smaller — no compiler | Larger |
| Startup | Faster | Slower |
| Template errors | **Caught at build** | At runtime |
| Used for | **Production and development** | Effectively obsolete |

Worth noting: since Angular 9 with Ivy, **AOT is the default for `ng serve` too**, not just production builds — which is a change from the older AngularJS-era answer that "development uses JIT".

**What the build reads, in one sentence:** `angular.json` → `tsconfig.json` → polyfills → `main.ts`, and from `main.ts` the compiler follows the import graph, compiling templates ahead of time and splitting lazy routes into separate chunks.

@@@ ng-23 @@@

**`polyfills.ts` loaded code that fills gaps between what the application needs and what the target browsers provide.** A polyfill implements a missing standard feature so your code can use it unconditionally.

```typescript
// A traditional polyfills.ts
import 'zone.js';                                  // REQUIRED by Angular
// Optional, for older browsers:
// import 'core-js/es/array/includes';
// import 'core-js/es/promise';
// import 'web-animations-js';
```

**Two distinct kinds of content, and conflating them is the common mistake:**

**1. `zone.js` — not really a polyfill, and mandatory.** Zone.js **monkey-patches the browser's asynchronous APIs**: `setTimeout`, `setInterval`, `addEventListener`, `Promise`, `XMLHttpRequest`, `requestAnimationFrame`. That patching is how Angular knows an async operation completed and change detection should run:

```typescript
// Because zone.js patched setTimeout, Angular knows to run change detection
// after this callback — which is why the template updates without you doing anything
setTimeout(() => { this.message = 'Updated'; }, 1000);
```

Without zone.js, nothing in the template would update unless you called `ChangeDetectorRef.detectChanges()` manually. So it is the foundation of Angular's automatic change detection, and it happens to live in `polyfills.ts` because it must load **before** application code.

**2. Genuine browser polyfills** — `core-js` shims for `Array.prototype.includes`, `Object.entries`, `Promise`, `Intl`, and so on, for older browsers.

**Why the file barely matters now**, which is the current-knowledge part of the answer:

- **IE11 support was dropped in Angular 13**, and with it the large majority of the polyfill entries that used to be needed. Modern evergreen browsers implement ES2015+ natively.
- **Angular 15+ removed the `polyfills.ts` file** from new projects. Polyfills are now declared as an **array in `angular.json`**:

```json
"polyfills": ["zone.js"],
"polyfills": ["zone.js", "zone.js/testing"]      // for the test target
```

So the honest answer today is: the file's historical purpose was browser compatibility shims plus loading zone.js; new projects have no such file, and the only entry that remains in practice is `zone.js`.

**When you still add a polyfill:** a specific API not universally available — `ResizeObserver` on older Safari, `IntersectionObserver`, `structuredClone`, or `Intl.RelativeTimeFormat`. And `zone.js/testing` for the test build.

**The forward-looking point worth volunteering: Angular is moving away from zone.js entirely.** With **signals** and `provideExperimentalZonelessChangeDetection()`, change detection is driven by signal reads rather than by intercepting async APIs:

```typescript
bootstrapApplication(AppComponent, {
  providers: [provideExperimentalZonelessChangeDetection()]
});
```

The benefits are a smaller bundle (zone.js is roughly 35 KB), no monkey-patching of native APIs (which improves debuggability and stack traces), better interoperability with third-party libraries, and fine-grained updates rather than checking the whole component tree. In a zoneless application, `polyfills` can be an empty array.

**One related detail worth mentioning:** `NgZone.runOutsideAngular()` is the escape hatch for when zone.js's automatic change detection is a performance problem — a high-frequency `mousemove` or an animation loop triggers change detection on every event, so you run it outside the zone and re-enter with `ngZone.run()` only when you actually need the UI updated:

```typescript
this.ngZone.runOutsideAngular(() => {
  window.addEventListener('mousemove', this.onMove);      // no change detection per event
});
```

That is the practical consequence of understanding what zone.js does, and it is a good thing to be able to explain.

@@@ ng-24 @@@

**A `Subject` is both an Observable and an Observer.** It can be subscribed to like an observable, and you can push values into it with `next()` like an observer. That dual nature is what makes it a **multicast** bridge between imperative code and reactive streams.

```typescript
const subject = new Subject<string>();

subject.subscribe(v => console.log('A:', v));   // it acts as an Observable
subject.subscribe(v => console.log('B:', v));

subject.next('hello');       // it acts as an Observer — A: hello, B: hello
subject.next('world');       // A: world, B: world
subject.complete();
```

**Unicast versus multicast** — the fundamental distinction from a plain observable:

```typescript
// A plain (cold) Observable is UNICAST: each subscriber runs the producer independently
const cold$ = new Observable(sub => { console.log('producer ran'); sub.next(Math.random()); });
cold$.subscribe(console.log);    // 'producer ran', 0.123
cold$.subscribe(console.log);    // 'producer ran' AGAIN, 0.789 — a different value

// A Subject is MULTICAST (hot): one producer, all subscribers share the same emissions
const hot$ = new Subject<number>();
hot$.subscribe(console.log);
hot$.subscribe(console.log);
hot$.next(Math.random());        // both receive the SAME value
```

A `Subject` keeps a **list of subscribers** and pushes each value to all of them. That is the mechanism, and it is why a `Subject` is the standard tool for sharing a single source with many consumers.

**The critical limitation: it has no memory.** A subscriber that arrives after a `next()` gets nothing — only future emissions:

```typescript
const subject = new Subject<string>();
subject.next('early');
subject.subscribe(v => console.log(v));    // receives NOTHING — 'early' is gone
subject.next('late');                       // 'late'
```

That single behaviour determines when a plain `Subject` is the wrong choice, and it is why the variants exist.

**The four subject types:**

| | Initial value | New subscriber gets | Models |
| --- | --- | --- | --- |
| **`Subject`** | No | **Nothing** — future values only | **Events** |
| **`BehaviorSubject`** | **Required** | The **current** value | **State** |
| **`ReplaySubject(n)`** | No | The **last n** values | History |
| **`AsyncSubject`** | No | Only the **last** value, on `complete()` | A single result |

The rule of thumb: **`Subject` for events, `BehaviorSubject` for state.** "A save button was clicked" is an event — a late subscriber does not care about a click that already happened. "The current user" is state — every subscriber needs it immediately.

**Where a plain `Subject` is the right tool:**

**1. The unsubscribe pattern**, the most common use in Angular codebases:

```typescript
export class OrderListComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.service.getOrders().pipe(takeUntil(this.destroy$)).subscribe(...);
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe(...);
  }

  ngOnDestroy(): void {
    this.destroy$.next();        // signals every takeUntil at once
    this.destroy$.complete();
  }
}
```

**2. Bridging imperative events into a reactive pipeline** — the search box:

```typescript
private readonly search$ = new Subject<string>();

onKeyup(term: string): void { this.search$.next(term); }   // imperative in

ngOnInit(): void {
  this.results$ = this.search$.pipe(          // reactive out
    debounceTime(300),
    distinctUntilChanged(),
    switchMap(term => this.service.search(term))
  );
}
```

**3. A notification or toast bus**, where a message that already fired should not replay:

```typescript
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly messages = new Subject<Toast>();
  readonly messages$ = this.messages.asObservable();

  show(message: string, type: ToastType = 'info'): void {
    this.messages.next({ message, type });
  }
}
```

**4. `EventEmitter` is a `Subject`.** Angular's `@Output() clicked = new EventEmitter<T>()` extends `Subject` — `emit()` is `next()`. Worth knowing, though `EventEmitter` should only be used for `@Output`, not as a general-purpose subject.

**The practices worth stating:**

1. **Keep the subject private, expose `asObservable()`.** Otherwise any consumer can call `next()` and there is no single owner of the stream — the same encapsulation reasoning as a private field with a getter.
2. **Complete your subjects** in `ngOnDestroy`, so subscribers terminate and nothing is retained.
3. **An error kills the subject permanently.** After `subject.error(e)`, it will never emit again and new subscribers immediately receive the error. This is a real trap when a subject drives a long-lived stream — catch errors in the inner observable rather than letting them reach the subject.
4. **Do not reach for a subject when an operator will do.** If you find yourself subscribing to one observable and calling `next()` on a subject, you probably want `map`, `switchMap` or `shareReplay` instead. Manual subject plumbing is the most common sign of fighting RxJS rather than using it.

@@@ ng-25 @@@

Which mechanism you use depends on what the source of the values is.

**1. `Subject` or `BehaviorSubject` — the general answer:**

```typescript
const events$ = new Subject<string>();
events$.next('value');            // emit
events$.error(new Error('boom')); // emit an error — TERMINAL
events$.complete();               // complete — TERMINAL

const state$ = new BehaviorSubject<number>(0);
state$.next(1);
console.log(state$.value);        // synchronous read of the current value
```

The three methods are the whole Observer interface: **`next()`** emits a value, **`error()`** terminates with a failure, **`complete()`** terminates successfully. `error` and `complete` are mutually exclusive and both final — nothing is emitted afterwards.

**2. The `new Observable()` constructor**, when you are wrapping a non-RxJS source:

```typescript
const ticker$ = new Observable<number>(subscriber => {
  let count = 0;
  const id = setInterval(() => {
    subscriber.next(count++);
    if (count > 5) subscriber.complete();
  }, 1000);

  // The teardown function — runs on unsubscribe, complete or error.
  // Forgetting this is a memory leak.
  return () => clearInterval(id);
});
```

The subscriber function runs **per subscription**, which is what makes this cold and unicast. The returned teardown is the important detail — it is how cancellation actually works.

Wrapping a callback API:

```typescript
const position$ = new Observable<GeolocationPosition>(sub => {
  const id = navigator.geolocation.watchPosition(
    pos => sub.next(pos),
    err => sub.error(err)
  );
  return () => navigator.geolocation.clearWatch(id);
});
```

**3. Creation operators — usually a better choice than the constructor:**

```typescript
of(1, 2, 3)                            // emit the given values, then complete
from([1, 2, 3])                        // from an array, promise, iterable or string
from(fetch('/api/orders'))             // from a promise
interval(1000)                         // 0, 1, 2, … every second, forever
timer(2000, 500)                       // wait 2s, then every 500ms
fromEvent(button, 'click')             // from a DOM event
fromEventPattern(addHandler, removeHandler)   // from an arbitrary callback API
EMPTY                                  // complete immediately, emit nothing
NEVER                                  // never emit, never complete
throwError(() => new Error('boom'))    // error immediately
defer(() => of(Date.now()))            // create the observable lazily, per subscription
```

`defer` deserves a mention because it fixes a subtle bug: `of(Date.now())` captures the time **once, at creation**, while `defer(() => of(Date.now()))` evaluates it **per subscription**.

**4. In Angular specifically**, most observables come from the framework rather than being created by you:

```typescript
this.http.get<Order[]>('/api/orders')       // HttpClient — emits once, then completes
this.route.paramMap                          // emits on every navigation
this.form.valueChanges                       // emits on every change
this.form.statusChanges
this.router.events
```

**5. `@Output()` with an `EventEmitter`** — emitting to a parent component:

```typescript
@Output() orderSelected = new EventEmitter<Order>();

select(order: Order): void {
  this.orderSelected.emit(order);       // emit() is next() — EventEmitter extends Subject
}
```

**6. Signals interop**, the modern addition:

```typescript
const count = signal(0);
const count$ = toObservable(count);       // signal → observable
const value = toSignal(this.http.get<Order[]>('/api/orders'), { initialValue: [] });
```

**Emitting *derived* values — the part that matters most in practice.** Most of the time you should not be creating a subject and pushing into it; you should be transforming an existing stream:

```typescript
// This is the shape most Angular code should have — declarative, no manual next()
readonly filteredOrders$ = combineLatest([
  this.orders$,
  this.filter$.pipe(debounceTime(300), distinctUntilChanged())
]).pipe(
  map(([orders, filter]) => orders.filter(o => o.status === filter)),
  shareReplay({ bufferSize: 1, refCount: true })
);
```

**The anti-pattern to name explicitly**, because interviewers look for whether you know it:

```typescript
// BAD: subscribing and manually re-emitting
private readonly orders = new BehaviorSubject<Order[]>([]);
ngOnInit() {
  this.http.get<Order[]>('/api/orders').subscribe(o => this.orders.next(o));
}

// GOOD: just expose the transformed stream
readonly orders$ = this.http.get<Order[]>('/api/orders').pipe(shareReplay(1));
```

The manual version loses error propagation, loses cancellation, and needs its own unsubscribe. If you find yourself subscribing in order to call `next()` on a subject, an operator almost always does it better.

**The summary I would give:** to emit values you use a `Subject` (or `BehaviorSubject` if consumers need the current value) and call `next()`; to wrap an external source you use `new Observable()` with a teardown function, or better, a creation operator like `fromEvent` or `from`; and for values derived from existing streams you should not emit manually at all — you compose with `map`, `switchMap` and `combineLatest`.

@@@ ng-26 @@@

**`ngModel` is the directive that provides two-way data binding between a form control and a component property.** It is the core of **template-driven forms**, and it comes from `FormsModule`.

```typescript
@Component({
  imports: [FormsModule],           // required — ngModel lives here
  template: `
    <input [(ngModel)]="order.customerName" name="customerName">
    <p>Hello, {{ order.customerName }}</p>
  `
})
export class OrderFormComponent {
  order = { customerName: '' };
}
```

**The "banana in a box" syntax decomposed** — this is what the question is really testing:

```html
<!-- What you write -->
<input [(ngModel)]="name">

<!-- Exactly equivalent to -->
<input [ngModel]="name" (ngModelChange)="name = $event">
```

`[( )]` is not special syntax — it is sugar for a **property binding** plus an **event binding**. The convention is `[x]` plus `(xChange)`, which is why you can make any of your own properties two-way bindable:

```typescript
@Input() quantity = 1;
@Output() quantityChange = new EventEmitter<number>();
// enables <app-counter [(quantity)]="order.quantity">
```

**The three ways `ngModel` is used:**

```html
<!-- 1. Two-way binding -->
<input [(ngModel)]="order.name" name="name">

<!-- 2. One-way, with a manual handler -->
<input [ngModel]="order.name" (ngModelChange)="onNameChange($event)" name="name">

<!-- 3. Standalone (no parent form), which needs the explicit opt-out -->
<input [(ngModel)]="filter" [ngModelOptions]="{ standalone: true }">
```

**The `name` attribute is required** inside a `<form>`, and this catches people out. `ngModel` registers the control with the parent `NgForm` under that name, so without it Angular throws "If ngModel is used within a form tag, either the name attribute must be set or the form control must be defined as 'standalone'".

**Validation with `ngModel`** — the full template-driven picture:

```html
<form #orderForm="ngForm" (ngSubmit)="submit(orderForm)">

  <input name="email" [(ngModel)]="model.email"
         required email #emailCtrl="ngModel">

  <!-- The exported ngModel gives access to the control's state -->
  <div *ngIf="emailCtrl.invalid && (emailCtrl.dirty || emailCtrl.touched)">
    <span *ngIf="emailCtrl.errors?.['required']">Email is required</span>
    <span *ngIf="emailCtrl.errors?.['email']">Invalid email format</span>
  </div>

  <button [disabled]="orderForm.invalid">Submit</button>
</form>
```

`#emailCtrl="ngModel"` exports the directive instance into a template variable, exposing the control state: `valid`, `invalid`, `pristine`, `dirty`, `touched`, `untouched`, `errors`, `value`. Angular also mirrors these as CSS classes on the element — `ng-valid`, `ng-invalid`, `ng-pristine`, `ng-dirty`, `ng-touched`, `ng-untouched` — which is how you style invalid fields:

```css
input.ng-invalid.ng-touched { border-color: red; }
```

**`ngModelOptions`** for controlling when the model updates:

```html
<!-- Update on blur rather than every keystroke -->
<input [(ngModel)]="query" name="query" [ngModelOptions]="{ updateOn: 'blur' }">

<!-- Or only on form submit -->
<input [(ngModel)]="query" name="query" [ngModelOptions]="{ updateOn: 'submit' }">
```

**`ngModel` on `select`, radio and checkbox:**

```html
<select [(ngModel)]="order.status" name="status">
  <option *ngFor="let s of statuses" [ngValue]="s">{{ s.label }}</option>
</select>

<input type="checkbox" [(ngModel)]="order.express" name="express">
<input type="radio" [(ngModel)]="order.method" name="method" value="CARD">
```

`[ngValue]` rather than `[value]` matters for `select`, because `[value]` only handles strings while `[ngValue]` binds actual objects.

**The important caution: do not mix `ngModel` with reactive forms.**

```html
<!-- Deprecated and confusing — pick one system -->
<input formControlName="email" [(ngModel)]="model.email">
```

Using `ngModel` inside a `formGroup` was deprecated because it creates two competing sources of truth. For a reactive form use `formControlName`; for a template-driven form use `ngModel`.

**When I would use it:** genuinely simple forms — a login box, a search filter, a single settings toggle. It is the fastest thing to write and the least code. For anything with cross-field validation, dynamic fields, async validation, or logic worth unit testing, I would use reactive forms instead, because the form becomes a testable object in the class rather than structure scattered through the template.

**The modern note:** signal-based two-way binding with `model()` is increasingly the pattern for component inputs, and reactive forms remain the recommendation for real forms. `ngModel` is not deprecated and remains perfectly appropriate for simple cases.

@@@ ng-27 @@@

With **`HttpClient`** from `@angular/common/http`. It returns **observables**, is strongly typed, and parses JSON automatically.

**Setup** — modern standalone:

```typescript
bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withInterceptors([authInterceptor, errorInterceptor]))]
});
```

Older module-based: `imports: [HttpClientModule]`.

**A typical service:**

```typescript
@Injectable({ providedIn: 'root' })
export class OrderService {

  private readonly baseUrl = '/api/orders';
  private http = inject(HttpClient);

  // GET with a typed response
  getAll(): Observable<Order[]> {
    return this.http.get<Order[]>(this.baseUrl);
  }

  // GET with query parameters
  search(status: string, page = 0, size = 20): Observable<Page<Order>> {
    const params = new HttpParams()
      .set('status', status)
      .set('page', page)
      .set('size', size);

    return this.http.get<Page<Order>>(this.baseUrl, { params });
    // or the shorthand: { params: { status, page, size } }
  }

  getById(id: number): Observable<Order> {
    return this.http.get<Order>(`${this.baseUrl}/${id}`);
  }

  // POST with a body
  create(order: CreateOrderRequest): Observable<Order> {
    return this.http.post<Order>(this.baseUrl, order);
  }

  update(id: number, order: UpdateOrderRequest): Observable<Order> {
    return this.http.put<Order>(`${this.baseUrl}/${id}`, order);
  }

  patchStatus(id: number, status: OrderStatus): Observable<Order> {
    return this.http.patch<Order>(`${this.baseUrl}/${id}`, { status });
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
```

**The generic type parameter is important:** `this.http.get<Order[]>(...)` does not validate the response at runtime — it is a compile-time assertion that tells TypeScript what shape to expect. Worth being honest about that in an interview.

**Consuming it in a component.** The best approach is the `async` pipe, so Angular manages the subscription:

```typescript
@Component({
  template: `
    @if (orders$ | async; as orders) {
      @for (o of orders; track o.id) { <div>{{ o.id }}</div> }
    } @else {
      <app-spinner />
    }
  `
})
export class OrderListComponent {
  orders$ = inject(OrderService).getAll();
}
```

Subscribing manually, when you need to:

```typescript
this.service.getAll().pipe(takeUntilDestroyed()).subscribe({
  next: orders => this.orders = orders,
  error: err => this.error = err.message
});
```

**Headers, and the full options object:**

```typescript
const headers = new HttpHeaders()
  .set('Content-Type', 'application/json')
  .set('X-Correlation-Id', crypto.randomUUID());

this.http.get<Order[]>(this.baseUrl, {
  headers,
  params: { status: 'PENDING' },
  observe: 'response',              // get the full HttpResponse, not just the body
  responseType: 'json',             // or 'text' | 'blob' | 'arraybuffer'
  withCredentials: true             // send cookies cross-origin
});
```

`observe: 'response'` is what you need when you care about status codes or response headers — pagination totals, for instance:

```typescript
this.http.get<Order[]>(url, { observe: 'response' }).pipe(
  map(res => ({ items: res.body ?? [], total: Number(res.headers.get('X-Total-Count')) }))
);
```

**Error handling and retries:**

```typescript
getAll(): Observable<Order[]> {
  return this.http.get<Order[]>(this.baseUrl).pipe(
    timeout(10_000),
    retry({ count: 2, delay: (err, n) => err.status >= 500 ? timer(n * 1000) : throwError(() => err) }),
    catchError((error: HttpErrorResponse) =>
      throwError(() => new Error(error.error?.message ?? 'Failed to load orders')))
  );
}
```

**Sequential and parallel calls** — where observables really pay off:

```typescript
// Sequential — the second depends on the first
this.http.get<Order>(`/api/orders/${id}`).pipe(
  switchMap(order => this.http.get<Customer>(`/api/customers/${order.customerId}`))
);

// Parallel — wait for all
forkJoin({
  order: this.http.get<Order>(`/api/orders/${id}`),
  statuses: this.http.get<Status[]>('/api/statuses')
}).subscribe(({ order, statuses }) => { /* both available */ });
```

**Cancellation with `switchMap`** — the typeahead, and the single best argument for `HttpClient` returning observables rather than promises:

```typescript
results$ = this.searchControl.valueChanges.pipe(
  debounceTime(300),
  distinctUntilChanged(),
  switchMap(term => term ? this.service.search(term) : of([]))   // cancels the previous request
);
```

**File upload with progress:**

```typescript
upload(file: File): Observable<HttpEvent<unknown>> {
  const form = new FormData();
  form.append('file', file);
  return this.http.post('/api/files', form, { reportProgress: true, observe: 'events' });
}
```

Note: do **not** set `Content-Type` for `FormData` — the browser must set it with the multipart boundary.

**Two things worth volunteering:**

**Interceptors** are where cross-cutting HTTP concerns belong — attaching the JWT, a correlation id, global error handling, and the loading indicator. That keeps every service free of that plumbing.

**`shareReplay` for caching** rarely-changing reference data, so twenty components asking for it produce one request:

```typescript
readonly statuses$ = this.http.get<Status[]>('/api/statuses').pipe(
  shareReplay({ bufferSize: 1, refCount: false })
);
```

**The modern alternative** to mention: `httpResource()` and signal-based data fetching in the latest Angular, and `firstValueFrom()` if you genuinely want `async`/`await`. But observables remain the right default in Angular because cancellation, retry and composition come free.

@@@ ng-28 @@@

Several ways, and choosing correctly matters because they behave differently.

**1. `@if` (modern) or `*ngIf` — removes the element from the DOM:**

```html
<!-- Modern control flow, Angular 17+ -->
@if (order) {
  <app-order-detail [order]="order" />
} @else if (loading) {
  <app-spinner />
} @else {
  <p>No order selected</p>
}

<!-- The older directive form -->
<div *ngIf="order">{{ order.id }}</div>
<div *ngIf="orders.length; else empty">{{ orders.length }} orders</div>
<ng-template #empty><p>No orders</p></ng-template>
```

**2. `[hidden]` or a CSS class — keeps the element, hides it visually:**

```html
<div [hidden]="!isVisible">Still in the DOM, just not painted</div>
<div [class.hidden]="!isVisible">…</div>
<div [style.display]="isVisible ? 'block' : 'none'">…</div>
```

**The distinction between these two is the substance of the question:**

| | **`@if` / `*ngIf`** | **`[hidden]` / `display: none`** |
| --- | --- | --- |
| DOM | **Element removed** | Element present |
| Component state | **Destroyed** — lost | **Preserved** |
| Lifecycle hooks | `ngOnDestroy` / `ngOnInit` fire | Not affected |
| Change detection | **Skipped** entirely | Still runs |
| Memory | Freed | Retained |
| Toggle cost | Higher — destroy and recreate | Very cheap |
| Screen readers | Not announced | Not announced (with `hidden`) |

**How to choose:**

- **`@if`** for anything expensive, anything that should not run when hidden, or content the user may never see: a tab's contents, a modal body, an admin panel, a component that makes HTTP calls on init.
- **`[hidden]`** for something toggled frequently where losing state would be wrong — a collapsible panel containing a half-filled form, or a details row toggled repeatedly.

The state-loss behaviour is the practical trap: wrapping a form in `*ngIf` and toggling it **resets everything the user typed**, because the component is destroyed. That surprises people, and knowing why is the point.

**3. `@switch` / `*ngSwitch` — for several mutually exclusive branches:**

```html
@switch (order.status) {
  @case ('PENDING') { <span class="warn">Awaiting payment</span> }
  @case ('PAID')    { <span class="ok">Paid</span> }
  @case ('SHIPPED') { <app-tracking [order]="order" /> }
  @default          { <span>Unknown status</span> }
}
```

Cleaner than chained `@if`, and it evaluates the expression once.

**4. `@defer` — the modern lazy option**, worth naming because it is genuinely new and interviewers like hearing it:

```html
@defer (on viewport) {
  <app-heavy-chart [data]="data" />
} @placeholder {
  <div class="skeleton"></div>
} @loading (minimum 200ms) {
  <app-spinner />
} @error {
  <p>Failed to load the chart</p>
}
```

`@defer` does not merely hide the component — it **splits it into a separate bundle** that is downloaded only when the trigger fires (`on viewport`, `on interaction`, `on idle`, `on hover`, `when condition`). That is conditional rendering *and* code splitting in one construct, which is exactly right for a heavy chart or editor below the fold.

**5. `@empty` on `@for`**, replacing the awkward `*ngIf`-plus-`*ngFor` combination:

```html
@for (order of orders; track order.id) {
  <app-order-card [order]="order" />
} @empty {
  <p>No orders found</p>
}
```

**6. `ng-container` for grouping without extra DOM:**

```html
<!-- Two structural directives cannot share an element, and you may not want a wrapper div -->
<ng-container *ngIf="orders.length">
  <tr *ngFor="let o of orders"><td>{{ o.id }}</td></tr>
</ng-container>
```

`<ng-container>` renders no element, so it is essential inside a `<table>` or a flex container where an extra `<div>` would break the layout.

**Two extra points worth volunteering:**

**The `as` syntax avoids repeated subscriptions**, which is a common performance mistake:

```html
<!-- BAD: each `| async` creates a SEPARATE subscription, so three HTTP requests -->
<div *ngIf="order$ | async">{{ (order$ | async)?.id }} — {{ (order$ | async)?.total }}</div>

<!-- GOOD: one subscription, aliased -->
@if (order$ | async; as order) { <div>{{ order.id }} — {{ order.total }}</div> }
```

**The falsy-zero trap:**

```html
<!-- If count is 0, this hides — 0 is falsy, which is usually not what you meant -->
@if (count) { <span>{{ count }} items</span> }

<!-- Be explicit -->
@if (count !== null && count !== undefined) { <span>{{ count }} items</span> }
```

**Why the new blocks are better**, as a closing note: `@if` and `@for` are built into the template compiler, so they need no `CommonModule` import, they produce smaller and faster output, `track` is mandatory in `@for` (forcing the performance-correct choice), and `@empty` and `@else if` remove genuine awkwardness from the old directive syntax.

@@@ ng-29 @@@

**NgRx is a Redux-style state management library for Angular, built on RxJS.** It provides a single, immutable, centralised store that components read from with selectors and update by dispatching actions.

**The core concepts:**

| Concept | Role |
| --- | --- |
| **Store** | A single immutable state tree for the application |
| **Action** | A plain object describing **that something happened** |
| **Reducer** | A **pure function** `(state, action) => newState` |
| **Selector** | A **memoised** query that reads a slice of state |
| **Effect** | Handles **side effects** — HTTP calls, navigation, logging |

```mermaid
flowchart LR
  C["Component"] -->|"dispatch(action)"| A["Action"]
  A --> R["Reducer — pure, synchronous"]
  R --> S["Store — new immutable state"]
  S -->|"selector"| C
  A --> E["Effect — HTTP, async"]
  E -->|"dispatches a success/failure action"| A
```

**Actions** — typed and explicit:

```typescript
export const OrderActions = createActionGroup({
  source: 'Orders',
  events: {
    'Load Orders': props<{ status?: string }>(),
    'Load Orders Success': props<{ orders: Order[] }>(),
    'Load Orders Failure': props<{ error: string }>(),
    'Select Order': props<{ id: number }>()
  }
});
```

**Reducer** — pure, immutable, no side effects:

```typescript
export interface OrderState {
  orders: Order[];
  selectedId: number | null;
  loading: boolean;
  error: string | null;
}

const initialState: OrderState = { orders: [], selectedId: null, loading: false, error: null };

export const orderReducer = createReducer(
  initialState,
  on(OrderActions.loadOrders, state => ({ ...state, loading: true, error: null })),
  on(OrderActions.loadOrdersSuccess, (state, { orders }) => ({ ...state, orders, loading: false })),
  on(OrderActions.loadOrdersFailure, (state, { error }) => ({ ...state, error, loading: false })),
  on(OrderActions.selectOrder, (state, { id }) => ({ ...state, selectedId: id }))
);
```

Note the spread syntax everywhere — **immutability is mandatory**, and it is what makes time-travel debugging and `OnPush` change detection work.

**Effects** — where the asynchronous work lives, keeping reducers pure:

```typescript
@Injectable()
export class OrderEffects {
  private actions$ = inject(Actions);
  private service = inject(OrderService);

  loadOrders$ = createEffect(() => this.actions$.pipe(
    ofType(OrderActions.loadOrders),
    switchMap(({ status }) => this.service.getAll(status).pipe(
      map(orders => OrderActions.loadOrdersSuccess({ orders })),
      catchError(error => of(OrderActions.loadOrdersFailure({ error: error.message })))
    ))
  ));
}
```

An effect listens for actions and **dispatches new actions** — it never mutates state directly. The `catchError` inside `switchMap` is essential, so a failure does not kill the effect permanently.

**Selectors** — memoised, so they only recompute when their inputs change:

```typescript
export const selectOrderState = createFeatureSelector<OrderState>('orders');

export const selectAllOrders = createSelector(selectOrderState, s => s.orders);
export const selectLoading   = createSelector(selectOrderState, s => s.loading);

export const selectSelectedOrder = createSelector(
  selectAllOrders, selectOrderState,
  (orders, state) => orders.find(o => o.id === state.selectedId) ?? null
);

export const selectPendingTotal = createSelector(
  selectAllOrders,
  orders => orders.filter(o => o.status === 'PENDING').reduce((t, o) => t + o.total, 0)
);
```

**Using it in a component** — which becomes very thin:

```typescript
@Component({
  template: `
    @if (loading()) { <app-spinner /> }
    @for (order of orders(); track order.id) {
      <app-order-card [order]="order" (selected)="select($event)" />
    }
  `
})
export class OrderListComponent implements OnInit {
  private store = inject(Store);

  orders  = this.store.selectSignal(selectAllOrders);      // signal-based selection
  loading = this.store.selectSignal(selectLoading);

  ngOnInit(): void { this.store.dispatch(OrderActions.loadOrders({})); }

  select(id: number): void { this.store.dispatch(OrderActions.selectOrder({ id })); }
}
```

**The honest assessment — when NgRx is worth it, which is the answer a senior interviewer wants:**

**Use it when:** state is shared across many unrelated components; the application is large with many developers, and enforced conventions help; you need an audit trail of state changes, time-travel debugging or replay; state must survive navigation and be updated from multiple sources including WebSockets; or optimistic updates and rollback are required.

**Do not use it when** the application is small or medium, most state is server data fetched per page, or a service with a `BehaviorSubject` (or signals) would do. NgRx has a real cost: substantial boilerplate, a steep learning curve, and a lot of indirection to trace one value.

**The lighter alternatives worth naming**, because knowing them shows judgement rather than dogma:

```typescript
// 1. A service with signals — sufficient for most applications
@Injectable({ providedIn: 'root' })
export class OrderStore {
  private state = signal<OrderState>({ orders: [], loading: false });
  readonly orders  = computed(() => this.state().orders);
  readonly loading = computed(() => this.state().loading);

  load() {
    this.state.update(s => ({ ...s, loading: true }));
    this.service.getAll().subscribe(orders => this.state.set({ orders, loading: false }));
  }
}
```

- **`@ngrx/signals` / SignalStore** — the modern NgRx offering, dramatically less boilerplate than the classic store.
- **`@ngrx/component-store`** — local, component-scoped reactive state.
- **TanStack Query for Angular** — often the right answer, because much of what people use NgRx for is really *server cache* management: caching, deduplication, invalidation and background refetch, which a query library does better than a hand-rolled store.

**What I would say in an interview:** NgRx is Redux for Angular — a single immutable store, actions, pure reducers, memoised selectors, and effects for side effects. It is excellent for large applications with genuinely shared, complex state and a need for traceability. For most applications, a service with signals or a `BehaviorSubject` gives you the same benefit with a fraction of the code, and I would only reach for NgRx when the state complexity actually justifies it.

@@@ ng-30 @@@

**Every `Subject` *is* an Observable — it extends `Observable`.** So the question is really about the two differences a `Subject` adds: it is also an **Observer**, and it is **multicast** rather than unicast.

| | **Observable** | **Subject** |
| --- | --- | --- |
| Can be subscribed to | Yes | **Yes** — it is an Observable |
| Can push values in | **No** — the producer is inside | **Yes** — `next()`, `error()`, `complete()` from outside |
| Casting | **Unicast** — one producer per subscriber | **Multicast** — one producer, many subscribers |
| Hot or cold | Usually **cold** | **Hot** |
| Keeps a subscriber list | No | **Yes** |
| Producer location | **Inside** the observable | **Outside**, in whoever calls `next()` |

**Difference 1: who controls emission.** In a plain observable the producer logic is *inside* the constructor and inaccessible from outside. A `Subject` exposes the Observer interface, so any code holding a reference can emit:

```typescript
// Observable — the producer is sealed inside; nobody outside can make it emit
const obs$ = new Observable<number>(subscriber => {
  subscriber.next(1);
  subscriber.complete();
});

// Subject — anyone with the reference can push
const subject$ = new Subject<number>();
subject$.next(1);          // emission driven from outside
```

**Difference 2: unicast versus multicast — the one that has real consequences.**

```typescript
// COLD / UNICAST: the producer function runs once PER SUBSCRIBER
const cold$ = new Observable<number>(sub => {
  console.log('producer executing');
  sub.next(Math.random());
});

cold$.subscribe(v => console.log('A', v));   // 'producer executing', A 0.42
cold$.subscribe(v => console.log('B', v));   // 'producer executing' AGAIN, B 0.91
// Two independent executions, two different values


// HOT / MULTICAST: one producer, shared by all subscribers
const hot$ = new Subject<number>();
hot$.subscribe(v => console.log('A', v));
hot$.subscribe(v => console.log('B', v));
hot$.next(Math.random());                     // A 0.42, B 0.42 — the SAME value
```

**Why this matters in Angular** — the practical consequence people hit:

```typescript
const orders$ = this.http.get<Order[]>('/api/orders');   // cold

orders$.subscribe(...);      // HTTP request 1
orders$.subscribe(...);      // HTTP request 2 — a second, separate request!
```

Two subscriptions produce **two HTTP calls**, because the observable is cold and the request is the producer. And this is exactly why the double-`async`-pipe mistake is a real bug:

```html
<!-- Three subscriptions to a cold observable = THREE HTTP requests -->
<div *ngIf="order$ | async">
  {{ (order$ | async)?.id }} — {{ (order$ | async)?.total }}
</div>
```

**Fixing it** — three options, and each teaches something:

```typescript
// 1. shareReplay: turn cold into hot, and cache the last value.
//    Internally this uses a ReplaySubject — which is the point.
readonly orders$ = this.http.get<Order[]>('/api/orders').pipe(
  shareReplay({ bufferSize: 1, refCount: true })
);
```

```html
<!-- 2. Subscribe once and alias -->
@if (order$ | async; as order) { <div>{{ order.id }} — {{ order.total }}</div> }
```

```typescript
// 3. Explicitly multicast through a Subject
private readonly orders = new BehaviorSubject<Order[]>([]);
readonly orders$ = this.orders.asObservable();
```

**How the multicast operators work**, which is the connective tissue worth mentioning: `share`, `shareReplay`, `publish` and `connectable` are all implemented **using subjects internally**. They subscribe once to the cold source and use a `Subject` (or `ReplaySubject`) to fan the values out. So a subject is the mechanism by which "cold becomes hot" — understanding that makes the whole family of operators make sense at once.

**The encapsulation practice this leads to.** Because a `Subject` lets anyone emit, exposing one publicly means the state has no owner:

```typescript
@Injectable({ providedIn: 'root' })
export class OrderStateService {
  // private Subject: only this service can emit
  private readonly selected = new BehaviorSubject<Order | null>(null);

  // public Observable: consumers can only subscribe
  readonly selected$ = this.selected.asObservable();

  select(order: Order): void { this.selected.next(order); }
}
```

`asObservable()` returns a plain observable wrapper, removing the `next` method from the public type. It is the RxJS equivalent of returning an unmodifiable view of a collection.

**How I would summarise:** a `Subject` is an observable that is also an observer — you can push values into it from outside — and it is multicast, so all subscribers share the same emissions. A plain observable is typically cold and unicast, so each subscriber gets its own independent execution of the producer. In Angular, the practical takeaway is that `HttpClient` observables are cold, so multiple subscriptions mean multiple requests, and `shareReplay` (which uses a subject internally) is how you share one result.

@@@ ng-31 @@@

**`ngOnChanges` runs whenever Angular sets or resets a data-bound `@Input()` property** — and only for inputs. It fires **before `ngOnInit`** on the first pass, and again on every subsequent input change.

```typescript
export class OrderCardComponent implements OnChanges {
  @Input() order!: Order;
  @Input() editable = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['order']) {
      const { previousValue, currentValue, firstChange } = changes['order'];
      console.log('order changed', { previousValue, currentValue, firstChange });

      if (!firstChange) this.recalculate();
    }
  }
}
```

**`SimpleChanges`** is a map keyed by input name, where each entry has:

| Property | Meaning |
| --- | --- |
| `currentValue` | The new value |
| `previousValue` | The old value (`undefined` on the first call) |
| `firstChange` | `true` on the very first invocation |
| `isFirstChange()` | The method form of the same check |

**When it fires — and when it does not.** This is the crux of the question:

```typescript
// FIRES: the parent binds a new object reference
this.selectedOrder = { ...this.selectedOrder, total: 200 };

// DOES NOT FIRE: the same reference, mutated in place
this.selectedOrder.total = 200;
```

**`ngOnChanges` compares by reference**, using `===`, not deep equality. So mutating a bound object or pushing to a bound array does **not** trigger it. That is the single most important thing to know about the hook, and the reason immutable updates matter in Angular.

```typescript
// The parent
this.orders.push(newOrder);              // child's ngOnChanges does NOT fire
this.orders = [...this.orders, newOrder]; // it does — new array reference
```

**The three things that do not trigger it at all:**

1. **Mutation of a bound object or array**, as above.
2. **A property that is not an `@Input()`.** Changing an internal field never calls it.
3. **A change made inside the component itself.** `this.order = x` in the child does not call its own `ngOnChanges` — only the parent's binding does.

**The order relative to other hooks:**

```
constructor          — dependencies injected; inputs NOT yet available
ngOnChanges          — inputs set for the first time
ngOnInit             — initialisation; inputs are available
ngDoCheck
ngAfterContentInit / ngAfterContentChecked
ngAfterViewInit / ngAfterViewChecked
  ...on each subsequent change: ngOnChanges → ngDoCheck → ngAfterContentChecked → ngAfterViewChecked
ngOnDestroy
```

The practical consequences of that ordering:

- **Do not read inputs in the constructor** — they are `undefined`. This is a very common bug, and `ngOnInit` (or `ngOnChanges`) is where input-dependent initialisation belongs.
- **`ngOnChanges` fires before `ngOnInit`**, so on the first pass inputs are already set by the time `ngOnInit` runs.
- **If a component has no inputs, `ngOnChanges` never fires at all.**

**The typical use — reacting to an input change:**

```typescript
export class OrderDetailComponent implements OnChanges {
  @Input({ required: true }) orderId!: number;
  order?: Order;

  constructor(private service: OrderService) {}

  ngOnChanges(changes: SimpleChanges): void {
    // Reload when the id changes — ngOnInit alone would only load once,
    // and the component is REUSED when the parent binds a different id
    if (changes['orderId'] && !changes['orderId'].firstChange) {
      this.load();
    }
  }

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.service.getById(this.orderId).subscribe(o => this.order = o);
  }
}
```

**The alternatives, which are usually better**, and mentioning them is what distinguishes a current answer:

**1. A setter input** — precise, and no `SimpleChanges` inspection:

```typescript
private _orderId!: number;

@Input({ required: true })
set orderId(value: number) {
  this._orderId = value;
  this.load();                 // reacts to exactly this input
}
get orderId(): number { return this._orderId; }
```

**2. Signal inputs plus `computed` or `effect`** — the modern approach:

```typescript
export class OrderDetailComponent {
  orderId = input.required<number>();          // a signal input

  // Declarative: recomputes automatically when orderId changes.
  // No lifecycle hook needed at all.
  order = computed(() => this.cache.get(this.orderId()));

  constructor() {
    effect(() => {
      const id = this.orderId();
      this.service.getById(id).subscribe(o => this.orderSignal.set(o));
    });
  }
}
```

Signal inputs make `ngOnChanges` largely unnecessary, because dependency tracking is automatic and fine-grained — you no longer write `if (changes['x'])` guards.

**3. `toObservable` on a signal input**, when you need RxJS operators:

```typescript
orderId = input.required<number>();
order$ = toObservable(this.orderId).pipe(switchMap(id => this.service.getById(id)));
```

**One performance caution:** `ngOnChanges` runs on **every change detection cycle in which an input reference changed**, which can be frequently. It should be cheap — no heavy computation and no unguarded HTTP calls, or you get repeated requests. Guarding on the specific key you care about, rather than reacting to any change, is the habit that prevents that.

@@@ ng-32 @@@

**Change detection is the process by which Angular synchronises the component state with the DOM.** After anything that might have changed state, Angular walks the component tree, re-evaluates each template binding, compares it to the previous value, and updates only the DOM nodes whose values differ.

**What triggers it.** Zone.js monkey-patches the browser's async APIs, so Angular is notified when any of these completes:

- **DOM events** — click, input, keyup, submit
- **Timers** — `setTimeout`, `setInterval`
- **HTTP responses** and any promise resolution
- **`ApplicationRef.tick()`** or an explicit `detectChanges()`

**The two strategies:**

| | **`Default`** (`CheckAlways`) | **`OnPush`** (`CheckOnce`) |
| --- | --- | --- |
| Checks | **Every component**, every cycle | Only when **specifically marked dirty** |
| Trigger | Anything, anywhere in the app | Input reference change, own event, async pipe, explicit mark |
| Detects mutation | Yes | **No** — reference comparison only |
| Performance | Fine for small trees, poor for large ones | **Much better** |
| Requires | Nothing | **Immutable data discipline** |

```mermaid
flowchart TD
  E["An event fires — click, HTTP response, timer"] --> Z["Zone.js notifies Angular"]
  Z --> T["ApplicationRef.tick() — walk the tree from the root"]
  T --> D{"Component strategy?"}
  D -->|"Default"| C1["ALWAYS check every binding"]
  D -->|"OnPush"| C2{"Is it dirty?<br/>input ref changed, own event,<br/>async pipe emitted, markForCheck called"}
  C2 -->|"yes"| C1
  C2 -->|"no"| Skip["SKIP this component AND its whole subtree"]
  C1 --> DOM["Update only the DOM nodes whose values differ"]
```

**`OnPush` — how to use it:**

```typescript
@Component({
  selector: 'app-order-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h3>{{ order.id }}</h3><p>{{ order.total | currency }}</p>`
})
export class OrderCardComponent {
  @Input({ required: true }) order!: Order;
}
```

**The four things that mark an `OnPush` component for check:**

1. **An `@Input()` reference changes** — compared with `===`.
2. **An event fires from within the component's own template** — a `(click)` in *its* template.
3. **An `async` pipe in its template emits.**
4. **`ChangeDetectorRef.markForCheck()`** is called explicitly.

**The immutability requirement** is the practical consequence, and the thing that trips people up:

```typescript
// The parent, with an OnPush child bound to `order`

// BROKEN with OnPush — same reference, so the child never re-renders
this.order.total = 200;

// CORRECT — a new reference
this.order = { ...this.order, total: 200 };

// Same for arrays
this.orders.push(newOrder);                  // BROKEN
this.orders = [...this.orders, newOrder];    // CORRECT
```

**`ChangeDetectorRef` — the manual controls:**

```typescript
constructor(private cdr: ChangeDetectorRef) {}

this.cdr.markForCheck();       // mark this component and its ANCESTORS dirty; checked next cycle
this.cdr.detectChanges();      // check THIS component and its children, NOW, synchronously
this.cdr.detach();             // remove from the tree entirely — nothing is checked
this.cdr.reattach();
```

The distinction worth stating: `markForCheck()` schedules — it marks the path from this component to the root so the next cycle includes it. `detectChanges()` runs immediately and only downward. `markForCheck()` is almost always what you want with `OnPush` after updating state from a source Angular does not know about, such as a WebSocket callback outside the zone.

**Performance techniques worth naming:**

**1. `OnPush` everywhere**, as the default for new components. In a tree of hundreds of components, this can turn thousands of binding checks per cycle into dozens.

**2. Never call methods in templates:**

```html
<!-- BAD: runs on EVERY change detection cycle, many times per second -->
<div>{{ calculateTotal() }}</div>
<div *ngFor="let o of getFilteredOrders()">…</div>

<!-- GOOD: a precomputed field, or a computed() signal -->
<div>{{ total }}</div>
```

This is probably the most common real-world Angular performance bug, and it is worth calling out specifically.

**3. `track` in `@for`** (or `trackBy`), so Angular reuses DOM instead of destroying and recreating every row.

**4. `runOutsideAngular` for high-frequency events:**

```typescript
this.ngZone.runOutsideAngular(() => {
  window.addEventListener('scroll', this.onScroll);     // no CD per scroll event
});

// Re-enter only when the UI genuinely needs updating
this.ngZone.run(() => this.showBackToTop = true);
```

**5. `detach()`** for a component updating faster than the screen refreshes — a live ticker — combined with a throttled manual `detectChanges()`.

**The modern direction — signals and zoneless.** This is the part that shows current knowledge:

```typescript
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p>{{ total() }}</p>`
})
export class OrderTotalComponent {
  orders = signal<Order[]>([]);
  total = computed(() => this.orders().reduce((t, o) => t + o.total, 0));
}
```

Signals give **fine-grained reactivity**: Angular knows exactly which template bindings read which signal, so a change updates *only* those bindings rather than checking a whole component. That is a fundamentally better model than tree traversal. And with `provideExperimentalZonelessChangeDetection()`, zone.js can be dropped entirely — no monkey-patching, a smaller bundle, cleaner stack traces, and change detection driven by signal writes rather than by intercepting every async API.

**One classic error worth being able to explain:** `NG0100: ExpressionChangedAfterItHasBeenCheckedError`. It occurs in development mode, where Angular runs change detection **twice** and asserts the results match. If a binding's value changes during the check itself — typically because a child modified a parent's state in `ngAfterViewInit` — the second pass differs and Angular throws. The fixes are to move the mutation earlier in the lifecycle, use `setTimeout` to defer it to the next cycle, or restructure so data flows one way. Being able to explain *why* that error exists (it is a guard against an unstable, unpredictable data flow) is a good signal in an interview.

@@@ ng-33 @@@

TypeScript is JavaScript with a **static type system** that is checked at compile time and erased at runtime. The benefits are worth grouping by what they actually buy you.

**1. Errors caught at compile time rather than in production** — the primary benefit:

```typescript
interface Order { id: number; total: number; customer: { name: string }; }

function describe(order: Order): string {
  return `${order.customerName} owes ${order.total}`;
  //       ^^^^^^^^^^^^^^^^^^^ Property 'customerName' does not exist on type 'Order'
}

describe({ id: 1 });      // Property 'total' is missing
```

In JavaScript both of those are `undefined` at runtime, producing `"undefined owes undefined"` or a crash deep in the call stack. In TypeScript they fail the build.

**2. Null safety with `strictNullChecks`** — the highest-value single flag:

```typescript
function getName(order: Order | null): string {
  return order.customer.name;      // Error: 'order' is possibly 'null'
}

// Forced to handle it
function getName(order: Order | null): string {
  return order?.customer.name ?? 'Unknown';
}
```

This eliminates the single largest class of runtime errors in JavaScript — "cannot read property of undefined". It is the reason `"strict": true` should always be on.

**3. IDE support and refactoring confidence.** Autocomplete that actually knows the shape of your data, go-to-definition, find-all-references, and **rename symbol** that is reliable rather than a text search. On a large codebase, renaming a field and having the compiler point at all forty call sites is transformative — that is not possible in plain JavaScript.

**4. Types as documentation.** The signature tells you what a function needs and returns, and it cannot drift out of date the way a comment does:

```typescript
// You know exactly what to pass and what you get back, without reading the body
function createOrder(request: CreateOrderRequest): Observable<Order>;
```

**5. Safer refactoring at scale.** Change an interface and the compiler enumerates every place that breaks. This is what makes large codebases with many developers maintainable, and it is why Angular mandates TypeScript.

**6. Modern language features** — enums, generics, decorators, access modifiers, abstract classes, interfaces. For a Java developer these map directly onto familiar concepts.

**The features worth demonstrating:**

```typescript
// Union and literal types — model exactly the valid values
type OrderStatus = 'PENDING' | 'PAID' | 'SHIPPED' | 'CANCELLED';
let status: OrderStatus = 'PAID';
status = 'DONE';                    // Error — caught at compile time

// Generics — reusable and type-safe
interface Page<T> { content: T[]; totalElements: number; }
function first<T>(items: T[]): T | undefined { return items[0]; }

const page: Page<Order> = await load();
page.content[0].total;              // fully typed through the generic

// Utility types — derive types instead of duplicating them
type OrderSummary = Pick<Order, 'id' | 'total'>;
type OrderDraft   = Partial<Order>;
type ReadonlyOrder = Readonly<Order>;
type OrderKeys    = keyof Order;              // 'id' | 'total' | 'customer'
type CreateRequest = Omit<Order, 'id' | 'createdAt'>;

// Discriminated unions — exhaustive, type-narrowed state handling
type Result<T> =
  | { state: 'loading' }
  | { state: 'success'; data: T }
  | { state: 'error'; message: string };

function render(r: Result<Order[]>) {
  switch (r.state) {
    case 'loading': return 'Loading…';
    case 'success': return `${r.data.length} orders`;   // `data` exists only here
    case 'error':   return r.message;                    // `message` only here
  }
}

// unknown versus any — the safe alternative
function handle(value: unknown) {
  // value.foo;                     // Error — must narrow first
  if (typeof value === 'string') value.toUpperCase();    // now safe
}
```

**`interface` versus `type`**, since it is a standard follow-up: interfaces are extendable and can be **declaration-merged**, which makes them the right choice for object shapes and public APIs; `type` aliases can express unions, intersections, tuples, mapped and conditional types, which interfaces cannot. In practice: `interface` for object contracts, `type` for everything else.

**`any` versus `unknown`:** `any` disables type checking entirely and is a hole in the type system — one `any` propagates silently through your code. `unknown` is the safe top type: you may hold anything in it, but you must **narrow before using it**. Preferring `unknown` for genuinely unknown data (API responses, `catch` variables, JSON) preserves safety.

**Why it matters in Angular specifically:** TypeScript is mandatory, not optional. `@Component` and `@Injectable` are decorators, which are a TypeScript feature. Dependency injection resolves by **constructor parameter type**, so DI literally depends on the type system. `HttpClient.get<Order[]>()` types your API responses. Reactive forms are strictly typed since Angular 14. And `strictTemplates` extends type checking **into templates**, catching a wrong `@Input()` type at build time.

**The honest limitations**, worth stating because it shows you understand what the guarantees actually are:

- **Types are erased at runtime.** They provide no runtime validation, so an API returning a shape different from your interface will not be caught. `this.http.get<Order>()` is an assertion, not a check — real validation needs Zod or a similar library.
- **`any` defeats the whole system**, and codebases that lean on it get the compile cost without the benefit.
- **A compilation step** and a learning curve, though modern tooling makes both minor.

On balance, for any application beyond a small script, and certainly for a team codebase, the trade is strongly worth it — and the argument I would make is simple: the same bug either fails your build or pages you at 2am.

@@@ ng-34 @@@

Three superficially similar constructs with entirely different purposes.

| | **Renders?** | Purpose |
| --- | --- | --- |
| **`<ng-template>`** | **No** — not until instantiated | Defines a **reusable template** to render later |
| **`<ng-container>`** | **No element** — children render | A **grouping wrapper** that adds no DOM node |
| **`<ng-content>`** | Renders **projected** content | A **slot** for content passed in by the parent |

**`<ng-template>` — a template definition that renders nothing on its own:**

```html
<!-- This produces NO output. It is a blueprint. -->
<ng-template #emptyState>
  <p class="empty">No orders found</p>
</ng-template>

<!-- Instantiated by something: an else branch, ngTemplateOutlet, or a directive -->
<div *ngIf="orders.length; else emptyState">…</div>

<!-- Or explicitly, with context -->
<ng-container *ngTemplateOutlet="rowTemplate; context: { $implicit: order, index: 0 }">
</ng-container>

<ng-template #rowTemplate let-order let-i="index">
  <tr><td>{{ i }}</td><td>{{ order.id }}</td></tr>
</ng-template>
```

The key insight worth stating: **`*ngIf` and `*ngFor` are `ng-template` underneath.** The `*` is sugar:

```html
<!-- What you write -->
<div *ngIf="show">Content</div>

<!-- What Angular desugars it to -->
<ng-template [ngIf]="show"><div>Content</div></ng-template>
```

That explains both why structural directives inject `TemplateRef`, and why two of them cannot share an element.

A powerful real use is a **customisable component** where the consumer supplies the row rendering:

```typescript
@Component({
  selector: 'app-data-table',
  template: `
    @for (row of rows; track row.id) {
      <ng-container *ngTemplateOutlet="rowTemplate; context: { $implicit: row }" />
    }
  `
})
export class DataTableComponent<T> {
  @Input() rows: T[] = [];
  @Input() rowTemplate!: TemplateRef<{ $implicit: T }>;
}
```

```html
<app-data-table [rows]="orders" [rowTemplate]="customRow" />
<ng-template #customRow let-order>
  <div class="fancy">{{ order.id }} — {{ order.total | currency }}</div>
</ng-template>
```

**`<ng-container>` — a grouping element that produces no DOM:**

```html
<!-- 1. Two structural directives cannot share an element -->
<ng-container *ngIf="loaded">
  <div *ngFor="let o of orders">{{ o.id }}</div>
</ng-container>

<!-- 2. Grouping inside a table, where a wrapper div would break the layout -->
<table>
  <tr *ngFor="let o of orders">
    <ng-container *ngIf="o.urgent; else normalCells">
      <td class="urgent">{{ o.id }}</td>
    </ng-container>
    <ng-template #normalCells><td>{{ o.id }}</td></ng-template>
  </tr>
</table>

<!-- 3. Applying a directive without adding an element, inside flex or grid layouts -->
<div class="flex-row">
  <ng-container *ngIf="showFirst"><span>A</span></ng-container>
  <span>B</span>
</div>
```

The reason it exists: a wrapper `<div>` would be invalid inside `<table>`/`<tr>`, and would break `display: flex` and `display: grid` layouts by introducing an extra box. `<ng-container>` gives you a place to hang a directive with zero layout impact.

**`<ng-content>` — content projection, the `<slot>` equivalent:**

```typescript
@Component({
  selector: 'app-card',
  template: `
    <div class="card">
      <header><ng-content select="[card-title]"></ng-content></header>
      <div class="body"><ng-content></ng-content></div>
      <footer><ng-content select="[card-actions]"></ng-content></footer>
    </div>
  `
})
export class CardComponent {}
```

```html
<app-card>
  <h3 card-title>Order 42</h3>
  <p>Total: $120</p>                       <!-- goes into the default slot -->
  <button card-actions>Pay now</button>
</app-card>
```

The `select` attribute creates **named slots** using CSS selectors — attribute, element or class. Content with no match goes to the unnamed `<ng-content>`; content matching nothing at all is discarded.

**Two critical behaviours of `ng-content` worth knowing:**

**1. Projected content is created by the parent, so it always instantiates** — even if the `ng-content` sits inside a false `*ngIf`:

```html
<!-- The projected content's constructor and ngOnInit RUN even when show is false -->
<div *ngIf="show"><ng-content></ng-content></div>
```

That is a real performance and correctness trap. The fix is `ng-template` with `ngTemplateOutlet`, which genuinely defers creation:

```typescript
@ContentChild(TemplateRef) content!: TemplateRef<unknown>;
// template: @if (show) { <ng-container *ngTemplateOutlet="content" /> }
```

**2. `ng-content` can only be used once per selector** — you cannot render the same projected content twice.

**The lifecycle hooks that go with them:** `ngAfterContentInit` fires when projected content is ready, and `ngAfterViewInit` when the component's own view is. `@ContentChild` queries projected content; `@ViewChild` queries the component's own template. Content hooks fire **before** view hooks.

**How I would summarise:** `ng-template` defines a template that renders nothing until something instantiates it — it is the machinery behind `*ngIf` and `*ngFor`, and the tool for customisable rendering. `ng-container` is an invisible grouping element for applying a directive or grouping children without adding a DOM node. `ng-content` is a projection slot letting a parent pass markup into a child, which is how you build wrapper components like cards, modals and layouts.

@@@ ng-35 @@@

Both create an observable from existing values, but they treat their argument fundamentally differently.

**`of` emits its arguments as-is, one each.** **`from` iterates its single argument** and emits each element.

```typescript
of(1, 2, 3).subscribe(console.log);           // 1, 2, 3
from([1, 2, 3]).subscribe(console.log);       // 1, 2, 3  — same result, different reason
```

**The difference becomes obvious with a single array:**

```typescript
of([1, 2, 3]).subscribe(console.log);         // [1, 2, 3]  — ONE emission: the array itself
from([1, 2, 3]).subscribe(console.log);       // 1, 2, 3    — THREE emissions
```

`of` treats every argument as an opaque value; `from` unwraps an iterable.

| | **`of`** | **`from`** |
| --- | --- | --- |
| Arguments | **Many** | **Exactly one** |
| Treats the argument as | **A value to emit** | **A source to iterate** |
| Accepts | Anything | **Array, Promise, Iterable, string, Observable, async iterable** |
| `of([1,2,3])` | One emission: `[1,2,3]` | — |
| `from([1,2,3])` | — | Three emissions |

**What `from` converts** — this is its real purpose:

```typescript
from([1, 2, 3]);                        // Array → 1, 2, 3
from('abc');                            // String → 'a', 'b', 'c'  (strings are iterable)
from(new Set([1, 2]));                  // Set → 1, 2
from(new Map([['a', 1]]));              // Map → ['a', 1]
from(fetch('/api/orders'));             // Promise → the resolved value, then complete
from(someGeneratorFunction());          // Generator → each yielded value
from(anotherObservable$);               // Observable → passthrough
```

**The practical uses of each:**

**`of` — supplying a value where an observable is required.** Most often in `catchError` as a fallback, or as a synchronous stub:

```typescript
this.http.get<Order[]>('/api/orders').pipe(
  catchError(() => of([]))               // recover with an empty array
);

// Avoiding a request when there is nothing to search for
switchMap(term => term.length >= 3 ? this.service.search(term) : of([]))

// A stub in a test
orderService.getAll.and.returnValue(of([{ id: 1 } as Order]));
```

**`from` — converting a promise into an observable**, which is the most common real use in Angular:

```typescript
// Bringing a promise-based API into an RxJS pipeline
from(navigator.clipboard.readText()).pipe(
  map(text => text.trim()),
  catchError(() => of(''))
).subscribe(...);

// A third-party SDK that returns promises
from(this.stripe.confirmPayment(secret)).pipe(
  switchMap(result => this.http.post('/api/payments/confirm', result))
);
```

**`from` to fan an array out into individual emissions**, so each element can be processed through the pipeline:

```typescript
// Fetch each order individually, at most 3 requests in flight
from(orderIds).pipe(
  mergeMap(id => this.http.get<Order>(`/api/orders/${id}`), 3),
  toArray()
).subscribe(orders => console.log(orders));
```

That pattern — `from(array)` then `mergeMap` with a concurrency limit then `toArray()` — is a genuinely useful thing to know, and it is only possible because `from` emits elements individually.

**Two subtleties worth mentioning:**

**1. `of` is synchronous.** It emits immediately on subscribe, before the subscribe call returns:

```typescript
console.log('before');
of(1).subscribe(v => console.log(v));    // logs 1 HERE, synchronously
console.log('after');
// Output: before, 1, after
```

`from(promise)` is necessarily asynchronous, because promises always resolve on the microtask queue. That difference can matter in tests and in `ExpressionChangedAfterItHasBeenChecked` scenarios. `of(1).pipe(delay(0))` or `asyncScheduler` makes `of` async if you need it.

**2. `from(promise)` versus `defer`.** A promise is **eager** — it starts executing when created, so `from(fetch(...))` has already fired the request before anyone subscribes, and the laziness of the observable is an illusion:

```typescript
const eager$ = from(fetch('/api/orders'));         // the request is ALREADY in flight
const lazy$ = defer(() => fetch('/api/orders'));   // fires only on subscribe, per subscriber
```

`defer` restores true laziness, and it also re-executes per subscription, which `from(promise)` cannot.

**The related creation operators worth naming as context:** `EMPTY` (complete immediately with no value), `NEVER` (never emit or complete), `throwError` (error immediately), `range(1, 5)`, `interval`, `timer`, `fromEvent` — and `of` and `from` are simply the two for turning existing values into a stream.

@@@ ng-36 @@@

**The `async` pipe subscribes to an observable or promise, unwraps the emitted value for the template, and — critically — unsubscribes automatically when the component is destroyed.**

```typescript
@Component({
  template: `
    <div *ngFor="let order of orders$ | async">{{ order.id }}</div>
  `
})
export class OrderListComponent {
  orders$ = inject(OrderService).getAll();     // no subscribe, no ngOnDestroy
}
```

**The four things it does:**

1. **Subscribes** on first render.
2. **Unwraps** each emitted value so the template sees the value rather than the observable.
3. **Marks the component for check** when a value arrives, which is what makes it work with `OnPush`.
4. **Unsubscribes** on destroy — automatic cleanup.

**Compare it with the manual equivalent**, which is the argument for using it:

```typescript
// Manual — 12 lines, and easy to get wrong
export class OrderListComponent implements OnInit, OnDestroy {
  orders: Order[] = [];
  private sub?: Subscription;

  ngOnInit(): void {
    this.sub = this.service.getAll().subscribe(o => this.orders = o);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();          // forget this and you leak
  }
}

// With the async pipe — 1 line, and cannot leak
export class OrderListComponent {
  orders$ = inject(OrderService).getAll();
}
```

**Why it is the recommended approach:**

**1. No memory leaks.** Forgetting to unsubscribe is the most common Angular memory leak, and the pipe removes the possibility entirely.

**2. It works correctly with `OnPush`.** The pipe calls `markForCheck()` on emission, so an `OnPush` component updates when its observable emits. Assigning to a field from a manual subscription in an `OnPush` component does **not** update the view unless you call `markForCheck()` yourself — a genuinely confusing bug that the pipe avoids.

**3. Less code and clearer intent** — the template declares what it depends on.

**The `as` syntax is essential**, because each `| async` is a **separate subscription**:

```html
<!-- BAD: three subscriptions to a cold observable = THREE HTTP requests -->
<div *ngIf="order$ | async">
  {{ (order$ | async)?.id }} — {{ (order$ | async)?.total }}
</div>

<!-- GOOD: one subscription, aliased to a local variable -->
<div *ngIf="order$ | async as order">
  {{ order.id }} — {{ order.total }}
</div>

<!-- Modern control flow -->
@if (order$ | async; as order) {
  <div>{{ order.id }} — {{ order.total }}</div>
}
```

This is a real bug people ship, and understanding it requires knowing that `HttpClient` observables are **cold** — each subscription triggers its own request. `shareReplay(1)` on the source is the other half of the fix.

**Handling loading and error states**, since the pipe alone gives you `null` before the first emission:

```typescript
readonly vm$ = this.service.getAll().pipe(
  map(orders => ({ orders, loading: false, error: null as string | null })),
  startWith({ orders: [] as Order[], loading: true, error: null }),
  catchError(err => of({ orders: [] as Order[], loading: false, error: err.message }))
);
```

```html
@if (vm$ | async; as vm) {
  @if (vm.loading) { <app-spinner /> }
  @else if (vm.error) { <p class="error">{{ vm.error }}</p> }
  @else { @for (o of vm.orders; track o.id) { <app-order-card [order]="o" /> } }
}
```

That "view model as a single observable" pattern gives you one subscription and one place for all three states, which is much cleaner than three separate fields.

**Combining several streams into one:**

```typescript
readonly vm$ = combineLatest({
  orders: this.orderService.getAll(),
  user: this.auth.currentUser$,
  filter: this.filter$
}).pipe(
  map(({ orders, user, filter }) => ({
    orders: orders.filter(o => filter === 'ALL' || o.status === filter),
    canEdit: user?.roles.includes('ADMIN') ?? false
  }))
);
```

**The details worth knowing:**

- **It is an impure pipe** (`pure: false`), which it must be — a pure pipe only re-runs when its input reference changes, and the observable reference never changes while its values do.
- **It emits `null` initially**, before the first value, hence `?.` or an `@if` guard. `startWith` gives you a real initial value if you prefer.
- **It works with promises too**, not just observables.
- **`| async` in a `*ngFor` expression** is fine — one subscription for the loop.

**The modern alternative worth mentioning:** `toSignal()` converts an observable into a signal, giving synchronous reads with no pipe and no `null` handling:

```typescript
export class OrderListComponent {
  orders = toSignal(inject(OrderService).getAll(), { initialValue: [] as Order[] });
}
```

```html
@for (order of orders(); track order.id) { <div>{{ order.id }}</div> }
```

`toSignal` handles subscription and cleanup exactly as the pipe does, but the value is synchronously readable in TypeScript as well as the template, and there is no `null` initial state if you supply `initialValue`. In new code that is increasingly the better choice; the `async` pipe remains correct, idiomatic, and what most codebases use.

@@@ ng-37 @@@

**A `ReplaySubject` is a `Subject` that buffers emitted values and replays them to every new subscriber.** You choose how many values to keep, and optionally for how long.

```typescript
const subject = new ReplaySubject<string>(2);      // buffer the last 2 values

subject.next('a');
subject.next('b');
subject.next('c');

subject.subscribe(v => console.log('A:', v));      // A: b, A: c — the last two, immediately
subject.next('d');                                  // A: d

subject.subscribe(v => console.log('B:', v));      // B: c, B: d — a late subscriber also gets them
```

**The constructor arguments:**

```typescript
new ReplaySubject<T>(bufferSize?, windowTime?, scheduler?)

new ReplaySubject<string>()          // buffer EVERYTHING — unbounded, watch memory
new ReplaySubject<string>(1)         // the last value only — similar to BehaviorSubject
new ReplaySubject<string>(5)         // the last 5
new ReplaySubject<string>(10, 5000)  // the last 10, but only if under 5 seconds old
```

**Comparison with the other subject types** — the distinction is the point of the question:

| | Initial value | Replays to new subscriber | Synchronous `.value` |
| --- | --- | --- | --- |
| **`Subject`** | No | **Nothing** | No |
| **`BehaviorSubject`** | **Required** | The **current** value (always exactly one) | **Yes** |
| **`ReplaySubject(n)`** | No | The **last n** values | No |
| **`AsyncSubject`** | No | The **final** value, only on complete | No |

**`ReplaySubject(1)` versus `BehaviorSubject`** is the comparison worth being precise about, because they look interchangeable and are not:

```typescript
const behavior = new BehaviorSubject<string>('initial');
behavior.subscribe(v => console.log(v));      // 'initial' — there is always a value
console.log(behavior.value);                   // synchronous access works

const replay = new ReplaySubject<string>(1);
replay.subscribe(v => console.log(v));         // NOTHING — nothing has been emitted yet
// replay.value                                // does not exist
```

Three differences: a `BehaviorSubject` **requires an initial value** so subscribers always receive something; a `ReplaySubject(1)` emits nothing until the first `next()`; and only `BehaviorSubject` exposes `.value` for a synchronous read. There is also a subtle behaviour after completion — a completed `ReplaySubject` still replays its buffer to new subscribers, while a completed `BehaviorSubject` does not replay its value.

The choice therefore comes down to: **`BehaviorSubject` when there is a sensible initial state** (the current user is `null`, loading is `false`), and **`ReplaySubject(1)` when there is no meaningful initial value** and "no value yet" is genuinely different from "the value is null".

**Where `ReplaySubject` is the right tool:**

**1. Caching an HTTP result — and this is really what `shareReplay` does internally:**

```typescript
@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly config = new ReplaySubject<AppConfig>(1);
  readonly config$ = this.config.asObservable();

  constructor(private http: HttpClient) {
    // One request; every subscriber, whenever they arrive, gets the result
    this.http.get<AppConfig>('/api/config').subscribe(c => this.config.next(c));
  }
}
```

Any component subscribing at any point in the application's life receives the config immediately, without a second request. There is no sensible initial value, so `ReplaySubject(1)` is more honest than a `BehaviorSubject` with a fake default.

**2. Keeping recent history** — a message log, recent notifications, a debug buffer:

```typescript
@Injectable({ providedIn: 'root' })
export class ChatService {
  // A newly opened chat window shows the last 50 messages
  private readonly messages = new ReplaySubject<Message>(50);
  readonly messages$ = this.messages.asObservable();

  receive(message: Message): void { this.messages.next(message); }
}
```

**3. A time-windowed buffer** — recent events only:

```typescript
// Errors from the last 30 seconds, for a diagnostics panel
private readonly recentErrors = new ReplaySubject<AppError>(20, 30_000);
```

**4. The `destroy$` pattern with replay semantics**, so a subscription created after destruction still terminates immediately:

```typescript
private readonly destroy$ = new ReplaySubject<void>(1);
ngOnDestroy() { this.destroy$.next(); this.destroy$.complete(); }
```

Using `ReplaySubject(1)` rather than `Subject` here is a small robustness improvement: a late `takeUntil(this.destroy$)` still completes at once.

**The relationship to `shareReplay`**, which is worth stating because it ties the concepts together:

```typescript
readonly orders$ = this.http.get<Order[]>('/api/orders').pipe(
  shareReplay({ bufferSize: 1, refCount: true })
);
```

`shareReplay` is implemented **with a `ReplaySubject`** internally. It subscribes once to the cold source and multicasts through the replay subject, which is exactly the manual pattern above expressed as an operator. In practice `shareReplay` is what you should reach for when caching a stream, and a `ReplaySubject` when you need to push values in yourself.

**The one caution: memory.** `new ReplaySubject()` with no `bufferSize` buffers **every value forever**, which on a high-frequency stream is an unbounded memory leak. Always specify a buffer size, and consider `windowTime` for long-lived streams. `refCount: true` on `shareReplay` matters for the same reason — without it, the subscription to the source is never released even when every subscriber has gone.

@@@ ng-38 @@@

Operators are pure functions that take an observable and return a new one. They compose inside `pipe()`. I would organise them by what they do.

**Transformation:**

```typescript
map(order => order.total)                      // transform each value
pluck('customer', 'name')                      // deprecated; use map(o => o.customer.name)
scan((acc, v) => acc + v, 0)                   // like reduce, but emits each intermediate result
reduce((acc, v) => acc + v, 0)                 // emits ONE result, on complete
toArray()                                      // collect all emissions into a single array
bufferTime(1000)                                // batch emissions into arrays by time
pairwise()                                      // emit [previous, current]
```

**Filtering:**

```typescript
filter(order => order.status === 'PENDING')
first()  /  last()
take(5)  /  takeLast(3)
takeUntil(this.destroy$)                        // complete when another observable emits
takeWhile(v => v < 10)
skip(1)  /  skipUntil(ready$)
distinctUntilChanged()                          // ignore consecutive duplicates
distinctUntilKeyChanged('id')
debounceTime(300)                               // wait for a quiet period
throttleTime(1000)                              // at most one value per interval
auditTime(1000)  /  sampleTime(1000)
```

**Flattening — the most important group, and the one interviewers focus on:**

| Operator | On a new inner observable | Use for |
| --- | --- | --- |
| **`switchMap`** | **Cancels** the previous | **Search / typeahead, navigation** — only the latest matters |
| **`mergeMap`** | Runs **concurrently** | Independent parallel work — file uploads |
| **`concatMap`** | **Queues**, preserving order | **Order-sensitive** writes — sequential saves |
| **`exhaustMap`** | **Ignores** new ones until the current finishes | **Preventing double submission** |

```typescript
// switchMap — the typeahead. Cancels stale requests, so no race conditions.
this.searchControl.valueChanges.pipe(
  debounceTime(300),
  distinctUntilChanged(),
  switchMap(term => this.service.search(term))
);

// concatMap — each save completes before the next starts
this.saveQueue$.pipe(concatMap(order => this.service.save(order)));

// exhaustMap — a double-clicked submit button fires only one request
this.submitClicks$.pipe(exhaustMap(() => this.service.create(this.form.value)));

// mergeMap with a concurrency limit
from(fileList).pipe(mergeMap(file => this.upload(file), 3));
```

**Choosing between these four is the classic RxJS interview question**, and the one-line rule is: `switchMap` when only the latest result matters, `concatMap` when order matters, `mergeMap` when neither does, `exhaustMap` when you want to ignore input while busy. Note that `switchMap` is **wrong for writes** — cancelling a half-sent POST leaves indeterminate server state.

**Combination:**

```typescript
combineLatest([a$, b$])            // emits when ANY emits, after all have emitted once
forkJoin({ a: a$, b: b$ })         // waits for ALL to COMPLETE, then emits once — like Promise.all
zip(a$, b$)                        // pairs emissions by index
withLatestFrom(other$)             // sample another stream when this one emits
merge(a$, b$)                      // interleave emissions from several streams
concat(a$, b$)                     // b$ only after a$ completes
race(a$, b$)                       // whichever emits first wins
startWith(initialValue)            // emit a value up front
```

`forkJoin` versus `combineLatest` is worth stating precisely: `forkJoin` requires every source to **complete** and emits once, so it is right for parallel HTTP calls; `combineLatest` emits on **every** change and never needs completion, so it is right for combining ongoing state such as a filter plus a data stream. A common bug is using `forkJoin` with a stream that never completes — it simply never emits.

**Error handling and utility:**

```typescript
catchError(err => of(fallback))                 // intercept and replace
retry({ count: 3, delay: 1000 })                // resubscribe on error
finalize(() => this.loading = false)            // cleanup on any termination
timeout(5000)
tap(v => console.log(v))                        // side effects WITHOUT changing the stream
delay(1000)
defaultIfEmpty([])
shareReplay({ bufferSize: 1, refCount: true })  // multicast and cache
share()
```

**A realistic pipeline**, showing several working together:

```typescript
readonly results$ = this.searchControl.valueChanges.pipe(
  map(term => term?.trim() ?? ''),
  debounceTime(300),                            // wait for typing to pause
  distinctUntilChanged(),                       // skip unchanged terms
  filter(term => term.length === 0 || term.length >= 3),
  tap(() => this.loading = true),
  switchMap(term =>                             // cancel the previous request
    (term ? this.service.search(term) : of([])).pipe(
      retry({ count: 2, delay: 500 }),
      catchError(() => of([])),                 // INSIDE switchMap, so the outer stream survives
      finalize(() => this.loading = false)
    )
  ),
  shareReplay({ bufferSize: 1, refCount: true })
);
```

**The two subtleties worth volunteering, because they distinguish real experience:**

**1. `catchError` placement.** Outside the flattening operator, one error terminates the whole stream permanently — so the search box stops working after a single failed request. Inside, only that inner request fails and the outer stream keeps going. This is the most consequential RxJS mistake I have seen in real code.

**2. `tap` is for side effects only.** It is invaluable for logging and for setting loading flags, but state mutation buried in a long `tap` chain is a maintenance problem. And `tap` does not handle errors — `tap({ error })` observes without catching.

**Two more practical notes:** `takeUntilDestroyed()` (Angular 16+) is now the cleanest way to tie a subscription to a component's lifetime, replacing the `destroy$` subject pattern; and `shareReplay` should almost always specify `refCount: true`, or the subscription to the source is never released when the last subscriber leaves, which is a subtle leak.

**If asked to name just a handful**, the ones I use daily are `map`, `filter`, `switchMap`, `catchError`, `tap`, `debounceTime`, `distinctUntilChanged`, `takeUntil`/`takeUntilDestroyed`, `combineLatest`, `forkJoin`, `startWith` and `shareReplay` — those cover the large majority of real Angular code.
