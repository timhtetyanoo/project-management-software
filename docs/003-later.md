# Later

Things worth building, written down when they came up rather than when they are
wanted. Each says what the problem is, not how to code it; the how is decided
when it is picked up.

## The project half

Its four artifacts are declared and empty. Each needs its own structure worked
out, and the point of writing this down now is that **none of them is a list of
items with attributes**, which is the only shape the format currently has:

- **Parties (Stakeholders)** — a register, plus a map of the parties against
  influence and interest, plus what you intend to tell whom and how often. Three
  things on one page. The map is a chart whose axes are two attributes, which is
  not the concept canvas: nothing is placed by hand, position *is* the data.
- **Risks** — a register the same way, with exposure from likelihood and impact,
  and a matrix view of the same two axes. Likely the same machinery as the party
  map, which is a reason to design the two together.
- **Activities** — phases, tasks and milestones with dates and dependencies. The
  dependencies are relations within one artifact, which exists; the timeline is a
  view laid out by date rather than by saved position, which does not.
- **Deliverables** — what is handed over and accepted. The one that may genuinely
  be a plain list, and the natural place for a link across to the product half:
  a deliverable satisfies requirements.

Two questions to settle before building any of it: whether a page can hold
something other than its items (a chart, a plan) and how that is written to the
module; and whether a trace link may cross from the project half to the product
half, which nothing stops today but nothing has needed either.

## Known costs

### The workbook dependency

Writing a real `.xlsx` needs a library, and `exceljs` is the one in use. Two
things to know before this is hosted anywhere:

- **Size.** 22 MB in `node_modules`, against two small runtime dependencies
  otherwise. It is used only when exporting, on the server, and never reaches
  the browser bundle — but it does land in any image or bundle built from
  `package.json`, so a deployment that cares about size will notice it.
- **Advisories.** `npm audit` reports two moderate ones against its transitive
  `uuid`: a missing bounds check that only bites when a buffer is handed to
  `uuid` to write into, which nothing here does. Harmless today; it will keep
  appearing in audit output, and a policy that fails a build on any advisory
  will fail on this.

**If either becomes a problem**, the way out is to write the file directly:
`.xlsx` is a zip of XML parts, so a few hundred lines covers sheets, widths,
a header style, date formats, formulas, an internal hyperlink and AutoFilter —
which is everything the export uses. Splitting it out behind the same
`workbookOf(workspace)` would keep `src/export.ts` and its callers as they are.
The reason not to do it today is verification: a malformed workbook is refused
by Excel without saying why, and `exceljs` can read back what it writes.

## Parked

- **A ticket key on requirements** — an optional field naming the user story a
  requirement came from, so the tool can point at the backlog without holding
  it. Deliberately not built: user stories and their acceptance criteria stay in
  whatever runs the sprint.
