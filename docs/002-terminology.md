# Terminology

Use established requirements-management and systems-engineering vocabulary
everywhere — docs, schema keys, code identifiers, UI labels. Anyone arriving from
DOORS, Jama, Polarion or SysML should recognise what things are called.

## Core nouns

| Term | Meaning | Where it's from |
|------|---------|-----------------|
| **Artifact** | A class of item, declared in the schema: Stakeholders, Needs, Concepts. One artifact is one module, and one tab in the UI. | RUP/SAFe work products; Jama and Polarion would say "item type" |
| **Item** | A single stakeholder, need, requirement, test — one entry inside an artifact. The unit of identity and linking. | Jama "items", Polarion "work items" |
| **Module** | The `.md` file an artifact is written in, holding its items in order. | DOORS module |
| **Attribute** | A typed field on an item (`priority`, `source`). | DOORS, universal in RM |
| **Trace link** | A typed, directed link between two items. | universal |
| **Link type** | The kind of a trace link, with a role name and legality rules. | DOORS link type, Polarion link role |
| **Baseline** | A recorded snapshot of what an item said at a point in time. | universal |

**Artifact** and **module** are two views of one thing: the artifact is what it
holds and what the tab is called, the module is the file it lives in. Say
"artifact" unless the file itself is the point.

Avoid: "item type" (say artifact), "relation" (use link type), "node" (use item).

## Link roles

Use the SysML requirement relationships. They're the canonical set, and every
RM tool maps onto them:

| Role | SysML | Meaning |
|------|-------|---------|
| `satisfies` | «satisfy» | A design element meets a requirement. |
| `verifies` | «verify» | A test case demonstrates a requirement is met. |
| `refines` | «refine» | An item states another more precisely. |
| `derives-from` | «derive» | An item arises from another, usually via a design decision. |
| `traces-to` | «trace» | A general, untyped dependency. Use when nothing stronger fits. |
| `allocates-to` | «allocate» | A requirement is assigned to a component. |

## Domain concept relations

Concepts use the Domain Concept Model's own four, not the SysML set:

| Role | Meaning | Drawn as |
|------|---------|----------|
| `is-a-kind-of` | A concept is a special kind of another. | Hollow triangle at the general concept |
| `is-related` | Two concepts are related; multiplicity says how many. | Plain line |
| `consists-of` | A concept is made up of other concepts. | Hollow diamond at the whole |
| `synonym` | Two concepts are the same thing; the term at the end of the line is the one more used. | Dashed line labelled «Synonym» |

A relation's kind is read from **the shape of its line end and whether the line
is dashed — never from colour**. Two relations distinguished only by colour say
nothing a printout or a colour-blind reader can recover.

Plus, outside SysML but conventional:

| Role | Meaning |
|------|---------|
| `originator` | The stakeholder who raised an item. |
| `conflicts-with` | Two items cannot both hold. Symmetric. |

Third-person form (`satisfies`, not `satisfy`) matches Polarion's link-role display
and reads correctly in a file: `satisfies: two-metre-draught`.

## Direction

**Upstream** / **downstream**, never parent/child. A need is upstream of the
requirement that satisfies it. Backlinks are **incoming trace links**.

## Suspect links (what this tool is actually for)

The standard term for the feature. When an item changes, every trace link into it
is flagged **suspect** — the link may no longer hold, and a human must look.

| Term | Meaning |
|------|---------|
| **Suspect link** | A link whose upstream item changed since the link was last confirmed. |
| **Clearing** | A human confirms the link still holds; it stops being suspect. Also called *clearing the suspect flag*. |
| **Baseline** | What the upstream item said when the link was last cleared. |

Do **not** call this "staleness", "freshness" or "drift".

## Verification (for later, when tests exist)

- **Verification** — built right, against *requirements*.
- **Validation** — the right thing, against *needs*.
- **Verification method** — Test · Analysis · Inspection · Demonstration. The
  standard four; use exactly these.

## Stakeholder classification

- **Primary** — directly uses the system, or is directly affected by it.
- **Secondary** — involved with or affected by the system, but not a direct user.

The fuller classical taxonomy (Sharp, Finkelstein & Galal) also has *tertiary*
(affected by outcomes but never interacts) and *facilitating* (builds or maintains
it). Add them only if a project needs the distinction.

## Attribute values

- **Status:** `draft` · `reviewed` · `approved` · `deprecated`.
- **Priority:** MoSCoW — `must` · `should` · `could` · `wont`.
- **Source:** the document or conversation an item came from. Free text.

## One word to avoid

**"Derived."** In systems engineering a *derived requirement* is one arising from
design decisions rather than from a stakeholder need. Never use it for "computed by
the tool" — say **computed** (computed numbers, computed backlinks).
