# Later

Things worth building, written down when they came up rather than when they are
wanted. Each says what the problem is, not how to code it; the how is decided
when it is picked up.

## Undo everywhere

**The problem.** The canvas has Undo, and nothing else does. Everywhere else an
edit is final the moment a field is left: retitle an item, clear a date, pick
the wrong value in a dropdown, remove a link, delete an item from its page —
none of it can be taken back. The only way out is the project's git history,
which is not where someone editing a requirement is looking.

This matters more here than in most tools, because everything writes itself
straight to the file as you go. There is no Save to hesitate over, so the
moment of "wait, not that" arrives after the fact.

**What it should cover.** Every edit that reaches a file: an item's fields,
links, tags, story and scenario parts, a log entry, a trade-off cell, creating
and deleting an item, and the canvas actions that already have it.

**What to think about when building it.**

- **One stack, not two.** The canvas keeps its own stack today, deliberately, so
  that drawing actions do not unpick something typed in a drawer. If Undo
  becomes global, that reasoning has to be revisited rather than ignored: a
  single stack in document order is probably right, with the canvas's own stack
  folded into it.
- **A step is what a person did**, not what the file did. Deleting a selection
  of boxes is one step, as it already is. Typing a description and leaving the
  field is one step, not one per keystroke.
- **The file can change underneath.** Another editor, or another window, can
  write between an edit and its undo. An undo that blindly restores an old copy
  would throw that away; it should either refuse or say so.
- **Deleting an item takes its inbound links with it**, and restoring already
  puts them back — that is the shape every other undo entry should follow: keep
  what was taken, not a description of it.
- **Say it happened.** A bar after a delete, with Undo in it, is worth more than
  a shortcut nobody discovers. Cmd-Z should work as well.

## Parked

- **A ticket key on requirements** — an optional field naming the user story a
  requirement came from, so the tool can point at the backlog without holding
  it. Deliberately not built: user stories and their acceptance criteria stay in
  whatever runs the sprint.
