Tokens are the pieces the model reads and writes — roughly words or word-pieces, not always whole words. You pay for input tokens plus output tokens. Latency also grows with output length.

The context window is the max tokens of prompt + response the model will accept. If my RAG dump plus the question is too big, the API errors or I have to truncate, and then the model never saw the truncated docs.

So when I design a feature I budget tokens like I'd budget payload size: keep the system prompt tight, retrieve only the chunks I need, cap `max_tokens`, and watch cost per request in logs. A "smart" prompt that pastes a 200-page PDF is just an expensive, slow, truncated request.
