# Brainstorm — design space and open decisions

> **Historical record.** Kept as written. Its vocabulary predates
> [002-terminology.md](002-terminology.md) — it says *artifact* for **item**,
> *relation* for **link type**, and *staleness* for **suspect links**. The
> decisions stand; the words don't.

Written 2026-09-18, after reading Throughline's model, README and its
"Data-model friction" TODO section. Throughline is the reference point; this
document is about where we deliberately diverge.

---

## 1. What Throughline is, compressed

- **Nine fixed artifact kinds**, one folder each: stakeholders, needs, use-cases,
  requirements, components, flows, decisions, glossary, tests.
- **A fixed ladder**: need → use case → requirement → test, plus components/flows
  off to the side for behaviour.
- **Forward-only trace in frontmatter**: a child names its parents in `trace: [...]`.
  Backlinks are computed at render time, never stored.
- **Numeric IDs** (`N-001`) that double as filenames.
- **Consistency checks** run at render: orphan requirement, uncovered use case,
  priority mismatch, unresolvable activity reference.
- **Desktop app** (Tauri + React). Files in, files out; the app is the only UI.

It is a good tool. The friction it logged against itself is the useful part.

## 2. What fought back (from its own TODO)

Paraphrased, because each of these is a design constraint for us:

1. **The ontology is hardcoded.** Adding an artifact kind touches ~10 files across
   every layer. The kinds you get are the kinds the author picked.
2. **Traces are level-locked.** "R-004 is about component C-006" had nowhere to go,
   because traces only run need → use case → requirement.
3. **One parent per component.** A shared module belonging to two subsystems has to
   be filed under one and mentioned in prose for the other.
4. **No static/structural edges.** Edges only derive from behaviour adjacency, so
   "A imports B" is inexpressible.
5. **Renames orphan references silently** (fixed, but the shape of the bug is the
   point: links by display name are fragile).
6. **One fixed sentence template per kind** (EARS, Y-statement) that some content
   doesn't fit, and gets forced into anyway.
7. **No "this is inferred / low confidence" marker** and no project-level overview.

Almost all of these are *the same problem*: **a closed ontology with a fixed
topology**. That's the thing to attack.

---

## 3. The thesis for this tool

> The value isn't the taxonomy. It's knowing, at any moment, **which of your
> conclusions are still standing on the evidence they were built on.**

Two consequences:

- **The ontology is data, not code.** A project declares its own artifact types
  and relation types in a schema file in the repo. We ship a good default, but the
  ladder is the user's to change. That kills friction #1, #2, #3, #4, #6 at once.
- **Links carry a fingerprint.** When B says "because A", we record what A said at
  the time. When A changes, B is marked *stale* — not wrong, not deleted, just
  **needs review**, with a diff of what changed underneath it. This is the core
  feature, and Throughline has nothing like it.

Everything else is in service of those two.

---

## 4. Structural divergences (candidate)

### 4.1 Open, schema-defined ontology

`.project/schema.yaml` in the repo declares types and relations:

```yaml
types:
  need:      { dir: needs,        prefix: N,  fields: {...} }
  decision:  { dir: decisions,    prefix: D,  fields: {...} }
relations:
  satisfies: { from: [requirement], to: [need, use-case], inverse: satisfied-by }
  verifies:  { from: [test], to: [requirement], inverse: verified-by }
  refines:   { from: "*", to: "same-artifact" }
  conflicts: { from: "*", to: "*", symmetric: true }
```

The engine knows nothing about "needs" — it knows types, relations, and
cardinality/legality rules. A hardware project, a research project and a codebase
can each have a different spine.

**Open question:** how much default do we ship? A `starter` schema plus maybe
`mbse`, `product`, `research` presets.

### 4.2 Typed links, written inline, not only in frontmatter

Throughline's links live in frontmatter, away from the sentence that means them.
Proposal: links can be written **where the reasoning is**:

```markdown
We cap draught at 2 m because [[satisfies:N-001]] requires laden barge passage,
and the survey in [[evidence:SRC-004]] puts the sill at 2.4 m.
```

Frontmatter links stay legal for bulk/structural edges; inline links are for
reasoning. Both compile to the same graph. A link in prose is a link you actually
maintain, because it's in the sentence you're editing.

### 4.3 Stable identity, human filenames

`N-001` is opaque, and a central counter is a merge-conflict generator (two
branches both create `N-007`). Options:

- **(a)** slug filenames (`needs/laden-barge-passage.md`), id = slug, rename =
  rewrite references (an operation the tool owns).
