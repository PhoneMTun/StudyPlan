Tokens are the bill. I cut input (tight prompts, less history, less k) and output (`max_tokens`, stop sequences). I route easy traffic to a small model. I cache identical requests. I don't use an agent when a workflow will do.

I set budget alarms. I cap max turns. I batch embeddings. I review the top expensive prompts weekly — usually someone dumped a huge context "just in case."

Cost control is an engineering requirement, not a finance surprise after the invoice.
