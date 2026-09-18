# The file formats

**Supersedes the first draft.** That draft had one `.md` per artifact, which
dragged in a fractional-index `order` field, filename-vs-id sync, rename
detection and alias machinery. One file *per type* deletes all of it.

## The shape

```
demo/
  .pmt/schema.yaml
  stakeholders.md
  needs.md
```

One markdown file per artifact type. Every artifact is a `##` section in it.

## An artifact type file

````markdown
---
type: need
title: Needs
---

## Passage for laden barges

```yaml
id: laden-barge-passage
held-by: canal-skipper
priority: must
```

Skippers need to move laden vessels between the upper and lower reaches,
which sit at different levels.

## Safe operation under load

```yaml
id: safe-operation
held-by: lock-operator
priority: must
```

...
````

- **File frontmatter** declares the type. That's it.
- **`##` heading** is the artifact's title. Free prose, change it whenever.
- **A fenced `yaml` block** directly under the heading holds the id, links and
  fields. Fenced because it's unambiguous to parse, trivial to hand-edit, and
  renders harmlessly in any markdown viewer.
- **Everything after it, until the next `##`**, is the body.

## Order is document order

There is no `order` field. An artifact's position in the file *is* its order, and
its number (`N-1`, `N-2`) is derived from that position at render time.

Reordering is moving a block. The numbers recompute. Nothing breaks, because links
point at `id`, never at the number.

This is the whole point of the change — it's the Throughline limitation (§13 of the
brainstorm) solved by removing a mechanism rather than adding one.

## Links

In the yaml block, keyed by relation name:

```yaml
held-by: canal-skipper        # cardinality: one  → scalar
refines: [waterway-continuity] # cardinality: many → list
```

Or inline in the body, where the reasoning is: `[[satisfies:waterway-continuity]]`.

Both compile to the same graph. Targets are always `id`s.

## `.pmt/schema.yaml`

```yaml
schema: 1

project:
  name: Tuevaart Pound Lock

types:
  stakeholder:
    name: Stakeholder
    file: stakeholders.md
    label: SH
  need:
    name: Need
    file: needs.md
    label: N
    fields:
      priority: { type: enum, values: [must, should, could, wont], default: should }

relations:
  held-by:
    from: [need]
    to:   [stakeholder]
    cardinality: one
    inverse: holds
```

The engine knows types, fields and relations — never "need". Adding an artifact
type is editing this file, not the app.

## Deliberately not doing

- No `order` field — document order.
- No per-artifact filenames, so no rename detection, no aliases, no id/filename sync.
- No out-of-band edit recovery. The app is the interface.
- No `rules:` yet, though the key stays reserved.

## Reserved, not built

`.pmt/reviews.yaml` — the link-review ledger for staleness. No format decision here
may make it impossible; nothing else about it is v1's problem.

## Scaling escape hatch

Type is declared in the file's frontmatter, not its filename. If one type ever
outgrows one file, `requirements/*.md` across several files works with no format
change. Costs nothing to leave open.
