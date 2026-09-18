# The file formats

*Terminology follows [002-terminology.md](002-terminology.md): items, modules,
attributes, trace links, link types.*

**Supersedes the first draft.** That draft had one `.md` per item, which
dragged in a fractional-index `order` field, filename-vs-id sync, rename
detection and alias machinery. One file *per type* deletes all of it.

## The shape

```
demo/
  .pmt/schema.yaml
  stakeholders.md
  needs.md
```

One markdown file per item type. Every **item** is a `##` section in it.

## An item type file

````markdown
---
item-type: need
module: Needs
---

## Passage for laden barges

```yaml
id: laden-barge-passage
originator: canal-skipper
priority: must
```

Skippers need to move laden vessels between the upper and lower reaches,
which sit at different levels.

## Safe operation under load

```yaml
id: safe-operation
originator: lock-operator
priority: must
```

...
````

- **File frontmatter** declares the item type and the module's display name.
- **`##` heading** is the item's title. Free prose, change it whenever.
- **A fenced `yaml` block** directly under the heading holds the `id`, the item's
  trace links, and its attributes. `status` is standard on every item
  (`draft` · `reviewed` · `approved` · `deprecated`) and defaults to `draft` when
  absent, so it only appears where it isn't `draft`. Fenced because it's unambiguous to parse, trivial to hand-edit, and
  renders harmlessly in any markdown viewer.
- **Everything after it, until the next `##`**, is the body.

## Order is document order

There is no `order` field. An item's position in the file *is* its order, and
its number (`N-1`, `N-2`) is derived from that position at render time.

Reordering is moving a block. The numbers recompute. Nothing breaks, because links
point at `id`, never at the number.

This is the whole point of the change — it's the Throughline limitation (§13 of the
brainstorm) solved by removing a mechanism rather than adding one.

## Trace links

In the yaml block, keyed by link role:

```yaml
originator: canal-skipper        # cardinality: one  → scalar
refines: [passage-between-reaches] # cardinality: many → list
```

Or inline in the body, where the reasoning is: `[[refines:passage-between-reaches]]`.

Both compile to the same graph. Targets are always `id`s.

## `.pmt/schema.yaml`

```yaml
schema: 1

project:
  name: Tuevaart Pound Lock

item-types:
  stakeholder:
    name: Stakeholder
    module: stakeholders.md
    label: SH
  need:
    name: Need
    module: needs.md
    label: N
    attributes:
      priority: { type: enum, values: [must, should, could, wont], default: should }

link-types:
  originator:
    from: [need]
    to:   [stakeholder]
    cardinality: one
    inverse: holds
```

The engine knows item types, attributes and link types — never "need". Adding an item
type is editing this file, not the app.

## Deliberately not doing

- No `order` field — document order.
- No per-item filenames, so no rename detection, no aliases, no id/filename sync.
- No out-of-band edit recovery. The app is the interface.
- No `rules:` yet, though the key stays reserved.

## Reserved, not built

`.pmt/baseline.yaml` — what each trace link was last cleared against, so links
can be flagged **suspect** when their upstream item changes. No format decision here
may make it impossible; nothing else about it is v1's problem.

## Scaling escape hatch

Type is declared in the file's frontmatter, not its filename. If one type ever
outgrows one file, `requirements/*.md` across several files works with no format
change. Costs nothing to leave open.
