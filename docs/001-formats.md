# The file formats

*Terminology follows [002-terminology.md](002-terminology.md): items, modules,
attributes, trace links, relations.*

**Supersedes the first draft.** That draft had one `.md` per item, which dragged in
a fractional-index `order` attribute, filename/id sync, rename detection and alias
machinery. One file *per artifact* deletes all of it.

## The shape

```
demo/
  .pma/schema.yaml
  stakeholders.md
  needs.md
```

One markdown file — a **module** — per artifact. Every **item** is a `##` section
in it.

## A module

````markdown
---
artifact: need
module: Needs
---

## Passage for laden barges

```yaml
id: N-2
status: approved
priority: must
stakeholder: SH-1
```

Commercial traffic is the reason the canal earns its keep, and a laden barge
sits considerably deeper than a leisure craft.
````

- **File frontmatter** declares the artifact and the module's display name.
- **The `##` heading is the item's title.** Free prose, change it whenever —
  nothing points at it. Not repeated in the yaml block.
- **The fenced `yaml` block** directly under the heading holds `id`, the item's
  trace links, and its attributes.
- **Everything after it, until the next `##`, is the item's description.** Plain
  markdown. There is no `description:` attribute; prose is written once, in the
  body.

`id` is the only universal key. Everything else an item carries is
declared for its artifact in the schema — nothing is hardcoded in the engine,
`status` included.

`id` is the item's number exactly as the tool shows it — the artifact's `label`,
a dash, a number: `N-2`, `SH-1`, `C-3` — and it is the item's only identity.
Every link, relation, layout entry and view points at it, so what you read in a
file is what you see in the tool. A section written by hand needs only a heading:
it is given the next number on load and keeps it from its first save.

## The artifacts so far

**Stakeholder** — `id`, title, `type`, description.

`type` is the stakeholder's classification: `primary` (directly uses or is directly
affected by the system) or `secondary` (affected or involved, but not a direct
user). It lives in the item's yaml block, so it doesn't collide with the module's
`artifact` in frontmatter.

**Need** — `id`, title, `status`, `priority`, `stakeholder`, description.

`status` is `draft` · `reviewed` · `approved` · `deprecated`; `priority` is MoSCoW;
`registered` and `expires` are dates; `stakeholder` is the trace link to the
stakeholder who raised the need, and is required — a need nobody holds is a
defect worth reporting. In the drawer it reads as a plain field, because that is
what a single-target trace link is.

**Concept** — `id`, title, description.

A term in the project's domain vocabulary. No attributes. Concepts link to each
other through the Domain Concept Model's four relations — `is-a-kind-of`,
`is-related`, `consists-of` and `synonym` (see
[002-terminology.md](002-terminology.md)).

Each relation declares a `notation` — `association`, `generalization`,
`aggregation`, `composition` or `dependency` — and optionally a `stereotype`
such as `Synonym`. **The schema says what a relation *is*; the renderer knows
what each notation *looks like*.** So adding a relation is a schema edit: it
gets a line end, a palette tool and a drawer field without any UI change.

Its type declares `diagram: true`, which is what gives it a List/Diagram switch.
The diagram draws each concept as a UML-style class box — a ruled name
compartment over a description compartment — on a snapped grid.

Adding this artifact took no engine change at all — five lines of schema and a module
file — which is the open-ontology decision (§4.1 of the brainstorm) paying off.

## Numbers are fixed; order is presentational

An id is allocated once and never changes — not on retitle, not on reorder, not
when an earlier item is deleted — and a number is never reused. `N-2` stays `N-2`,
so a retitle is a one-line change to a heading and touches no other file.

Document order is left alone by the app: there is no reordering. Presentation is
handled by sorting a column, which is a view concern and writes nothing.

This is the Throughline limitation (brainstorm §13) resolved by separating the
jobs its `N-001` was doing at once. The number is identity and never moves; order
is a property of the view, not of the file. (An earlier version kept a separate
title-derived slug as identity beside the number; it drifted from the title on
every rename, and was dropped.)

## Trace links

In the item's yaml block, keyed by role, like any other field of the item:

```yaml
stakeholder: skipper               # cardinality: one  → scalar
```

## Relations

