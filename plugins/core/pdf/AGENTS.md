## PDF reader

Open a PDF directly or use a page link like `[[Guide.pdf#page=7]]`. Embed a page or range with
`![[Guide.pdf#page=4-6|480]]`. An area link adds `&rect=x,y,width,height`, each a fraction of the page,
measured from the upper left at its original rotation. Highlights and comments are links in a neighboring
`Guide — Highlights.md` note. Links from other notes show up in the reader too.

Search and render use the PDF's text layer. The search index skips documents over 64 MiB. Text extraction
stops after 3,000 pages or about 6 million characters. Render a note with a specific page embed to read
that page in a long document. Scans can be transcribed in the reader one page at a time with local English OCR.
Save the transcript as a note for search. Check the recognized text against the original.

Pages follow the vault theme unless you choose Show original colors. Use Annotate → Save edited copy before
closing to keep form edits, drawings, highlighter strokes and typed text. Highlights from a text selection
still go into Markdown. Find Compare PDFs, Recognize text, Export PDF pages and layouts in the command palette.
A hand-drawn signature is only ink. Keep the original for forms and signed documents. Export pages creates
a new document and can lose forms, signatures, links and other document-level data.
