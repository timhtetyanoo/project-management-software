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

## Export to a workbook

**The problem.** People who will not open the tool still have to read the
requirements, and the traceability matrix is a deliverable in its own right.
Markdown files in a folder do not travel to them.

**Decided.** One **xlsx workbook**, not CSV: a folder of CSVs has no
relationship between its files, no matrix, and mangles the long text that
descriptions and scenarios are full of. A sheet per artifact, a row per item,
ids in every sheet so anything can be joined back.

What each sheet holds, as decided:

- **Trade-off analyses** — one sheet each, laid out as the table is in the app:
  criteria down the side, options across the top, weights, scores, totals. The
  decision's row links to its sheet rather than carrying the analysis inline.
  Totals as formulas, so a weight can be changed in the workbook and the
  numbers follow.
- **Decisions** — the story as **one sentence** in one column, not six columns.
  The **log is left out** entirely.
- **Tests** — **one column** for the description, whether it is prose or a
  scenario. No separate Given, When and Then columns.
- **Concepts** — their **relations and attributes are left out**. The concept
  list itself is enough; the model is a diagram, and a diagram is not a
  spreadsheet.
- **Links** — every trace link as `from, link, to`, and a **Requirements ×
  Tests** matrix with ticks, since that is the artefact people ask for. Empty
  rows are the coverage gaps and should be shaded.

**Smaller decisions already taken.** Requirements stay one sheet with a Kind
column and AutoFilter rather than three sheets. A concern's derived priority is
written as its effective value, with a column saying whether it was set by
hand. `@` references read as the item's title, as they do on a card. Dates are
real dates, not strings. Markdown in a description is left as typed.

**Still open.** Whether to include a sheet of what the check reports; where the
button lives (the project card, or a page of its own); what happens on a
re-export — overwrite the file, or write a new one beside it. And nothing comes
back: this is an export, not a round trip. Editing the workbook changes nothing
in the project, and that should be said plainly wherever the button is.

## Parked

- **A ticket key on requirements** — an optional field naming the user story a
  requirement came from, so the tool can point at the backlog without holding
  it. Deliberately not built: user stories and their acceptance criteria stay in
  whatever runs the sprint.
