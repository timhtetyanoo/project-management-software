# Later

Things worth building, written down when they came up rather than when they are
wanted. Each says what the problem is, not how to code it; the how is decided
when it is picked up.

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