- **(b)** short random/ULID ids with a human title, filename = `slug--id.md`.
- **(c)** keep numeric prefixes but allocate per-branch ranges.

Leaning **(a)** — greppable, diffable, readable in a PR, no allocator. Renames are
a tool operation, not a hazard.

### 4.4 Staleness as a first-class state

Each link stores a content fingerprint of its target at the time of linking:

```yaml
links:
  - rel: satisfies
    to: laden-barge-passage
    seen: sha256:9f2c…      # what N said when we agreed it satisfied it
```

Then:

- `pma check` reports **stale** links (target changed since `seen`) with a diff.
- Review = read the diff, decide, `pma accept <link>` to re-fingerprint.
- Staleness **propagates**: if a requirement is stale, its tests are *downstream-
  suspect*, shown differently from directly stale.

This makes the tool useful on day 400, not just day 1. It's "is my reasoning still
sound?" rather than "is my graph connected?".

### 4.5 Progressive formality

Throughline asks you to commit to the structure before you know the problem.
Proposal: an **inbox** — `inbox/*.md`, unstructured dumps, interview notes,
transcripts — and a *promote* operation that lifts a highlighted span into a typed
artifact, leaving a link behind in the source. Provenance for free: every need can
point at the sentence in the interview that produced it.

### 4.6 Confidence / provenance on every artifact

`confidence: high|medium|low`, `origin: authored|inferred|imported`,
`source: <link to inbox doc or external ref>`. Throughline bolted `inferred: true`
on late; we make it part of the base envelope, because reverse-engineering and
LLM-assisted authoring both produce speculative artifacts and you need to see them.

---

## 5. Usability divergences (candidate)

### 5.1 The app is a view, not a gate

Files are watched; edit in VS Code, Obsidian, vim, or the app, live either way.
Throughline's app owns the files; ours borrows them.

### 5.2 CLI first, and it runs in CI

```
pma check          # validate schema, links, staleness → exit code
pma trace R-004    # up and down from an artifact
pma coverage       # what's unlinked, unverified, unowned
pma graph --dot    # export
```

A PR that changes a requirement without re-reviewing its tests **fails CI**. That
is the feature that gets this adopted by a team, and no desktop app can do it.

### 5.3 Model-aware diffs

The unit of review is the *model change*, not the file change:

> `R-004` constraint changed: `2 m` → `2.4 m`
> ↳ 3 links now stale: `T-002`, `T-005`, `FL-001`

Renders in the app and in `pma diff main..HEAD` for PR comments.

### 5.4 Health over diagrams

The home screen is not a graph diagram (unreadable past ~40 nodes). It's a
worklist: stale links, orphans, unverified musts, low-confidence artifacts,
untouched-in-90-days. Diagrams are a drill-down, scoped to one artifact's
neighbourhood.

### 5.5 Saved queries as files

`views/unverified-musts.md` — frontmatter holds the query, body holds the
explanation of why this view matters. Views are artifacts too, reviewable in a PR.

### 5.6 Keyboard-first navigation

Command palette, `gd` to the linked artifact, backlink pane always visible,
fuzzy jump by title. Nothing here needs a mouse.

---

## 6. Explicitly *not* doing (at least not first)

- **Executable behaviour models / activity-diagram interpreters.** Throughline's
  deepest feature and its biggest sink. Out of scope for v1; behaviour is prose
  plus links until proven otherwise.
- **EARS enforcement.** Offer templates, never require the sentence shape.
- **A server, accounts, or sync.** Git is the sync layer.

---

## 7. Open decisions (need input)

| # | Decision | Options |
|---|----------|---------|
| D1 | Shape of the core model | Open schema (§4.1) · fixed-but-different spine · pure graph with tags |
| D2 | Delivery | CLI + local web UI · Tauri desktop · VS Code extension · Obsidian plugin |
| D3 | Stack | Rust core + TS UI · all-TS · all-Rust |
| D4 | Identity scheme | slug · slug+ulid · numeric |
| D5 | Killer feature for v1 | staleness propagation · model-aware diff/CI · inbox→promote |
| D6 | Who is it for first | you, solo, on your own projects · a team on a repo · LLM-assisted reverse-engineering |
| D7 | Name | — |

## 8. Name candidates

`Standing` · `Warrant` · `Bearing` · `Ledger` · `Because` · `Throughput` (no) ·
`Keel` · `Rationale` · `Stilt` · `Scaffold` · `Lattice` · `Sinew`

---

## 9. Decisions taken (2026-09-18)

