They are different ways to score distance. Cosine cares about angle, so length-normalized embeddings compare direction. L2 is Euclidean distance. Inner product is common when embeddings are already normalized — then it lines up with cosine.

The practical rule: **use the metric the embedding model was trained for.** Don't mix cosine at index and L2 at query. I don't pick a metric to sound smart; I read the model card and I keep it consistent.
