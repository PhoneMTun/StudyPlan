Users feel **time to first token** more than total time. Streaming fixes the blank-screen problem.

Then: smaller model, shorter prompts, fewer retrieved chunks, prompt caching if the vendor supports it, skip the LLM when retrieval is empty, don't run a 10-step agent for a FAQ.

I would not start with a custom CUDA kernel. I'd start by measuring where the seconds go — retrieval vs model vs my app. That's the same performance habit as a slow Spring endpoint: profile before rewrite.
