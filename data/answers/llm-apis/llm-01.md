An LLM is a model that predicts the next tokens given a prompt. In an application I don't run it on my laptop — I call a vendor API, same as I'd call a payments service.

The usual shape is a chat completions (or messages) endpoint. I send a list of messages — system, user, assistant, maybe tool results — and I get text back, or a stream of chunks.

```python
from openai import OpenAI
client = OpenAI()

resp = client.chat.completions.create(
    model="gpt-4.1",
    messages=[
        {"role": "system", "content": "You are a concise internal assistant."},
        {"role": "user", "content": "How do I reset my VPN?"},
    ],
)
print(resp.choices[0].message.content)
```

That's the whole "hello world." Production adds timeout, retries, a request id, token logging, and I never put secrets in the prompt. The model is a dependency, not a database.