- **D1 — core model:** schema-defined ontology (§4.1).
- **D2 — delivery:** CLI + locally-served web UI. `pma serve` runs a local
  process with real filesystem access and opens the UI in a browser; the browser
  is a rendering surface, not the file layer. Editor-agnostic by construction.
- **D6 — first user:** solo, own projects.
- **Dropped:** the CI gate. It is a mechanism for making *other people* notice;
  solo it buys nothing a local `pma check` or a pre-commit hook doesn't. Model-
  aware diff (§5.3) survives on its own merits as a "what did I change and what
  did it invalidate" tool.

## 10. The app is decoupled from its uses

**The thing in this repo is the app. It has no artifacts of its own.**

Markdown artifacts are created *by a user, in their own project folder*, when they
use the app on a specific project. This repo contains an engine, a CLI and a UI —
not needs, not requirements, not a spine.

Throughline blurred this: its own `docs/` folder is a Throughline project modelling
Throughline, kept in the app repo and required to stay in sync with every code
change. That is a nice demo and an ongoing tax. We keep the boundary hard.

### Consequences

1. **A project is just a folder** containing a `.pma/` directory (`schema.yaml` +
   config). Opening a project = pointing the app at a path. Nothing about the app
   knows or cares what is in it.
2. **Multi-project from day one.** The app holds a list of known project paths in
   *app* config (`~/.config/pma/`), never inside a project.
3. **Schemas are project data; presets are app assets.** The app ships preset
   ontologies (`starter`, `mbse`, `product`, `research`); `pma init --preset mbse`
   *copies* one into the new project's `.pma/schema.yaml`, which the project then
   owns and can edit freely. The app never reaches back into a preset at runtime.
4. **No artifacts committed here except fixtures.** Any `.md` artifacts in this
   repo live under `fixtures/` or `examples/` and exist only to test the engine.
   They are test data, and they are labelled as such.
5. **The engine is a library.** A core module takes a folder path and produces a
   validated model. The CLI and the web server are both thin shells over it, and
   neither owns logic the other needs.

### The layering this implies

```
core        parse · schema · graph · links · fingerprints · validation · queries
  ├── cli   pma init / check / diff / trace / query          (terminal shell)
  └── serve local HTTP + websocket + file watcher            (browser shell)
        └── ui  React app talking to localhost                (rendering only)
```

The rule: **nothing in `cli` or `serve` may know a schema rule.** If it does, it
belongs in `core`.

## 11. What "build the app" means for v1

Working backwards from the layering, v1 is the engine plus enough shell to see it:

1. **Project discovery & loading** — find `.pma/`, read config, walk artifact dirs.
2. **Schema engine** — parse `schema.yaml`; types, fields, relations, legality
   rules. Validate a project *against its own schema*, with useful errors.
3. **Artifact parse/serialize** — frontmatter + body, round-trip clean (no
   reformatting the user's file out from under them).
4. **Link resolution** — frontmatter links and inline `[[rel:target]]` links, both
   into one graph. Unresolved links are a diagnostic, not a crash.
5. **Backlinks & traversal** — derived, never stored.
6. **`pma check`** — schema violations, broken links, illegal relations.
7. **`pma serve` + minimal UI** — list by type, open an artifact, see its links and
   backlinks, navigate. Read-only first; editing follows.

Staleness (§4.4), inbox→promote (§4.5) and model-aware diff (§5.3) all build on
1–6 and are deliberately *after* v1 — but the link representation must reserve
space for a fingerprint from the start, or retrofitting it means rewriting every
file.

## 12. Still open

| # | Decision | Options |
|---|----------|---------|
| D3 | Stack | Rust core + TS UI · all-TS (Node) · all-Rust |
| D4 | Identity scheme | slug · slug+ulid · numeric |
| D7 | Name | see §8 |

---

## 13. Identity, order and label are three different things

Throughline's `N-001` does three jobs at once, and two of them are in conflict:

| Job | Wants to be | Throughline |
|-----|-------------|-------------|
| **Identity** — what a link points at | permanent | `N-001` |
| **Label** — what you read and say | readable | `N-001` |
| **Order** — where it sits in a sequence | freely rearrangeable | `N-001` |

Because the number *is* the identity *and* the filename, renumbering would break
every link to it. So you can never renumber, so **you can never reorder**. That is
a real, felt limitation, not a theoretical one.

### Decision (D4): split the three

- **Identity** = slug filename. `needs/laden-barge-passage.md`, id = `laden-barge-passage`.
  Stable, greppable, readable in a diff, no central allocator to conflict on.
  Links point here and only here. Rename is a tool operation that rewrites
  references (Throughline already had to build this for component handles).
- **Order** = `order:` in frontmatter, a **fractional index** — a sortable string
  key, so inserting between two siblings rewrites *one* file rather than
  renumbering every sibling after it. Order is scoped per type and per parent,
  not global.
- **Label** = the number, **derived at render time** from order (and tree depth,
  where a type nests): `N-4`, or hierarchical `2.3.1`. Recomputes on reorder the
  way a word processor renumbers headings.

You keep numbers everywhere in the UI. You stop paying for them with immutability.

**Implication for the UI:** reordering is a first-class operation (drag in a list,
or a command), and it must feel free. If reordering is expensive or scary, this
whole decision bought nothing.

**Implication for prose links:** inline links read `[[satisfies:laden-barge-passage]]`,
not `[[satisfies:N-4]]`. Slightly longer, but it survives every reorder, and it
says what it means when you read the raw markdown in any editor.

## 14. The demo project

`demo/` is a project folder in this repo, used to develop and test against. It is
**test data for the app**, not the app modelling itself.

The distinction matters because it is precisely where Throughline's tax comes
from. Its CLAUDE.md requires `docs/` (a Throughline project modelling Throughline)
to be updated *in the same commit* as every code change, and separately requires
every new feature to be reflected in `examples/pound-lock/`. That is two parallel
corpora maintained forever by hand.

Our rule:

- One demo project, `demo/`, exercising the engine.
- It is updated when the **engine's** needs change (a new schema feature needs a
  case to test), not as a ritual attached to every commit.
