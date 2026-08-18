The task is small, so the interesting part is not making it work — it's handling loading, errors, and cleanup properly, and knowing why each piece is there.
I'd start by saying I'd fetch on mount with `useEffect` and an empty dependency array.
I'd track three explicit states — loading, error, and data — and use `AbortController` in the cleanup function so a slow request doesn't update state after unmount.
While typing I'd call out that `fetch` does not reject on 404 or 500 — you must check `response.ok` yourself.
I'd also say `key={comment.id}` must be a stable id from the data, not the array index.
If asked to improve it, my first refactor is extracting a custom hook so the component becomes purely presentational.
The rest of this answer is the working code I'd type while saying that.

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
