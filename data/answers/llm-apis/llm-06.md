Streaming means I send tokens to the UI as they generate instead of waiting for the full string.

The metric people feel is **TTFT** — time to first token. A 8-second blank screen feels broken even if total generation is the same. Streaming also lets the user cancel.

On the server I still assemble the final text for logs and for tool-call parsing. Some structured-output paths don't stream well; then I stream a status ("searching docs…") from my own workflow and only stream the model where it's actual prose.
