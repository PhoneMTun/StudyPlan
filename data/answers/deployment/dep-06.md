> "**Two approvals** on my team, and at least one had to be from a senior developer or the team lead. For a hotfix going straight to production we still required two, but we treated it as expedited rather than optional — reviews skipped under pressure are how you cause the second incident."

**The common configurations**, so you can recognise whichever the interviewer's team uses:

| Policy | Typical context |
| --- | --- |
| **1 approval** | Small teams, or low-risk changes |
| **2 approvals** | The most common on mid-size teams; the standard answer |
| **2 approvals, one senior** | Where mentoring and standards matter |
| **Code owners required** | Large codebases, where a `CODEOWNERS` file routes review to the team that owns the touched files |

The mechanism worth naming is GitHub **branch protection**: `main` and `develop` are protected, so you cannot push directly, the required status checks must pass, the required number of approvals must be present, and stale approvals are dismissed when new commits are pushed.

**What reviewers actually looked for**, which is the more interesting follow-up and where you can show judgement:

- **Correctness and edge cases** — nulls, empty collections, boundary conditions.
- **Tests.** New logic without a test was the most common reason for a change request on our team.
- **Security** — is user input validated, are queries parameterised, is authorisation enforced at the service layer and not only the controller, is anything sensitive being logged.
- **Consistency with existing conventions**, rather than a reviewer's personal style preferences.
- **Performance** — the N+1 query problem was the single most common issue we caught, since a lazy association touched in a loop is invisible until it is in production with real data.
- **Error handling** — are exceptions translated to the right status codes, is anything swallowed.

**Two things worth saying about review culture**, because they show maturity:

**Small pull requests get better reviews.** A 40-line PR gets genuine scrutiny; a 2,000-line PR gets "LGTM". If a story is large, splitting it into several PRs produces better outcomes than one big one.

**Comments should be phrased as questions, and distinguish blocking from optional.** "Should this handle a null address?" is more productive than "this is wrong", and prefixing non-blocking suggestions with "nit:" means the author knows what actually needs changing. Automated formatting and linting in the pipeline also keeps review focused on logic rather than whitespace.