In their own file beside the module — `concepts.md` keeps its relations in
`concepts.relations.yaml` — one line per relation:

```yaml
relations:
  - { from: C-3, relation: is-related, to: C-4 }
  - { from: C-8, relation: consists-of, to: C-3, multiplicity: { source: "1", target: 1..* } }
  - { from: C-9, relation: is-a-kind-of, to: C-1 }
```

**Out of the module, because a relation belongs to neither of its ends.** "Gate
is related to sill" is no more Gate's than Sill's, and its multiplicity is a
property of the relation, not a field on one concept. Kept in an item's block,
a relation had to live on whichever end it was drawn from, and the other end
knew nothing of it. **Beside the module rather than in `.pma/`**, because
relations are the model — they belong in the repo with the concepts, not with
layouts and views, which are ways of looking at it.

The file is written in a fixed order — by concept as they sit in the module,
then by relation in the order the schema declares them, then as added — so a new
relation is a one-line diff in a predictable place. The module and its relations
file are saved together: deleting a concept takes its relations, in either
direction, out of the file, and undoing puts each back where it was, multiplicity
and all. An artifact with no relations declared on it has no such file.

A relation still found in an item's block, from an older file, is read as before
and moved into the relations file on the next save.

### Multiplicity

UML's, one per end, and one of exactly five: `1`, `0..1`, `*`, `1..*`, `0..*`.
A closed set — the picker offers these and the check accepts these, so a file
cannot hold one the UI has no way to show or set. It belongs to **the relation,
not its kind** — one concept may consist of exactly two gates
where another consists of any number — so it is stored on the link and edited on
the relation's page, not declared in the schema. The diagram draws each end's
multiplicity just outside its box, beside the line.

A relation entry carries `multiplicity` only when one is set, so a file only grows
the extra field where it says something.

