# Project Management Artifacts (`pma`)

A tool for holding the reasoning layer of a project — stakeholders, needs, and
eventually requirements and tests — as linked markdown in your own repo, with the
links typed and checked.

A **workspace** is the folder holding it all, in two halves: **Project** — how the
work is run — and **Product** — what that work builds. They are the two tabs at the
top of the sidebar; everything below today is Product.

An **artifact** is a class of thing the workspace records: Stakeholders, Needs,
Concepts. Each artifact is one markdown file and one page in the UI, and holds
**items** — a single stakeholder, a single need. The artifacts, their fields and
how they link are the tool's, defined once in `src/core/definitions.ts`; every
workspace follows that format and says only what is in it.

The rest of the vocabulary follows
[`docs/002-terminology.md`](docs/002-terminology.md): items carry **attributes**,
are joined across artifacts by **trace links**, and within one by **relations**.
The file formats are in [`docs/001-formats.md`](docs/001-formats.md).

## Running

```bash
npm install
npm run dev      # UI on http://localhost:5173, API on :4321
npm run check    # validate demo/ from the terminal
npm run export   # write demo/ out as an xlsx workbook
```

`npm run dev` serves the UI from a local process with real filesystem access, so
edits made in any editor show up without a refresh.

### Hosted, with the files still on your machine

The same build also runs with no local process at all: served as a static site,
the page asks the browser for a folder and runs the engine itself. Your markdown
never leaves the machine — the page is the only thing that came from the
network. `.github/workflows/pages.yml` publishes it to GitHub Pages; turn Pages
on for the repository first, with GitHub Actions as the source.

There is one build, not two. The page finds out at load time whether anything is
behind it: if nothing answers for the API, there is nothing there but the
browser, and it asks for a folder instead.

**It needs a Chromium browser** — Chrome, Edge, Opera. Reaching a real folder
means `showDirectoryPicker`, which Firefox and Safari have both declined to
implement; the page says so rather than failing at the first click. Two things
the hosted version does not do: it cannot browse for a folder by path, because a
folder arrives as a grant rather than as a path, and it cannot watch the
filesystem, so an edit made in an editor is noticed by checking modification
times rather than at once.

## Layout

| Path | What |
|------|------|
| `src/core/` | The engine. The tool's definitions, and loading, checking and writing a workspace against them. Touches no filesystem: it reads and writes through the `Files` interface it declares. |
| `src/host/` | What the engine needs from this machine: `Files` on `node:fs`, browsing for a folder, and which folders have been opened. |
| `src/server.ts` | Local HTTP API + change long-poll. |
| `src/cli.ts` | `pma check <path>`, `pma export <path> [file]`. |
| `src/export.ts` | The workspace as an xlsx workbook, for people who will not open the tool. |
| `ui/` | React app. Talks to the API; holds no model logic. |
| `demo/` | A workspace to develop against: the Tuevaart pound lock renewal, with items in every artifact so each screen can be seen working. Test data, not a self-model. |
| `docs/` | Design record: brainstorm, formats, terminology, and what is left for later. |

**The rule:** nothing in `server.ts`, `cli.ts` or `ui/` may name an artifact or know
a rule about one. The screens read the definitions; if something needs a rule, it
belongs in `src/core/`.

**And its other half:** nothing in `src/core/` may import a node builtin. The
engine says what it needs of a disk — read a file, write a file, take a file
away — and is handed something that can do it. That is what keeps it an engine
rather than a program, and it is what would let the same code run somewhere with
no `node:fs` to import.

## What works

- A workspace is a folder with `.pma/workspace.yaml` — its name, nothing more. Modules
  appear as artifacts gain items.
- **Product:** Stakeholders, Needs, Requirements (functional, quality, constraint),
  Concerns, Decisions, Tests and Concepts, each as a sortable, filterable table, with
  a traceability view across the chain. Concepts also as a UML-style diagram with
  drawing, relations, multiplicity, zoom, pan and saved views.
- Items have fixed numbers (`N-1`, `C-3`) as their identity; nothing renumbers, and a
  number is never given out twice.
- Trace links (a need's stakeholder) and relations (between concepts) are checked
  against the definitions; relations read from either end.
- **Project:** Parties, as a register with a stakeholder map and a communication
  plan. Activities, as a work breakdown that nests to any depth with a Gantt
  chart that drags, zooms, rolls summaries up from their parts and colours each
  bar by how it stands against today. Risks, as a register: two five-point
  scales, a level that is the matrix of them, a mitigation and a contingency,
  and — for the ones that happen — the actions taken and the findings.
  Deliverables, each optionally out of an activity, keeping the series of
  forecasts that draws a milestone trend analysis.
- Tags and `@artifact.tag` references in prose, project-wide undo, ⌘K to jump to
  anything, light and dark, and an xlsx export.

## Not built yet

Milestones of their own, dependencies between activities, suspect links and the
baseline; see [`docs/003-later.md`](docs/003-later.md).
