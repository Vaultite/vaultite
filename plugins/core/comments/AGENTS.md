## Comments

Comments on a note's text, as in a shared document: the user, agents and a shared folder's guests write them the same
way. A comment sits by a line or a passage (`--find`: text exactly as in the file, the occurrence nearest `--line`) and
gathers replies until someone resolves it. Agents may also suggest a change (`comments suggest`: the passage struck
through, its replacement in the agent's colour; Tab takes it, Esc leaves it) or propose larger ones (`comments propose`:
tracked changes the user takes or leaves one by one; only the user reviews them).

- Signed with `--as` (your name in the app, when several agents work with the user); without it, the companion's name.
- Without `--path`, the note the user is in.
- They show as cards in the note's margin, or with the setting `show: sidebar` in the Comments panel (a dot by each line).
- Kept beside the note in `.vaultite/plugins/comments/files/<note path>.json` (`comments`, and the last 30 resolved as
  `past`); they follow the note as it's edited, renamed or moved. One whose text is gone stays by its last line, marked
  so; a suggestion whose text is gone goes.
- The user's reply to an agent's comment, and their verdict on its suggestion or proposal, reach the companion's agents
  as moments (`vau docs companion`).
