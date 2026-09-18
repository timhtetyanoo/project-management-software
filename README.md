# pmt *(working title)*

A tool for holding the reasoning layer of a project — stakeholders, needs, and
eventually requirements and tests — as linked markdown in your own repo, with the
links typed and checked.

The vocabulary follows [`docs/002-terminology.md`](docs/002-terminology.md):
**items** live in **modules**, carry **attributes**, and are joined by **trace
links** whose **link types** are declared per project.

## Running

```bash
npm install
npm run dev      # UI on http://localhost:5173, API on :4321
npm run check    # validate demo/ from the terminal
```

`npm run dev` serves the UI from a local process with real filesystem access, so
edits made in any editor show up without a refresh.

## Layout

| Path | What |
|------|------|
| `src/core/` | The engine. Loads a project folder, parses modules, resolves trace links, computes incoming links and numbers, validates against the schema. |
| `src/server.ts` | Local HTTP API + change long-poll. |
| `src/cli.ts` | `pmt check <path>`. |
| `ui/` | React app. Talks to the API; holds no model logic. |
| `demo/` | A project to develop against. Test data, not a self-model. |
| `docs/` | Design record: brainstorm, formats, terminology. |

**The rule:** nothing in `server.ts`, `cli.ts` or `ui/` may know a schema rule. If
it does, it belongs in `src/core/`.

## What works

- A project is any folder with `.pmt/schema.yaml`. The engine knows item types,
  attributes and link types — never "need" or "stakeholder".
- Modules parse into items: `##` heading is the title, the fenced yaml block is
  id/links/attributes, the rest is the description.
- Trace links resolve from the yaml block *and* from inline `[[role:id]]` in the
  prose, into one graph. Incoming links are computed, never stored.
- Item numbers (`N-1`, `SH-2`) are computed from document order, so reordering is
  moving a block.
- `check` validates ids, enums, unknown roles, illegal source/target types,
  cardinality and required links — all from the schema.

## Not built yet

Editing from the UI, suspect links and the baseline, search, and any item type
beyond stakeholders and needs.
