I treat the prompt as a small program with roles.

**System** is standing orders: who you are, what you must not do, output format. It should be stable and versioned.

**User** is this request.

**Assistant** is previous model turns, if I keep history.

**Tool** messages are results I got back from functions I actually ran.

I keep policy in the system prompt, not buried in the user text, because user text is untrusted — it might contain injection. And I don't put ten pages of rules in system if six of them never fire. Short, testable, and I store the prompt in git so evals can pin a version.
