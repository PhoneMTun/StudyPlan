RAG means Retrieval-Augmented Generation. I retrieve relevant pieces of *our* data, then I ask the model to answer using those pieces.

I use it when the truth lives in documents, tickets, or a database the model was never trained on, or that change after the model's cutoff. Stuffing the whole corpus into the prompt doesn't scale — context window, cost, and the model gets lost.

I would not use RAG for "write a polite email" with no private facts. I would use RAG for "what is our refund policy for EU orders?" That's a lookup problem plus generation, not a trivia problem.
