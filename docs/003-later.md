# Later

Things worth building, written down when they came up rather than when they are
wanted. Each says what the problem is, not how to code it; the how is decided
when it is picked up.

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
