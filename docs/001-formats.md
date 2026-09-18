# Draft: the two file formats

Everything downstream depends on these, and they get expensive to change the
moment a real project exists. Drafted against the `demo/` pound-lock-style domain
so the awkward cases surface now.

Two files types matter: **`.pmt/schema.yaml`** (a project's ontology) and **the
artifact envelope** (every `.md` file).

---

## 1. `.pmt/schema.yaml`

```yaml
schema: 1                       # format version, for migrations

project:
  name: Tuevaart Pound Lock
  description: Control system for a two-gate canal lock.

types:
  need:
    name: Need                  # display name; renameable without migration
    plural: Needs
    dir: needs                  # folder, relative to project root
    label: N                    # prefix for the *derived* number (§13)
    nests: false                # may artifacts of this type contain each other?
    fields:
      priority:
        type: enum
        values: [must, should, could, wont]
        default: should
      source:
        type: text

  requirement:
    name: Requirement
    plural: Requirements
    dir: requirements
    label: R
    nests: true                 # so labels go 2.3.1, and order is per-parent
    fields:
      statement: { type: text, required: true }
      priority:  { type: enum, values: [must, should, could, wont], default: should }

relations:
  satisfies:
    name: Satisfies
    inverse: satisfied-by       # the name of the computed backlink
    from: [requirement]
    to:   [need, use-case]
    cardinality: many           # one | many
    required: false             # must every `from` artifact have >= 1?

  held-by:
    from: [need]
    to:   [stakeholder]
    cardinality: one
    required: true

  verifies:
    from: [test]
    to:   [requirement]

  refines:
    from: "*"
    to:   same-type             # target must share the source's type

  conflicts-with:
    from: "*"
    to:   "*"
    symmetric: true             # authoring either side implies the other
```

### Notes on the design

- **The engine knows nothing about "needs."** It knows types, fields, relations
  and their legality. Every rule Throughline hardcodes (a requirement traces to a
  use case; a test verifies a requirement) is a line of this file.
- **Type keys are stable ids; `name` is display.** Same split as artifacts (§13,
  §16) and for the same reason — renaming `Need` to `Objective` must not migrate
  anything.
- **`to: same-type`** covers the refinement/hierarchy case generically, which is
  what lets one type nest without a second mechanism.
- **`nests`** is what makes hierarchical labels (`2.3.1`) and per-parent ordering
  possible. A type that doesn't nest gets a flat `N-4`.
- **Cross-level links are legal by construction.** "This requirement is about that
  component" is just a relation you declare — friction #2 from §2, gone.
- **`from`/`to` accept `"*"`**, so a project can have genuinely free-form relations
  (`relates-to`) alongside strict ones.

### Field types

`text` · `markdown` · `enum` · `number` · `date` · `bool` · `list<T>`

Deliberately small. Anything richer wants to be a linked artifact, not a field —
that's the whole premise.

### Rules (post-v1, sketched so the format reserves room)

The generalisation of Throughline's hardcoded consistency checks:

```yaml
rules:
  - id: unverified-must
    description: A must-priority requirement that no test verifies
    where:  type == requirement and priority == must
    assert: count(verified-by) > 0
    severity: warn
```

Not in v1 — but `rules:` must be a legal top-level key from day one, or adding it
later is a format version bump.

---

## 2. The artifact envelope

```markdown
---
id: laden-barge-passage
type: need
title: Passage for laden barges
order: a0m
status: approved
confidence: high
origin: authored
created: 2026-09-18
aliases: [heavy-barge-passage]

held-by: canal-skipper
refines: [waterway-continuity]

priority: must
source: Tuevaart SRS, 2023-01-12
---

Skippers need to move laden vessels between the upper and lower reaches, which
sit at different levels. Establishing this is what [[satisfies:waterway-continuity]]
ultimately turns on.
```

### The envelope (every artifact, every type)

| Key | Meaning |
|-----|---------|
| `id` | = filename stem. Redundant *on purpose* — see below. |
| `type` | key into `schema.yaml` `types`. |
| `title` | free prose. Changes cost nothing; nothing points at it (§16). |
| `order` | fractional index — sortable string, insert rewrites one file (§13). |
| `status` | lifecycle; values come from the schema, not hardcoded. |
| `confidence` | `high` / `medium` / `low` — first-class, not bolted on (§4.6). |
| `origin` | `authored` / `inferred` / `imported`. |
| `created` | date. |
| `aliases` | previous slugs, so old links still resolve after a rename (§16). |

**Why `id` is duplicated in the file.** It costs a line and enables the thing that
matters: when a file is renamed outside the app, the stale `id` inside it is
*proof* of the rename, not a guess. `pmt check` matches the orphaned `id` to the
new filename and offers the rewrite with certainty rather than a similarity score.
It also survives copy-paste of a file into another project.

### Links are relation-keyed, not a list

```yaml
held-by: canal-skipper          # cardinality: one  → scalar
refines: [waterway-continuity]  # cardinality: many → list
```

Readable, hand-editable, and close to Throughline's `trace:` — but *typed*, so the
relation says what it means instead of every edge being the same anonymous "trace".

Relation keys share a namespace with field keys, so the schema forbids a type from
declaring a field whose name collides with a relation or an envelope key. Checked
when the schema loads, not when an artifact does.

### Inline links

`[[rel:target]]` in the body, e.g. `[[satisfies:waterway-continuity]]`.

- Compiles into the **same graph** as frontmatter links; nothing distinguishes them
  downstream.
- Frontmatter is for structural/bulk edges; inline is for edges that belong to a
  sentence, written where the reasoning lives (§4.2).
- Targets are slugs, never derived numbers — a link must survive a reorder, and it
  must be readable as raw markdown in any editor.

---

## 3. Where fingerprints live

Staleness (§4.4) needs "what did the target say when I agreed to this link?" That
is a sha per link — and putting a sha inline next to every link makes the file
hostile to hand-editing, which breaks "the app is a view, not a gate" (§5.1).

So: a **review ledger**, `.pmt/reviews.yaml`, committed to git.

```yaml
reviews:
  - from: two-metre-draught
    rel:  satisfies
    to:   laden-barge-passage
    seen: sha256:9f2c1e…
    at:   2026-09-18
```

- Artifacts stay clean and hand-editable.
- A link with **no** ledger entry is simply *never reviewed* — a legitimate state,
  and a useful one to list.
- The ledger reads as a ledger: one file answering "what have I actually checked,
  and when?"
- It is content, not cache. It records a human judgement and belongs in git.

This is the one piece v1 must **reserve** rather than build: the ledger file may
not exist yet, but no other format decision may make it impossible.

---

## 4. Open questions on the formats

1. **Ordering scope.** `order` is per-type-per-parent. Does a project ever want one
   global order across types? (Probably not — but a "section" type that mixes
   children of several types would want it.)
2. **Fractional index alphabet.** LexoRank-style base-62, or simpler? Affects how
   ugly `order:` looks in a hand-edited file.
3. **`status` values.** Per-type in the schema, or one project-wide list? Per-type
   is more correct; project-wide is less to configure.
4. **Symmetric relations on disk.** Does `conflicts-with` get written on both
   artifacts, or authored on one and derived on the other? Writing both is honest
   to the "files are the truth" rule but makes hand-editing error-prone.
