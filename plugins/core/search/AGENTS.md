## Search
Finding files, in the app and for you. The quick switcher (⌘O, the sidebar's search field) finds things by name
(files, pages, people, notes, books, tags, running terminals, machines: whatever the plugins that are on add) and, under
"In files", files with the words inside them; a path with a part that starts with a dot (`.vau/ag`) finds hidden files; the search tab (`view:search/<query>`) shows every matching line. Both,
`vau search` and `GET /api/search?q=` read the usual Markdown apps' search syntax:
- Plain words: every word in the file's name or text, any order, any case; a word matches part of a word.
- `"a phrase"` together, `-word` without it, `a OR b` either, `( )` groups, `/regex/` a regular expression.
- `file:` in the file's name, `path:` in its path (folders too), `content:` in its text only, `tag:#project` tagged
  (nested ones too), `type:person` of that type, `folder:Notes` in that folder or one inside it, `line:(a b)` on one
  line, `block:(a b)` in one paragraph, `section:(a b)` under one heading, `task:x` / `task-todo:x` / `task-done:x` in
  a task (ticked or not; nothing after the colon: any), `match-case:X` / `ignore-case:x`, `[status]` has a property,
  `[status:seed]` its value has it (`[status:seed OR exploring]`).
- `GET /api/search?q=...&lines=5` adds each file's matching lines (numbered as the file's, frontmatter counted);
  `&context=N` lines around them, `&folder=Notes`, `&path=<file>` that file alone, `&sort=relevance | name | name-desc |
  modified | modified-old | created | created-old`, `&case=1`. `&limit=` files (500 at most) from `&offset=`;
  `&total=1` answers `{results, files, lines}`: the page and how many files and lines matched in all. A query it can't
  read is a 400 saying why.
A ```` ```query ```` fence in a note is a search embedded there (Obsidian's syntax: its text is the query, its lines
joined): drawn as the files it finds, each with its first matching lines, kept up to date as files change (the first 30
files; Open in search shows them all). `vau render` gives them as a list of links.
The search tab's options (match case, sort, collapse results, more context, explain search terms) are its settings,
below.
