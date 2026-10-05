# Terminology

Use established requirements-management and systems-engineering vocabulary
everywhere — docs, schema keys, code identifiers, UI labels. Anyone arriving from
DOORS, Jama, Polarion or SysML should recognise what things are called.

## Core nouns

| Term | Meaning | Where it's from |
|------|---------|-----------------|
| **Category** | One of the two halves every artifact belongs to: **Product**, the system being built, and **Project**, the running of the work that builds it. One tab at the top of the sidebar. | PMBOK's product scope vs. project scope |
| **Artifact** | A class of item, declared in the schema: Stakeholders, Needs, Concepts. One artifact is one module, and one page in the UI. | RUP/SAFe work products; Jama and Polarion would say "item type" |
| **Item** | A single stakeholder, need, requirement, test — one entry inside an artifact. The unit of identity and linking. | Jama "items", Polarion "work items" |
| **Module** | The `.md` file an artifact is written in, holding its items in order. | DOORS module |
| **Attribute** | A typed field on an item (`priority`, `source`). | DOORS, universal in RM |
| **Trace link** | A typed, directed link *between two artifacts* — a need to the stakeholder who raised it. The traceability graph: coverage, suspect links, baselines. | DOORS/Jama/Polarion link |
| **Relation** | A typed link *within one artifact* — a concept is a kind of another concept. A statement about the domain that artifact models, drawn on its diagram. | UML/SysML association |
| **Multiplicity** | How many take part at one end of a relation: one of `1`, `0..1`, `*`, `1..*`, `0..*`. Per relation, not per kind. | UML association end |
| **Baseline** | A recorded snapshot of what an item said at a point in time. | universal |

A category is about subject, not about time or who writes it: a stakeholder's
need is product whenever it is recorded, and a risk to the schedule is project.
Say **workspace** for the folder the whole lot lives in — never "project", which
now means one half of what is in it.

**Artifact** and **module** are two views of one thing: the artifact is what it
holds and what the tab is called, the module is the file it lives in. Say
"artifact" unless the file itself is the point.

**Trace links and relations are not the same thing and never share a
registry.** A trace link answers "where did this come from, and what covers
it?" — it crosses artifacts, it can be *required*, and a missing one is a hole
in the traceability graph. A relation answers "how does this artifact's subject
hang together?" — it stays inside one artifact, it is drawn in UML notation, and
an item with no relations is simply an item with no relations. The schema
declares them under `trace-links:` and `relations:`, and a role name may appear
in one or the other, never both.

Avoid: "item type" (say artifact), "link type" (say which kind — trace link or
relation), "node" (use item).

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