Associations only — which in UML includes aggregation and composition, because
both are associations. A generalization takes none ("a gate is a kind of 2
barriers" says nothing) and neither does a dependency, so the relation's
`notation` decides whether it has multiplicity at all.

Trace links never carry one either: "this need has 0..1 stakeholders" is the
cardinality the schema already declares, not a statement about the domain.

### Inline links

A link can also be written inside a description, where the reasoning is:

```markdown
A lock that only passes shallow vessels does not solve
[[stakeholder:SH-1]] for the traffic that matters.
```

It compiles to the same graph as a stored one. The stored forms are for
structure; inline is for a link that belongs to a sentence. Targets are always
`id`s, never computed numbers — a link must survive a reorder.

### Reading both ways

**Every link is stored once.** A relation is one line in the relations file, and
the far end is **computed** on load and never written, so the two halves of one
relation can never disagree.

The item page shows both directions. The far end is named by the relation's
`inverse` — `consists-of` reads back as **Part of**, `is-a-kind-of` as
**Specialised by** — and a relation declared `symmetric: true` reads the same from
either end, so `is related` and `synonym` show under one heading on both items.
For a symmetric relation the arrow a notation draws only records which way round
it was written: a synonym's arrow points at the more commonly used term.

A relation's own page reads from wherever it was opened. From Gate it says
**Gate · part of · Pound lock**; from Pound lock, **Pound lock · consists of ·
Gate**; from the diagram, the way it is stored. The source and target pickers
below always show the stored direction, since that is what they edit.

## `.pma/schema.yaml`

```yaml
schema: 1

project:
  name: Tuevaart Pound Lock

artifacts:
  stakeholder:
    name: Stakeholder
    plural: Stakeholders
    module: stakeholders.md
    label: SH
    attributes:
      type:
        type: enum
        values: [primary, secondary]
        default: primary

  need:
    name: Need
    plural: Needs
    module: needs.md
    label: N
    attributes:
      status:
        type: enum
        values: [draft, reviewed, approved, deprecated]
        default: draft
      priority:
        type: enum
        values: [must, should, could, wont]
        default: should

# Between artifacts. Directed, and the only kind that can be required.
trace-links:
  stakeholder:
    name: Stakeholder
    inverse: Needs
    from: [need]
    to: [stakeholder]
    cardinality: one
    required: true

# Within one artifact, drawn on its diagram. `on` names that artifact; both
# ends are items of it.
relations:
  consists-of:
    name: Consists of
    inverse: Part of
    on: concept
    cardinality: many
    notation: aggregation
```

**Two registries, never merged.** A **trace link** joins two artifacts — that is
the traceability graph, and a missing required one is a gap in coverage. A
**relation** joins two items of one artifact — that is the model the artifact
describes, and it is drawn rather than traced. A role name may be declared in
one or the other, never both; the loader refuses a name in both.

The engine knows artifacts, attributes, trace links and relations — never
"need". Adding an artifact is editing this file, not the app.

Attribute types: `text` · `markdown` · `enum` · `number` · `date` · `bool`.
Deliberately small; anything richer wants to be a linked item, not an attribute.

## Deliberately not doing

- No `order` attribute, and no reordering — sorting is a view concern.
- No per-item filenames, so no rename detection, no aliases, no id/filename sync.
- No recovery for edits made outside the app. The app is the interface.
- No `rules:` yet, though the key stays reserved.

## `.pma/layouts/<artifact>.yaml`

Diagram nodes for one artifact, by item id — so the concept diagram lives in
`.pma/layouts/concept.yaml`:

```yaml
nodes:
  C-2:
    x: 340
    y: 240
    w: 260   # optional
    h: 160   # optional
```

`w`/`h` appear only once a node has been resized; without them it is drawn at its
natural size, so a box grows to fit its text until someone decides otherwise.

**One file per artifact, not one `layout.yaml`.** More types will gain canvases,
and a single file would have to namespace them anyway. The directory also leaves
room for several diagrams of the same type later
(`.pma/layouts/concept/<name>.yaml`) without moving what is already there.

Kept out of the modules on purpose. Positions are **project** data — an
arrangement you made should come back, and travel with the repo — but they are
not part of the **model**: an item means the same thing wherever it sits. Keeping
them out of the yaml blocks also stops them becoming attributes, and so columns.

An item with no entry is placed on a grid, so a project that has never been
arranged still opens as a readable diagram. Deleting an item forgets its
position.

## `.pma/views/<artifact>.yaml`

Saved ways of looking at one artifact's diagram, beside its layout. A view lists
exactly what is in it — its items and its relations, in the same shape the
relations file uses:

```yaml
views:
  - name: Lock assembly
    items: [ C-2, C-3, C-5, C-8 ]
    relations:
      - { from: C-8, relation: consists-of, to: C-2 }
      - { from: C-8, relation: consists-of, to: C-3 }
```

**A list, not a rule.** However a view was arrived at — Scope, Remove from view,
Add to view, one at a time or all at once — what is saved is what was on screen.
A relation shows only when it is listed and both its ends are in the view.

What changes a view's lists:

- **Scope** keeps the selected item, whatever links to or from it, and the
  relations between them.
- **Remove from view** takes out the selected box, with the lines touching it, or
  just the selected line.
- **The items dropdown** lists every item with a tick for each one in the view,
  and below them the relations among what is shown. Ticking an item puts it in,
  bringing its lines to what is already shown; unticking takes it out with its
  lines. Ticking or unticking a relation does just that line.
- **Show all** puts every item and relation back.
- **Drawing** inside a view adds what you draw to it, or it would vanish on
  placement. Things made elsewhere are not added: that is what a list means.
- **Retyping or re-pointing** a relation on its page carries it in every view
  that listed it, so a line does not drop out of a view because its kind changed.

**Default** is not saved: it is everything, always.

A view holds no positions. Move a box and every view moves with it, because where
things sit is the layout's business and what you are looking at is this file's.
Nor does it touch the model: taking something out of a view removes it from a
diagram, never from the project.

An entry naming something since deleted is skipped on display and dropped the
next time that view is saved, so deleting an item need not reach into every view
— and undoing the delete brings it straight back into the views that had it.

Project data, like the layout — a way of looking at a model is worth keeping and
worth sharing, unlike which column a table is sorted by, which stays in the
browser.

## Reserved, not built

`.pma/baseline.yaml` — what each trace link was last cleared against, so a link can
be flagged **suspect** when its upstream item changes. No format decision here may
make it impossible; nothing else about it is v1's problem.

## Scaling escape hatch

Artifact is declared in the module's frontmatter, not its filename. If one type
ever outgrows one file, splitting it across several costs no format change.
