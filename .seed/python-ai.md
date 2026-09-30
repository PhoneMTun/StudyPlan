@@@ py-01 @@@
The language is the easy part. The ecosystem is the point.

AI libraries, notebooks, FastAPI examples, LangGraph — they're Python-first. Java can call LLM APIs just fine, and I would in a Spring shop. For this role I practice Python because that's how the code on GitHub looks and that's how I'll pair in the interview.

What stays the same: types if I use them, tests, package boundaries, Docker, logs. What changes: whitespace instead of braces, `None` instead of `null`, packaging with `uv` or `poetry` instead of Maven, and a culture that will happily pass dicts around until you put Pydantic on the edge.

I'd tell the interviewer I write Python like a Java engineer: explicit, typed at the boundaries, no clever one-liners in production.

@@@ py-02 @@@
Python doesn't have a single `pom.xml` story. A **virtualenv** isolates deps per project, like a project-local Maven repo plus a JDK version.

I like **uv** or **poetry** for lockfiles. `requirements.txt` plus `pip install` works until two projects need different `pydantic` versions.

`pyproject.toml` is the closest thing to a pom: name, version, deps. I pin versions in a lockfile for Docker builds. I would not install packages globally on a laptop and call that reproducible.

@@@ py-03 @@@
Type hints are optional in Python, which is the trap. I still write them, especially on public functions.

Pydantic is the DTO plus Bean Validation. I define a model, it parses JSON, it rejects bad types.

```python
from pydantic import BaseModel, Field

class RefundRequest(BaseModel):
    order_id: str
    amount_cents: int = Field(gt=0)

def refund(req: RefundRequest) -> None:
    ...
```

FastAPI uses these models as request bodies. That's `@Valid @RequestBody` in Spring. For LLM structured output I use the same models so the schema is one source of truth.

@@@ py-04 @@@
`@dataclass` is a simple record: fields, maybe `__post_init__`. No validation unless I add it.

Pydantic validates and serializes. That's what I want at HTTP and LLM boundaries.

Java `record` is closer to dataclass. `record` plus Bean Validation is closer to Pydantic. I don't use a dataclass as my API contract if money or authz is involved.

@@@ py-05 @@@
FastAPI is a Python web framework that feels like Spring MVC with less XML history. You declare a path function, type the parameters, return a Pydantic model, and you get OpenAPI for free.

```python
@app.get("/orders/{order_id}")
def get_order(order_id: str, user: User = Depends(auth)) -> Order:
    return repo.get(order_id, tenant=user.tenant)
```

`Depends` is DI-lite — like a small Spring component. Uvicorn is the embedded server, like Boot's Tomcat. I'd still put a gateway, auth, timeouts, and health checks in front. FastAPI doesn't replace architecture. It replaces "I need a typed HTTP API quickly."

@@@ py-06 @@@
`async def` plus `await` is cooperative concurrency on one thread — an event loop. You await I/O: the LLM HTTP call, Redis, the vector DB.

That's closer to Node or WebFlux than to `new Thread()`. `CompletableFuture` is a task that might run on a pool. Python async will *block the whole loop* if you accidentally do `time.sleep` or a sync SDK call inside `async def`. That's the classic bug.

For LLM apps, async matters because you wait on tokens a lot. I'd use the async OpenAI client and not block FastAPI workers on a sync `requests.get`.

@@@ py-07 @@@
Comprehensions are Python's compact map/filter.

```python
ids = [c.id for c in chunks if c.score > 0.3]
```

That's a stream. Fine for a few lines. I don't nest three comprehensions and call it readable. If the logic needs a name, it's a `for` loop or a function — same as I wouldn't chain twelve `stream()` ops to look clever.

@@@ py-08 @@@
**None** is `null`. Forgetting it is `NoneType` has no attribute.

**Mutable default arguments** — `def f(xs=[])` — that list is shared across calls. Java doesn't have that footgun. I use `None` and assign `[]` inside.

The **GIL** means one Python thread runs bytecode at a time. Threads are OK for I/O waits; CPU-bound work wants processes. For an LLM API service I'm I/O bound, so async or a thread pool waiting on HTTP is fine.

Also: Python is not Java's memory model. I don't assume `volatile` semantics. I keep shared state in Redis or a DB.

@@@ py-09 @@@
I split tests into two piles.

Unit: my chunker, my ACL filter, my tool authz. I mock the LLM. Pytest, `unittest.mock`, fixtures. No tokens spent in CI for those.

Eval: a golden set of questions and acceptable answers or citations. I run that on demand or nightly because it's slow and flaky if the vendor model changes.

I never assert `response == "exactly this string"` on a free-form generation. I assert schema, citations present, "I don't know" on empty retrieval, and tool *not* called when it shouldn't be. That's how I test a non-deterministic dependency.

@@@ py-10 @@@
Same as a Spring service: Docker image, non-root user, `uvicorn` with a worker count, `/health` liveness, `/ready` for the vector DB, env-based config, structured logs, a request id.

I freeze deps in the image. I do not `pip install` at container start. Secrets in the environment, not in the prompt file in git. Horizontal scale behind a load balancer. For streaming, timeouts and an HTTP/2 or chunked-friendly proxy.

If the rest of the company is JVM, wrapping the Python service behind the same gateway and IAM as everything else is the integration story. The language is an implementation detail of that one container.
