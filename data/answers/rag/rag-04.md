Chunking is cutting documents into pieces small enough to retrieve and small enough to fit in the prompt.

Too big: the vector is a blur and you pull in extra noise. Too small: you lose the sentence that had the actual rule. I usually split on headings and paragraphs first, then token size with a little overlap so a sentence isn't cut in half.

I keep metadata: title, url, product, date. A chunk without a source is a hallucination waiting to happen. If a PDF is a table, naive character split will destroy it — I'd parse tables on purpose.

Bad chunking shows up as "the answer is in the doc but we never retrieved it." That's the first thing I inspect, not the temperature.
