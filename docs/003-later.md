# Later

Things worth building, written down when they came up rather than when they are
wanted. Each says what the problem is, not how to code it; the how is decided
when it is picked up.

## The project half

Parties and activities are built. The other two are declared and empty, and each
needs its own structure worked out — **none of them is only a list of items with
attributes**:

- **Risks** — a register, with exposure from likelihood and impact, and a matrix
  view of those two axes. That is the party map with different axes and different
  quarter names, so it should be the same `map` declaration and no new code.
- **Activities** — built, except for two things deliberately left out. A
  **milestone** has no duration and draws as a diamond; it wants its own kind
  rather than a zero-length activity. And a **dependency** — "B waits on A" —
  would be a relation within the one artifact, drawn as an arrow between bars;
  whether it only draws, or reschedules what follows it, is the question to
  settle before building it.
- **Deliverables** — what is handed over and accepted. The one that may genuinely
  be a plain list, and the natural place for a link across to the product half:
  a deliverable satisfies requirements.

Both questions that were open here are now settled by the parties: a page holds
its items and then whatever else the artifact declares of them, stacked as
sections; a map is attributes on the item, and a plan is a list beside them in
the module. The remaining one is whether a trace link may cross from the project
half to the product half — nothing stops it today, and nothing has needed it.

One thing the parser still does not handle: a `#` heading in a module that is
neither Relations nor the artifact's plan is swallowed into the description of
the item above it. It was doing that before any of this and nothing is lost, but
module-level sections would be better collected as such, with an unknown one
kept verbatim rather than absorbed.

## Somewhere else to run

The engine reads and writes through a `Files` interface — read, write, remove,
and nothing that lists a directory — so a second implementation of three
methods is the whole of what a different host needs. The obvious one is a page
served as a static site, reaching a real folder through a directory handle the
person granted it, which would make the tool a link rather than an install.

What stops that being a decision today is the browsers: directory handles are
Chromium's, Firefox and Safari both hold positions against the API, and a tool
that only opens in Chrome is a tool you cannot hand to a colleague. The seam is
cut; whether to use it is a question about who the tool is for, not about the
code.

Two things such a host would have to answer for itself, since neither is the
engine's: where the folder came from (a picker, and the handle kept somewhere
across visits) and how it notices an edit made outside it. `server.ts` watches
the filesystem for the second; a page would poll, or use a change-observing API
if one ever settles.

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
