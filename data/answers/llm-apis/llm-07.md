"Please return JSON" is not a contract. Models wrap JSON in markdown, forget a comma, or add commentary. Structured outputs means the API constrains the response to a schema — like Bean Validation plus Jackson, but on the model.

```python
from pydantic import BaseModel
from openai import OpenAI

class Ticket(BaseModel):
    title: str
    priority: str
    body: str

client = OpenAI()
completion = client.beta.chat.completions.parse(
    model="gpt-4.1",
    messages=[{"role": "user", "content": "User cannot log in after SSO change"}],
    response_format=Ticket,
)
ticket = completion.choices[0].message.parsed
```

If I can't parse it, I fail the request or retry — I don't regex my way out. That's how I keep a Java-style service boundary around a fuzzy model.