- It must be a real enough domain to stress the model — enough artifacts to make
  ordering, nesting, cross-type links and broken links all observable.
- It is never the app's self-model. If we ever want to dogfood, that is a separate
  folder outside this repo, with no sync obligation.

## 15. Decisions taken (cumulative)

| # | Decision | Chosen |
|---|----------|--------|
| D1 | Core model | ~~Schema-defined ontology~~ **Revised:** one format, defined by the tool (`src/core/definitions.ts`); every project follows it. Still declared as data, so the engine names no artifact. See 001-formats. |
| D2 | Delivery | CLI + locally-served web UI |
| D3 | Stack | All-TS (Node + React) |
| D4 | Identity | Slug id + fractional order + derived number label |
| D5 | v1 focus | The app itself: engine + minimal UI (§11) |
| D6 | First user | Solo, own projects |
| D7 | Name | **Settled.** Project Management Artifacts — `pma` / `.pma/`, held in `src/core/app.ts`. |

---

## 16. Renaming

Choosing slug identity (§13) creates one hazard: if the slug is what links point
at, changing it breaks them. Throughline hit exactly this shape — component
references used the camelCase handle of the component *title*, so renaming a
component orphaned every guard that used it, silently, with no error until
re-validation. They eventually built a rename-refactor to repair it.

Don't create the problem in the first place: **title and identity are separate.**

- **`title`** — free-form prose, changes as often as you like, **costs nothing**.
  Nothing points at it. This is the rename you actually do daily (fixing wording),
  and it must be free.
- **slug (= filename = id)** — identity. Seeded from the title at creation, then
  fully independent of it. Changing it is an explicit **rename operation** owned by
  the tool: rewrite every frontmatter link, every inline `[[rel:slug]]`, and move
  the file — atomically, or not at all.

### Safety nets for out-of-band renames

The app is a view, not a gate (§5.1), so a file *will* get renamed in VS Code or
`mv` at some point. Two recoveries:

- **Aliases.** A tool-driven rename records the previous slug in `aliases:` on the
  artifact. Old references keep resolving, reported as "resolved via alias —
  update me", so nothing breaks while you clean up at your own pace.
- **Rename detection.** If a slug disappears and an unfamiliar one appears with
  near-identical content, that is a rename — the same similarity heuristic git
  uses for moved files. `pma check` proposes it:

  > `laden-barge-passage` is gone; `heavy-barge-passage` is 98% similar.
  > Treat as a rename and rewrite 4 links? [y/N]

  This turns "4 broken links" into a one-keystroke repair, and is the difference
  between a tool that tolerates external editing and one that merely claims to.

### Renaming a type

The same problem one level up: renaming a type in `schema.yaml` moves its folder
and migrates every artifact of that type. Same machinery (rewrite + move +
aliases), applied to the ontology rather than an instance. Needed eventually, not
in v1 — but the schema format must carry a stable type id distinct from its
display name, for the same reason artifacts do.
