I assume they happen. Containment: RAG with forced citations, refuse when retrieval is weak, structured outputs, no side-effect tools without HITL.

Detection: user reports, sampling, evals that include "not in docs" questions, checking that cited chunk ids actually exist.

I don't try to "detect hallucination" with one magic score as the only gate. I make the product not need to invent facts. If the business wants a chatty brand voice, that comes after grounding.
