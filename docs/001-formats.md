# The file formats

*Terminology follows [002-terminology.md](002-terminology.md): items, modules,
attributes, trace links, relations.*

**Supersedes the first draft.** That draft had one `.md` per item, which dragged in
a fractional-index `order` attribute, filename/id sync, rename detection and alias
machinery. One file *per artifact* deletes all of it.

## The shape

```
demo/
  .pma/workspace.yaml          what the workspace is called
  .pma/layouts/  .pma/views/   how its diagrams are drawn
  stakeholders.md              one module per artifact
  needs.md
  concepts.md                  (its relations at the end)
```

**The format is the tool's.** Which artifacts exist, what their items hold and how
they link is defined once, in `src/core/definitions.ts`, and every workspace follows
it. A workspace's files say only what is *in* it. One markdown file — a **module** —
per artifact, named by the tool; every **item** is a `##` section in it.

## A module

````markdown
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

- **The filename says which artifact the module holds**, so the file itself is
  only items — no header.
- **A level-2 `##` heading starts an item** and is its title. Free prose, change
  it whenever — nothing points at it. Not repeated in the yaml block.
- **A `yaml` code block directly under the heading** holds `id`, the item's trace
  links, and its attributes. A heading with no block is still an item; it is
  numbered on load.
- **Everything after it, until the next `##`, is the item's description.** Plain
  markdown, including `###` headings of its own. There is no `description:`
  attribute; prose is written once, in the body.
- **A level-1 `# Relations` heading**, at the end, holds the module's relations.

The file is read with a markdown parser, not line by line, so these are headings
and code blocks as any markdown reader sees them: a `##` inside a code block or a
quote is text, not an item. Each block keeps its exact source, and a file that
has not changed writes back byte for byte.

`id` is the only universal key. Everything else an item carries is declared for
its artifact in the definitions — `status` included. The checks, the files and the
screens read their rules from there and never name an artifact themselves, so
adding an artifact or a relation is an edit to that one file.

`id` is the item's number exactly as the tool shows it — the artifact's `label`,
a dash, a number: `N-2`, `SH-1`, `C-3` — and it is the item's only identity.
Every link, relation, layout entry and view points at it, so what you read in a
file is what you see in the tool. A section written by hand needs only a heading:
it is given the next number on load and keeps it from its first save.

## The artifacts so far

**Stakeholder** — `id`, title, `type`, `key`, description.

`type` is the stakeholder's classification: `primary` (directly uses or is directly
affected by the system) or `secondary` (affected or involved, but not a direct
user).

`key: true` marks a key stakeholder — one whose needs the project especially has
to meet. It is a separate question from `type`: a secondary stakeholder such as a
regulator can be key. Written only when it is on; a stakeholder without it is not
key. It is declared `star: true`, so a key stakeholder is starred wherever its
title is shown, and the list can be filtered and sorted by it.

**Need** — `id`, title, `status`, `priority`, `stakeholder`, description.

`status` is `draft` · `reviewed` · `approved` · `deprecated`; `priority` is MoSCoW;
`registered` and `expires` are dates, `registered` required; `stakeholder` is the trace link to the
stakeholder who raised the need, and is required — a need nobody holds is a
defect worth reporting. In the drawer it reads as a plain field, because that is
what a single-target trace link is.

**Concept** — `id`, title, `type`, `attributes`, description.

Its `type` says whether it is built as `software` or is a piece of `hardware`,
and is left out for a concept that is neither — a place, an event, a quantity.
It is declared `tint: true`, so the diagram washes each typed box in a colour
of its own: cool for software, warm for hardware. The colour can be switched
off on the diagram's palette; that choice is the viewer's, kept in the browser,
not written to the workspace.

A term in the workspace's domain vocabulary. Its `attributes` are a UML class's: a
list of names, each with an optional type, written as a yaml map in the order
they are listed:

```yaml
attributes:
  length: metres
  width: metres
  mitre:            # a name with no type
```

They are drawn in the middle compartment of the concept's box on the diagram,
between its name and its description, and edited as rows on its page. An empty
list is not written. Concepts link to each
other through the Domain Concept Model's four relations — `is-a-kind-of`,
`is-related`, `consists-of` and `synonym` (see
[002-terminology.md](002-terminology.md)).

Each relation declares a `notation` — `association`, `generalization`,
`aggregation`, `composition` or `dependency`. **The definitions say what a
relation *is*; the renderer knows what each notation *looks like*.** So adding a
relation is an edit to the definitions: it gets a line end, a palette tool and a
place on the item page without any UI change.

Concepts are declared `diagram: true`, which is what gives them a List/Diagram
switch; an artifact that does not say is listed only. The diagram draws each concept as a UML-style class box — a ruled name
compartment over a description compartment — on a snapped grid.

**Requirement** — `id`, title, `quality`, `status`, `priority`, `registered`,
`expires`, `needs`, description.

One artifact in one file, `requirements.md`, in three **kinds**, each numbered on
its own and listed in its own table:

| Kind | Id | What it says |
|---|---|---|
| Functional | `FR-n` | what the system shall do |
| Quality | `QR-n` | how well it shall do it |
| Constraint | `CR-n` | what bounds the solution |

The id's label is the kind, so nothing else records it. To everything else —
trace links, checks, the traceability view — all three are requirements: a test
verifies a `QR-1` as it does an `FR-1`. A requirement is made in its kind's table
and stays that kind: there is no changing it, so its id never changes.

An artifact with kinds has a page of its own as well as one per kind. The
artifact's own page is every kind at once — one section apiece, in the order the
kinds are declared, each rolling up out of the way — because the three kinds are
one artifact in one file, and reading the requirements usually means reading all
of them. The sidebar says both: the artifact's name opens the whole of it, and
each kind under it opens that kind alone.

What belongs to the page and what belongs to a section divides the same way the
sections do. The **search** is the page's, in the topbar, asked of every section
at once, since a word is looked for in the requirements rather than in the
functional ones. **Columns**, **Filter** and **New** are each section's, beside
its heading, since a column that suits a constraint is not the one that suits a
quality requirement — and a kind's table keeps the same sort, columns and widths
whether you set them up on its own page or in its section here, because it is
the same table either way. Ticking rows works a section at a time, so a sweep
over functional requirements never quietly carries a constraint along with it,
and the arrow keys walk the section the open item is in and stop at the end of
it. Which sections are rolled up is what the artifact's own page remembers,
alongside the per-kind tables it is made of.

A **constraint** stands alone in the chain. It notes something that limits the
solution space — "operated from the existing control cabin" — so it has no
`status` or `priority`: just its title, tag, dates, description, and the needs it
came from if it came from any. Those it is offered and never asked for: a
constraint with no `needs` is not a missing link, while a functional or quality
requirement without one is. Nothing is asked to cover it either, so no gap is
flagged for a constraint no test verifies.

That is what `standalone` on a kind means: it takes no part in coverage, either
way round. Nothing is asked to cover it, and **it covers nothing** — a need a
constraint names is still a need no requirement meets, because being limited by
something is not the same as being met by it. It is not a bar on linking: a kind
that stands alone is still offered every link its artifact can hold, and that
link is stored, drawn and exported like any other.

A quality requirement can name the `quality` it is about — one of the nine
product quality characteristics of ISO/IEC 25010:2023: functional suitability,
performance efficiency, compatibility, interaction capability, reliability,
security, maintainability, flexibility, safety. It is optional, only offered on
quality requirements, and a **Guide** beside the field explains each
characteristic and what it covers. `status`, `priority`, `registered` and
`expires` are as for a need; `status` and `priority` belong to functional and
quality requirements only. `needs` is the trace link to the needs it meets — one
or more, and required on those two kinds: a requirement that meets no need is a
defect worth reporting.

Every artifact with a `registered` date requires it — needs, requirements,
concerns and decisions. A new item is registered the day it is made, and one
without a date is flagged.

**Test** — `id`, title, `result`, `verifies`, description.

How a requirement is shown to hold, written either as prose or as a Gherkin
scenario — an inspection or a survey has no Given and When worth writing.

A test holds **both shapes and says which one is live**, in a hidden `shape`
field: `text` or `gherkin`. The page's switch changes only that. The other
shape stays in the file word for word and is there again on the way back, so
nothing is rewritten into anything else. Without the field, a test with a
scenario is read as a scenario and anything else as text. `result` is
`unknown` · `pass` · `fail`, the latest known outcome, recorded by hand or from
CI — the tool never runs a test. `verifies` is the trace link to the
requirements it covers; one or more, required.

The body holds the prose, then the scenario as a fenced `gherkin` block — so it
can be copied into a `.feature` file as it is — then the notes under `### Notes`.
The scenario's name is the test's title, rewritten on every save so the two never
disagree. Each part is written back where it was and only the part being edited
changes.

````markdown
```gherkin
Scenario: Gate stays shut across a level difference
  Given 100 mm between the chamber and the upper reach
  When the operator commands the upper gate open
  Then the gate stays shut
  And the panel shows the level difference
```
````

The page reads the scenario back as its steps and opens it into a box each for
Given, When and Then, one step per line: a second line in a box is an And.

**Concern** (`AC-n`) — `id`, title, `cost`, `risk`, `priority`, `registered`,
`requirements`, description. `registered` is the date it was raised.

An architecture concern: something the design has to answer, raised by one or
more requirements (`requirements`, required) — "how do we keep the lock log
consistent across two control rooms?".

`cost` and `risk` are `low` · `medium` · `high`. `priority` is too, and is worked
out from them — their average, rounded up — unless it is written, which
overrides it. It is only written when set by hand; choosing Auto clears it.

**Decision** (`AD-n`) — title, `registered`, description, `source`, `status`,
rationale, log — in that order on its page, as the definitions' `page` lists it.

A decision taken on one or more concerns: `source` is the trace link to them,
one or more, required. `status` is `proposed` · `accepted` · `rejected` · `superseded`;
`registered` is the date it was recorded.

The **description** is a decision story, one sentence in six parts, all plain
text:

> In the *context*, facing *concerns*, we decided *decision* and not
> *alternatives*, to achieve *criteria*, accepting *drawbacks*.

Its concerns are written in words, beside the `source` link rather than instead
of it. The **rationale** says why, and can carry a trade-off analysis. Each part
is a `###` section of the markdown body, written only when it has something in
it:

```markdown
### Context

level measurement in the chamber and both reaches,

### Rationale

A duplex pair can tell that the sensors disagree but not which is right …

| Criterion | Weight | Two-out-of-three | Duplex pair | Single sensor |
| --- | --: | --: | --: | --: |
| Safety | 0.5 | 5 | 3 | 1 |
| Cost | 0.5 | 2 | 4 | 5 |
```

The page shows the description as the sentence the parts make; editing it opens
the parts out into a box each, two by two in reading order, each under the
words that lead into it. A `###` heading that is not one of the parts stays
in the part it falls in, so nothing is lost.

The **log** records what happened and when, one dated line each, as a plain
list under `### Log`:

```markdown
### Log

- 2026-03-06: Trade-off reviewed with the waterway authority.
- 2026-03-09: Accepted.
```

The **trade-off analysis** is the table after the rationale's prose, known by
its `Criterion` and `Weight` headers: criteria as rows, options as columns.
Weights are decimals that should add up to 1; each score is 1 to 5, blank while
not yet scored. An option's total is its weighted score, worked out and never
written. The check warns when the weights do not add up or a score is out of
range. Which parts an artifact has is declared in the definitions (`sections`),
so this is the decision's format rather than something the page knows about.

All are kept deliberately small, to extend as they are used.

## Traceability

The chain runs stakeholder → need → requirement, then branches: requirement →
test, and requirement → concern → decision. Each link is stored on the downstream
item (a requirement names its needs), and is edited there only: an item's page
shows what it traces back to, never what traces to it — a requirement lists its
needs, not its tests or concerns. What traces to an item is seen in the
traceability view. The view derives its columns from the trace
links — an artifact's column is its distance from the scope artifact
(`traceability.scope`, the stakeholder) — so it names no artifact:

    Needs → Requirements → Tests     → Decisions
                           Concerns

- One column per depth, a group per artifact in it, a card per item, a line per
  trace link.
- **Hover** a card to light up its chain — all it traces to and all that traces to
  it, not its siblings — and dim the rest.
- **Click** a card to focus it: the columns narrow to its chain, the card opens
  out with its description and a way into the item, and **Full view** goes back.
- **Stakeholder** scopes the view to one stakeholder and everything downstream.
- **Show** hides and shows columns. A hidden column is bridged: its lines come out
  the other side dotted, so a need still reaches its tests with requirements off.
- A card is flagged for its own problems — a missing required link — or for a
  coverage gap. Only trace links marked `covers` count: a need no requirement
  meets, a requirement no test verifies, a concern no decision addresses (`source`). A
  requirement that raises no concern is fine, so `requirements` does not cover.

What is shown is remembered in the browser, like a table's sort; nothing about it
is written to the workspace.

The same goes for the theme: the sidebar's header cycles light, dark and the
system's own, and the choice is kept in the browser.

## Tags

Any item can have a **tag**: a name of the author's choosing to refer to it by,
written beside the id.

```yaml
id: FR-2
tag: gate_interlock
```

A tag is a name for one item, so a copy of an item starts without one — the
rest of what it said comes along, but a second item answering to
`gate_interlock` is a tag that names nothing. A tag is unique within its
artifact — two requirements cannot share one — with case ignored, so `Gate_Interlock` clashes with `gate_interlock`. It holds letters,
digits and underscores, starts with a letter or digit, and cannot look like an id
(`FR-9`). The page
refuses a clash beside the field, the save refuses it again, and the check
reports one written by hand.

The id stays the item's identity: links, relations, layouts and views all use
the id, never the tag, so a tag can be changed without touching anything else.
Tags show in the tables and are found by search.

## Naming another item in prose

A tag is also how one item's prose names another: `@` then the artifact and the
tag, as `@stakeholder.skp`. The artifact in front says where to look, since tags
are unique within an artifact and not across them.

```markdown
A @stakeholder.skp should not need a second pair of hands.
```

The page reads a reference as a link into the item it names, and typing `@`
offers the tagged items by name, narrowing as the word is typed; Enter, Tab or a
click puts the item in. While writing, a reference is a chip showing the item's
title, which the caret steps over and Backspace removes whole, as a mention in a
chat does; the `@artifact.tag` form is what the file holds and is not shown. A
reference that names nothing is shown as written and marked. Unlike a trace link it is only a mention: it says nothing about
coverage, and the traceability graph never sees it.

References can be written wherever prose can: the item description, a decision's
story and rationale, its log, and a test's scenario steps and notes. Where only
plain text is printed — a table cell, a traceability card, a box on the canvas —
a reference reads as the title it names, without a link.

## Numbers are fixed; order is presentational

An id is allocated once and never changes — not on retitle, not on reorder, not
when an earlier item is deleted — and a number is never reused. Delete `N-8` and
the next need is `N-9`, because `.pma/workspace.yaml` remembers what has been given
out. `N-2` stays `N-2`, so a retitle is a one-line change to a heading and
touches no other file.

Document order is left alone by the app, except where items **nest**: there the
sequence is part of what is being said — the work happens in an order — so a
breakdown can be rearranged, and rearranging it writes the file. Everywhere else
presentation is handled by sorting a column, which is a view concern and writes
nothing.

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

A trace link is a step in the chain traceability reads — what came from what —
unless it says `chain: false`. That one flag is for a link that is a
*reference* rather than a derivation. A party naming the stakeholder it is a
case of is one: nothing about the stakeholder was worked out from the party,
and reading it as a step would put the people register in among the coverage
columns. It still shows on both items' pages and still navigates both ways;
it simply is not a link in the chain.

Grouping follows the chain too. A list groups under the target of its first
single-target trace link — a milestone under the activity it comes out of,
a need under its stakeholder — because "whose needs are these?" is a
traceability question. Classifying a party as a stakeholder is not: it is a
field on the party, and no reason to break the register into sections.

Most artifacts have no such link, and on those the switch that turns grouping
on is **not offered at all**. A switch that does nothing is worse than no
switch: it leaves somebody pressing it and wondering what they have
misunderstood. Where it is offered it is named for what the rows gather under
— *Group by activity*, not *Group by from activity* — since what you are
asking for is the shape, not the link that supplies it.

## Relations

At the end of the artifact's own module, under a top-level `# Relations` heading,
one line per relation:

````markdown
# Relations

```yaml
relations:
  - { from: C-3, relation: is-related, to: C-4 }
  - { from: C-8, relation: consists-of, to: C-3, multiplicity: { source: "1", target: 1..* } }
  - { from: C-9, relation: is-a-kind-of, to: C-1 }
```
````

**In the module**, so an artifact is one file. **Under a `#`, not a `##`**, so it
is its own part of the file and can never be read as an item — items are `##`
sections — and no item name is reserved. **As a list, not a field on either end**,
because a relation belongs to neither: "gate is related to sill" is no more Gate's
than Sill's, and its multiplicity is a property of the relation, not of one concept.

The list is written in a fixed order — by concept as they sit in the module, then
by relation in the order the definitions declare them, then as added — so a new
relation is a one-line diff in a predictable place. Deleting a concept takes its
relations, in either direction, out of the list, and undoing puts each back where
it was, multiplicity and all. A module with no relations has no such section.

### Multiplicity

UML's, one per end, and one of exactly five: `1`, `0..1`, `*`, `1..*`, `0..*`.
A closed set — the picker offers these and the check accepts these, so a file
cannot hold one the UI has no way to show or set. It belongs to **the relation,
not its kind** — one concept may consist of exactly two gates
where another consists of any number — so it is stored on the link and edited on
the relation's page, not declared in the definitions. The diagram draws each end's
multiplicity just outside its box, beside the line.

A relation entry carries `multiplicity` only when one is set, so a file only grows
the extra field where it says something.

Associations only — which in UML includes aggregation and composition, because
both are associations. A generalization takes none ("a gate is a kind of 2
barriers" says nothing) and neither does a dependency, so the relation's
`notation` decides whether it has multiplicity at all.

Trace links never carry one either: "this need has 0..1 stakeholders" is the
cardinality the definitions already declare, not a statement about the domain.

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

**Every link is stored once.** A relation is one line in its module's Relations list, and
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

## `.pma/workspace.yaml`

All a workspace says about itself:

```yaml
format: 4
name: Tuevaart Pound Lock
span:
  from: 2026-03-01
  to: 2026-11-30
numbers:
  N: 8
  FR: 5
```

Its `name` is the only part a person sets, from **Rename workspace…** on the workspace card or by editing the file; nothing inside the workspace is named after it. `span` is how long the project runs, set above the chart that draws it, and either end may be left out. Its presence is what makes a folder a workspace. `format` is the version of the
tool's format the workspace was written in, so a later change to the format can tell
which workspaces to bring forward. `numbers` is the highest number ever given out
under each id label, so numbering carries on past a deletion rather than handing
a dead item's number to a new one; it is written as items are made, and a workspace
without it counts from what its files hold. A new workspace is this file and nothing else: each
module is written the first time its artifact has something in it, and a missing
module simply means none of that artifact yet.

Format 1 called this file `.pma/project.yaml`, from when a workspace was called
a project — the word now belongs to one of the two halves the artifacts are
split into. A folder still holding the old name opens and reads as it did, and
is brought forward the moment it is opened.

## Bringing a workspace forward

The tool is deployed, not installed. Everyone is on the newest version the
moment they load the page, while their files are whatever they last were — so
the files have to be met where they are, every time one is opened. That check
runs on opening a folder and does nothing at all in the ordinary case: one
small file read, and the formats match.

A **step** in `src/core/migrate.ts` is one change to what the format means. It
says which of two kinds it is:

```ts
{ to: 2, what: 'The workspace file is called workspace.yaml…', run: async (files) => { … } }
{ to: 9, what: 'Two artifacts merged into one.', byHand: 'Decide which of the two each item belongs to.' }
```

One with a `run` is **mechanical** — a key renamed, a scalar that became a
list, a file under a new name — and is applied on its own, because asking
somebody to approve a rename is asking them to approve something they cannot
check. One with `byHand` needs a person, because the tool would have to decide
what someone meant, and a tool that guesses at that quietly is worse than one
that stops.

Three rules the machinery keeps:

- **A step works on the text of the files, never on parsed items.** Parsing
  applies the schema as it is *now*, which is exactly what the old file does not
  match — read an old module through the new definitions and a renamed
  attribute has already become a phantom link before the step ever sees it.
- **Nothing is applied while any step needs a person.** A workspace halfway
  between two formats is in neither, and its file would claim a format its
  contents do not match.
- **The format is written last**, so a workspace only claims the new one once
  it is in it.

What the files held before is kept beside them in
`.pma/before-format-<n>.json` — one file rather than a folder of copies, so
nothing that walks a workspace mistakes it for part of one, and `putBack` is
reading one thing. A step writes through something that is listening, so it
cannot forget to report what it touched: what it touched is whatever it wrote.

Nothing is ever removed from the list of steps. A workspace that has not been
opened in a year starts wherever it left off and walks the whole way.

### A rule arriving after the files

Format 3 is the first step of a kind worth naming: the tool took on a rule its
files were never held to. Activities gained `depth: 2`, and a folder written
before that may hold a breakdown five levels deep.

The step does not refuse it and does not delete it. It **cuts the parent off
whatever sits too deep**, which lifts that item — and everything under it — to
the top level, where it is still every word it was. Then it looks again, so a
long chain comes down one level at a time and keeps the pairs it had rather than
breaking into strangers. A five-deep run `A>B>C>D>E` comes out as `A>B`, `C>D`
and `E`, not as five items that have never met.

Only the one `parent:` line goes. Rewriting the block through a yaml library
would reflow every other key in it, and a migration that reformats what it did
not come for is a migration nobody can read the diff of.

And it says so. The `what` sentence is shown on the screen that reports the
migration, naming what moved and asking the person to put each one back where it
belongs — which is the whole point of not guessing: the tool can see that the
shape is wrong and cannot know where any of it should go instead.

The step reads its levels the same way `levelOf` in `tree.ts` does, down to an
item whose parent is missing or part of a loop counting as top level. A step and
the views disagreeing about what is too deep would leave a file the tool had
just approved still drawing wrong.

Format 4 is the same kind of thing for a narrowed enum: the ways of reaching a
party became Teams, email, phone, WhatsApp and a meeting, so chat and video call
were renamed to Teams and letter was dropped. A word with a successor is
renamed; one without simply goes, and a key left with nothing to say is not
written at all — an absent `channel` reads as "not recorded", while
`channel: []` reads as somebody having answered "none". Inside a plan row the
key stays and its value empties, because taking the key out would take a comma
or a brace with it.

Format 5 is the third, and the gentlest: the work in a work package now has to
run inside it, so a package that said a span of its own and did not cover
everything in it is widened until it does. The span it ends up with is the one
its bar was already drawn at — the earliest thing in it to the latest — so
nothing moves on any chart. What changes is that the file now says what the
chart was showing, which is what the rule is read against. A package that said
no span of its own says none still. Repeated until nothing moves, so a widening
that is itself inside something carries on up rather than stopping a level
short; and only those two values are rewritten, because a migration that
reflows the rest of the block is one nobody can read the diff of.

### Moving an id

Format 6 is the hardest kind: it renames an artifact, and the rename reaches
the ids. Deliverables became Milestones, `deliverables.md` became
`milestones.md`, and every `D-…` became the `M-…` with the same number.

An id is otherwise the one thing this tool promises never changes — rename an
item, reorder it, re-nest it, and the id is what it was. So the moment one does
change, it has to change **everywhere at once**, and the places one can be
hiding are worth naming: the module's own `id:`, a link to it from another
module's yaml, a saved view's list of items, a diagram layout's keys, and the
workspace's count of how many have been handed out. That last one matters more
than it looks — leave it and the next milestone made is `M-1` over the top of
an `M-1` already there.

Ids move **inside fenced yaml only**. There an id is a link and nothing else,
so changing it is safe. In prose it is a letter and a number somebody typed,
which might be this tool's id and might be a drawing number, and a migration
that guesses at that quietly is the kind this file exists to avoid. A reference
written the tool's own way — `@deliverable.gates` — is unambiguous wherever it
sits, so those move everywhere. The `what` sentence says both things, and tells
the reader to check anywhere they wrote an id out by hand.

What cannot be fixed is what left the workspace. A `D-4` in a commit message, a
spreadsheet or somebody's email stops finding anything, and no step can reach
it. That is the cost of the rename, and the reason it is worth asking about
before doing it rather than after.

**Most changes need no step at all**, and should be shaped so they do not. A new
optional attribute is simply absent from older files. A changed shape can be
read both ways and written the new way — `channel: email` still reads where the
list is now `[email, meeting]` — and those files heal as they are touched, at no
cost to anyone who never opens that item. The number is bumped for the changes
that are genuinely breaking: a rename, a removal, a changed meaning.

A workspace **newer** than the tool reading it is refused outright rather than
migrated, since the files know more than the code does. On a page that updates
itself that usually means the code is the stale half — a tab left open since
before the last release — so the page says to reload first.

## More than one analysis on a page

An artifact's page is its items, and then whatever else the artifact declares of
them, stacked under headings on the one page rather than hidden behind tabs —
you came to look at the parties, and the map and the plan are two more things to
know about the same parties. Each section rolls up, and which are rolled up is
remembered in the browser like a sort or a hidden column.

A **diagram** is the exception: it is the same items *drawn* instead of listed,
so it replaces the list, and the topbar switches between the two.

## A map

An artifact may declare a **map**: a plane its items are placed on, with two of
their own `number` attributes as its axes, each read 0 to 100.

```ts
map: {
  title: 'Stakeholder map',
  x: 'interest',
  y: 'power',
  quadrants: {
    'low-low': 'Monitor',        'high-low': 'Keep informed',
    'low-high': 'Keep satisfied', 'high-high': 'Manage closely',
  },
},
```

Dragging an item writes those two attributes, so the map and the fields on the
item's page are one thing seen two ways — but only one of them asks. An item
starts in the strip of unplaced ones below the plane and is dragged from there
into the quarter it belongs in; dragging it back down onto that strip clears
both numbers and takes it off again.

Its page shows the two as bars and does not ask for either. Where an item sits
among the others is the answer, and the number on its own only looks like one:
42 out of 100 says nothing about how much somebody cares, while the ends of the
scale and a place between them do. Two places to say one thing is one place too
many, and the map is the one that means something. The bars are drawn the same
length whatever their ends are called, since two scales with words of different
lengths are still the same scale. An
attribute a map reads as an axis is not a table column: a pair of numbers says
nothing in a row, and the map is where it is read. The
quarter an item lands in is read from the two halves, which divide at the middle;
the middle itself counts as the low side, so nothing is called decided that
nobody has moved.

The plane is a square of whatever width the page gives it: where an item sits is
a proportion of it, and reads the same however large it is drawn. An item on it
is carried rather than pressed, so the item itself is not a button; its pin is,
and pressing that opens it. Which also gives the map a way in from the keyboard,
since carrying something is a thing hands do.

The pin is the one part with a cursor of its own, because it is the one part
that is pressed. It sits on the spot the two numbers name, and the item's name
runs away from it, inwards — a party out at the right edge would otherwise push
its name off the plane. That is why the pin is on the left of some and the right
of others: it is the name that moves, never the pin.

**Where an item sits is in the module, not in `.pma/layouts`.** The two look
alike and are not. A box on a concept diagram sits where someone dragged it and
means nothing by it, which is why that is kept out of the model; a party at the
top right of the stakeholder map is being *said something about*, and that is as
much the analysis as any other field. So it is an attribute like the rest, in the
item's own yaml block, and it travels with the file.

## A tree

An artifact may declare that its items **nest inside one another** — a work
breakdown, where the top level is the work packages and anything under one is
part of it.

```ts
tree: { role: 'parent', name: 'Part of', depth: 2 },
```

`depth` is how many levels it may go, counting the top one; leave it out and it
goes as far as anyone cares to take it. Activities stop at two — a work package
and the work in it — because a plan that nests for ever is a plan nobody can
see, and a progress figure rolled up through five levels is a number with no one
behind it.

Where a new one goes is asked beside **New**, not afterwards: a dropdown of
everything with room for another, **Top level** by default, and the choice is
kept between presses — somebody filling in a work package's parts says so once
and then presses New five times, rather than making five items at the top level
and moving each one. The row's own **+** is still the quickest way to put one
somewhere else.

The limit is a thing the plan says, not a thing the views work around. It is
read wherever something could be put inside something else, so the **+** is
absent on a row that is already on the last level, that dropdown and **Part
of** do not offer a parent that has no room, and the chart's middle third —
drop it *inside* — reads as *below* instead. It is read again at the write, so `nest`, `place` and
`create` refuse what the views would not have offered. And it is read when a
workspace is opened: a file written before the limit existed is brought into
line rather than drawn wrong. See [Bringing a workspace
forward](#bringing-a-workspace-forward).

The parent is written on the child, in the child's own block:

```yaml
id: A-2
parent: A-1
```

Which is what separates it from the other two kinds of link, and the reason it
is a third kind rather than either of them. A **relation** belongs to neither of
its ends — "gate is related to sill" is no more Gate's than Sill's — so it lives
in a list beside the items. A **parent** is the child's own fact: it is the
child that was broken out of something, and the child that can say so in one
line. And it is not a **trace link**, which runs between artifacts and asks what
covers what; nothing covers anything here, it is one shape made of items.

Checked like anything else: one parent at most, an item of the same artifact,
and no loops. The page offers only the items that cannot make a loop, so one is
never made rather than reported afterwards. A file that does have a loop — written
by hand — still lists, with everything in it on the top line and an error
against it.

The list reads in tree order, stepped in under what each item is part of, until
a column is sorted on: that asks a different question and gets a flat answer.

The stepping in, the catch that folds, and a **breakdown number** — `A1`, `A1.1`,
`A1.1.1` — all live in the id column, which is the one column about where a thing
sits rather than what it is. That number is not the id and could not be. An id is
identity: it is what a link, a layout and a saved view point at, and it is
promised never to change. A breakdown number changes the moment anything is moved
or anything above it is deleted. One says *which* item, the other *where it is
this morning*, so the file keeps the first and the page shows the second. An
item's own page shows both, side by side, so neither is a surprise.

A breakdown is built downwards: every row carries a **+** in the id column, on
hover, that makes one more item inside it. The new item says what it is part of
from the moment it exists, and goes into the file after the last of what is
already in there, so the file reads in the shape it describes.

It is rearranged where it is drawn. On a chart of the same items, every row has
a **grip** at its left edge, and carrying a row says two things at once — where
it goes, and what it is part of — because they are one gesture: this line,
there. A row says three things down its height, in equal thirds. The top third
means above this row, the bottom third below it: either way the carried item
becomes that row's sibling, at that row's depth. The middle third — the most of
it, since it is the thing being aimed at — means inside it, last among whatever
it already holds, and something childless becomes a parent that way.

Everything under the carried row travels with it, in the order the file had it,
and arrives one level deeper or shallower as a block: a breakdown is a shape,
and a shape moves whole. The mark says which of the three it will be: a line
where the row would sit, stepped in to the depth it would sit at, or the whole
target row lit when it would go inside. Dropping below a row that holds others
draws the line under the whole of what is in it, where the row will in fact come
out. A drop that cannot be made — inside itself, or inside something it already
holds — shows no mark at all, and the pointer says so.

**Part of**, on the item's own page, stays for the move that is not a step:
somewhere else entirely, by name.

Anything holding others carries a catch that folds them away, and one button
above does the lot: **Collapse all** while anything is open, **Expand all**
once nothing is. One button rather than two, because only ever one of them was
the one you wanted — and in the middle, some branches open and some not, two
would both sit there pressable, which is a choice nobody has to make. What is folded is a way of reading rather than a
filter: a summary still spans what is under it, and a chart's window still covers
the lot. It stays in the browser, with the sort and the hidden columns.

Each way of looking at a breakdown folds its own way. The shape is one shape, but
what you want out of sight in a list of rows is rarely what you want out of sight
on a calendar: a branch collapsed on the chart to read it as one summary bar is
often the branch being worked through row by row in the list. Folded in common,
closing it in one place closed it in the other, and the summary the fold was for
went with it.

## A chart

An artifact whose items carry dates may declare a **Gantt chart**: its items
along a calendar, in the order its tree reads.

```ts
gantt: { title: 'Gantt chart', from: 'start', to: 'finish', progress: 'progress', within: true },
```

A bar is about when the work happens, and it has three holds that say the whole
of that. Drag its body to move the activity through time; pull either end to
change where the work starts or finishes.

An end goes to **the day the pointer is over**, whereabouts in that column the
pointer happens to be: pointing at a column and saying "it finishes here"
should put the end in that column, not half a day short of it until the
pointer is past the middle — zoomed in to a cell a day, half a day is twenty
pixels of the bar refusing to follow. The day is measured against the calendar
rather than against where the pointer started, so it stays right when a drag
reaches the edge and the chart scrolls under it. Carrying the whole bar is a
different gesture — it was taken hold of somewhere along its length and keeps
that hold — so it travels by whole days from where it was. The ends carry a cap and a grip at
all times rather than only under the pointer — a hold you have to go looking
for is a hold nobody finds — and they strengthen as the pointer comes over the
bar. Each writes the dates straight back onto the item, so the chart and the
table are the same thing seen two ways. **Add** makes another item without
leaving the chart.

How far along the work is belongs to the activity rather than to the calendar,
so it is set beside the name rather than on the bar. The left pane is a little
table of its own — which item it is, what the work is called, and how far along
it is. The id is the item's own, `A-2`, not the breakdown number `A1.1` the
list shows in its place: the chart has no column saying which item a bar is,
and when the person beside you is pointing at a bar and asking about it, what
you both need is the name it will still have tomorrow. The
progress column is a slider per row, taking its name and its ends from the
attribute the chart was pointed at. A summary shows the figure it takes from
its parts and offers no slider: it has already been answered. Its own page says
the same — the field there is the rolled figure, read-only, with the reason in
its tooltip. One question, one answer, in both places; a figure written by hand
on the parent would quietly lose to the one worked out, every time a part
moved. Nothing is written until the slider is let go.

Zoom is how wide a day is drawn, stepped in and out along a ladder of widths,
and the calendar divides itself to suit: days under weeks when they are wide
enough to read, then weeks under months, then months under years. A division
names itself in full on the top row and leaves out whatever the row above has
already said, so a week under a row of months is `7`, not `7 Sep` — the month
is right there, and saying it on every week is both a word nobody reads and the
width that made the labels crowd. **Zoom to fit**
puts the whole window on screen, and that is where an unzoomed chart starts, so
it takes the room it is given rather than a strip of it. How close it is zoomed
is a way of looking, so it stays in the browser with the sort and the hidden
columns. Weekends are shaded where the days are drawn one by one, and today is a
line down the chart wherever it falls inside the window.

**An item with others under it is a summary.** Its bar is the whole of what is
in it: the span of its children, and its own dates too where it has any, since
something half broken down is still partly work of its own and dropping what was
written on it would take that work off the chart. How far along it is, though,
is its parts' answer — their progress weighted by how long each one runs, so a
fortnight finished counts for more than a day. A summary is drawn flatter and is
not dragged: the way to move it is to move its parts.

### The work in a package runs inside it

`within: true` says that a part may not begin before its whole or end after it.
It is the plain meaning of a work package: the package is a window of the
programme, and the work in it happens in that window. A part may sit anywhere
inside — early, late, with slack at both ends — but not outside.

**Only where the whole says a span of its own.** One that says none is not
claiming a window at all: it is leaving the question to its parts, and its bar
goes on being read off them, which is the ordinary case for a package nobody
has scheduled yet. So the rule is something you opt into by writing dates on
the package, not something that fights you before you have.

It is measured against the whole's **own** dates, never against its bar. A bar
is read off what is in it, so measuring a part against it would be measuring it
against itself: every part would fit, always, and the rule would say nothing.
Written dates are the only thing here that is a claim rather than a summary —
and once the parts are inside, the bar and the written dates are the same span,
which is why giving a package dates does not move its bar.

The rule is read wherever a date could be set, so a span that would break it is
not offered rather than refused afterwards:

- The **date fields** on a part's page take the whole's window as their limits,
  so the picker greys out the rest.
- **Dragging a bar** holds it inside. Carried whole, a bar pushed past an edge
  slides back against that edge and keeps its length, because dragging is one
  gesture about one thing — when the work happens — and that is what the hand
  meant. Only a bar longer than the window it is in gives up length, and then
  it gives up exactly the overhang. Pulled by an end, that end stops against
  the edge.
- **Dropping a bar into a package** that does not run long enough to hold it is
  not offered, the same way a nesting past the depth limit is not. Beside it is
  always somewhere it can go.
- The **write** refuses either way round, as the backstop under all of those: a
  part stepping outside its whole, and a whole drawn in so far that it no
  longer covers its parts. The message says which two it is about and what the
  window is.
- The **checks** report a file that already says otherwise, once, on the part —
  one breach is one problem, and reporting it on the whole as well would say
  the same thing twice and leave the reader hunting a second fault.

## How a bar stands

A bar is coloured by how the work stands against today: **done**, **in progress,
on track**, **delayed**, or **not started**. A key sits at the end of the
toolbar, since a colour that has to be looked up elsewhere says nothing.

It is worked out, never written down. A status someone sets by hand is a second
answer to a question the dates and the progress have already answered, and the
two part company the moment either changes.

- **Done** — progress is 100, whatever the calendar says.
- **Not started** — nothing done, and its start is still to come. It cannot be
  late for work that has not come round yet.
- **Delayed** — past its finish and not done, however nearly done it is; or
  behind by more than a day of its own work.
- **In progress, on track** — anything else.

Behind is measured in the activity's own days rather than in percentage points,
which keeps one rule fair to a fortnight and to half a year: three weeks long
and 30% through the first of them is where it should be, five weeks long and 5%
in is not.

A summary is coloured the same way, from the span and the progress it takes from
its parts — so a work package reads as delayed when what is in it is.

The window the chart draws is the **project's own span**, from
`.pma/workspace.yaml`, set in **Project settings** — how long the project runs is
the project's own business, not one chart's. Either end left empty is
decided by the work itself, with a week's room either side; with no work and
nothing said, the month around today, so an empty chart is still a calendar.

## A trend

An artifact whose items keep a series of estimates — a `log` section whose
`entry` is `date` — may declare a **milestone trend analysis**: the day a thing
was expected, told against the day it was told on.

```ts
trend: { title: 'Milestone trend analysis', section: 'Forecasts', delivered: 'delivered' },
```

Both axes are the same calendar at the same scale, which is the whole trick.
The diagonal is then where the two agree — the day a thing would be due if it
were due now — and the shape of a line is the news. Flat is a promise being
kept. Climbing at the diagonal's own angle is losing a week every week. Falling
is being pulled in. A line meets the diagonal on the day the thing lands, and
can never cross it, because nothing is expected in the past.

Each line carries how far it has moved from what was first said, which is the
one number a trend is read for. A line is lit by hovering it or its name in the
key; its name opens it.

### Thinning it from the list

A chart of twenty lines over one another is read by taking some of them away.
The list above it is where that is said, because the list is where they are
already arranged: one row at a time, or a whole group at once — which is the
point of grouping them, since a chart is thinned an activity's worth at a time
far more often than a milestone at a time.

Hidden is **off the chart and nothing else**. The row is not removed, dimmed,
greyed or moved — it is the same row it was, in the same place, in the same
ink. Only the chart below changes, and a struck-through eye says so.

That took a version to get right. The row was dimmed at first, to show what
was hidden, and it read as a milestone that had been taken away rather than a
line that had been put away: the register and the chart are two different
questions, and an answer to one should not look like an answer to the other.
A control that quietly degrades the thing it is meant to leave alone is a
control nobody trusts twice.

It is a way of looking rather than anything about the item, so it stays in the
browser with the sort and the hidden columns, and no file says a word about
it.

A hue is taken from where a line sits among **all** of them, not among the ones
left on. Hiding one would otherwise re-colour the rest, and the line you were
following would be a different colour than it was a moment ago.

### Notable dates

The workspace may name notable dates — the fixed days the rest is read
against, a hearing, a season's end:

```yaml
dates:
  - on: 2027-02-01
    name: Hearing
```

They belong to the workspace rather than to any artifact, for the same reason
the project's span does: nothing is owed on them and nothing is done on them.
They are the fixed points the rest is judged by, which is why a chart draws one
as a line across everything it shows rather than as another item among the
items. Kept in the order they were written — a list somebody wrote is a list
somebody meant.

Set in **Project settings**, beside the name and the span, because that is what
they are: something the workspace says about itself rather than about anything
in it. They were tried in the trend's own toolbar for a version, on the
grounds that you should edit a thing where you can see it — but they are not
the trend's, they are every chart's, and an editor living in one of the charts
they are drawn on made the other one look like an afterthought.

**Which charts draw which dates is not in the file.** Settings is where a date
is written down; each chart asks separately which of them it should show, from
a control in its own toolbar beside Columns. The same hearing worth a line on
the Gantt is often noise on the trend, and a date that matters in March is
noise in September — so it is a way of looking, kept in the browser per chart,
and the file goes on holding every date somebody wrote down. Nothing anybody
chooses here changes what anybody else sees.

A notable date has no id, so a chart remembers what it is leaving out by day
and name together. Rename a date and it comes back on, which is the right way
round: a line you had put away is not a line you would want silently kept away
from something you have since changed.

This went the other way first — a `hidden: true` on the row, in the file, for
everyone. It is the obvious place to put it and the wrong one: it makes one
reader's question about one chart into a fact about the project, and it cannot
say "on the Gantt but not the trend", which is the thing people actually want.

Dates are drawn on **both charts that read a calendar**, against whichever axis
the calendar is:

- On a **milestone trend**, **horizontally** — the side of that chart is the
  day a thing is expected, so a line above one is a milestone forecast to land
  after it. The window stretches to take a date in even where no line reaches
  it, since that a milestone is nowhere near one of them is exactly the sort of
  thing the chart is being asked.
- On a **Gantt**, **vertically** — time runs along the bottom there, so the
  line falls where the day does and the bars either side of it are the work
  before and after. The window does **not** stretch: a Gantt's window is the
  project's span, which somebody set on purpose, and widening it to reach a
  date would quietly re-scale the whole plan. A date outside it is simply not
  drawn.

Same fact, same dashed plain ink, drawn against whichever axis is the
calendar.

### The lines that belong to nobody

Three of the lines on a trend are not anybody's: the diagonal, today, and each
notable date. All three are drawn in **the ink the words are** — the
only colour on this chart belongs to a milestone, so a generic line that
borrowed one read as a line of its own, and the red they used to share read as
a warning nobody had issued.

They are told apart by **how they are drawn** rather than by what colour they
are, which survives both themes and a black-and-white print:

| Line | Drawn | Says |
|---|---|---|
| Diagonal | solid, heaviest | where told and expected agree |
| Today | dotted, vertical | where the reader is standing |
| A notable date | dashed, horizontal | a fixed point the rest is judged by |

Today and each notable date are named on the chart. A label carries the
background out around its own letters, so it stays readable wherever it lands —
over the diagonal, over somebody's line.

## A plan

An artifact may also declare a **plan**: a table kept beside its items, in the
same module, under a heading of its own.

````markdown
# Communication plan

```yaml
plan:
  - { with: P-1, about: Progress against the baseline, how: meeting, when: monthly }
```
````

A line per thing to be *done*, rather than per thing that exists — which is why
it is not an artifact of its own, and why it is a list beside the items rather
than a field on one: "a monthly progress meeting with the authority" belongs no
more to the authority than to the meeting. The same reasoning as the Relations
list, and the same shape on disk.

The columns are the schema's:

```ts
plan: {
  title: 'Communication plan',
  columns: [
    { key: 'with',  name: 'With',  type: 'item' },
    { key: 'about', name: 'About', type: 'text' },
    { key: 'how',   name: 'How',   type: 'enum', follows: 'channel' },
    { key: 'when',  name: 'When',  type: 'enum', values: ['weekly', …] },
  ],
},
```

`item` names one of the artifact's own items. `enum` takes either its own
`values` or, with `follows`, those of an attribute — so a plan's How cannot
drift from the channels a party may have, and a new line starts from the first
channel that party actually prefers. A column the schema does not declare is dropped on
read, so the file cannot grow fields the page has no way to show, and a row
naming an item that is not there is an error like any other.

A row has no identity — two lines may say the same thing — so every change
writes the whole table. Which also means undo catches it for nothing.

## The definitions

`src/core/definitions.ts` declares the two **categories** — `project`, the running
of the work, and `product`, the system that work builds — then every artifact:
which category it is under, its name, file, label, icon, attributes, and which
ways of looking at it it offers beyond the list — a `diagram`, a `map`. Then every link between artifacts, in two registries
that are never merged:

- **Trace links** join two artifacts. That is the traceability graph, and a
  missing required one is a gap in coverage. Directed, and the only kind that can
  be required. One marked `covers` also asks that every upstream item be reached
  by it.
- **Relations** join two items of one artifact (`on`). That is the model the
  artifact describes, drawn rather than traced: made on the diagram by drawing
  the line, and on the item's page — where there is nothing to draw on — with
  the **Add relation** row.

A category is a tab at the top of the sidebar, holding its own artifacts and the
traceability view of its own chain. They are shown in the order declared, and the
app opens on the first one that has an artifact in it.

A category reaches no file: which half an artifact is in is the tool's, like the
artifact itself, so nothing in a workspace records it and no module moves when
one is added.

The project half holds four artifacts. **Parties** is built: its page is the
register, a stakeholder map and a communication plan, three sections of one
thing, which is why the page carries a `pageTitle` of its own — the parties, the
map and the plan together are a stakeholder analysis, while the plural still
names the items. **Activities** is the work breakdown and its chart.

**Risks** is a register, which is a list of things that have not happened. Each
carries when it was entered, when it stops being a risk, how likely it is and
what it would cost — the two five-point scales a register is built on,
`improbable … frequent` and `negligible … catastrophic` — and two plans in
prose: **Mitigation**, how to prevent it and make it less likely, and
**Contingency**, what to do if it happens anyway. They are different questions
and they are written at different times: the first is how the risk is kept off
the project, the second is what is already agreed for the day it is not.

Its **level** is not asked for. It is the matrix: the two scales multiplied,
counting each from one, and the answer banded `low · medium · high · extreme` at
4, 9 and 14. Multiplied rather than averaged, because something that happens
constantly and costs nothing is not a middling problem, and something
catastrophic but improbable is not a trivial one. A value written by hand still
wins, for the risk that is worse than its two numbers say.

A risk that happens is still the same risk, so it is not moved or copied
anywhere. **Realised** is a switch: it asks whether, and keeps the day it was
thrown beside it, because a register wants to know when. Throwing it opens two
more sections — **Actions taken**, what was actually done, which is rarely
exactly the contingency, and **Findings**, what the project knows now that it
did not before. Until then those two are not on the page at all: a field nobody
can fill in yet is a field in the way.

That is `when: { set: '…' }`, which an attribute or a section may carry: shown
only once the attribute it names says something. It governs the item's page and
not the table, since a column belongs to the artifact rather than to any one
item and would otherwise come and go as rows were edited. A file written by hand
can still say what the page would not have let it — findings on a risk that has
not happened — and the check says so rather than hiding it.

The register is then both a list of what might go wrong and a record of what
did, which is the only way the second one ever gets written.

**Milestones** are the dates the project is judged by. Each may say which
activity it comes out of, and may equally say nothing: a report the funder asks
for is owed before it is anybody's work. That is one of the two optional trace
links in the schema — `required: false`, and covering nothing in either
direction, so a milestone that stands alone is not a gap and neither is an
activity that reaches none. Where it is set the list groups under it, so the
register reads as the breakdown does.

Not everything handed over is one. An activity names what it produces on its
own page, in a line each, and a handful of those are worth a date, a forecast
and a place on a chart — those are the milestones. The register is small on
purpose: a register of everything owed is a register nobody reads. See
**a list of names**, below, for the other half of that.

### A list of names

`list` is an attribute whose value is an ordered list of plain names and
nothing else:

```yaml
deliverables:
  - Fabrication drawings
  - Mill certificates
  - Works test certificate
```

An activity carries one, on a work package or on the work inside it, because
both hand things over and which level a thing comes out of is the author's to
say.

It is for what is worth writing down and not worth making an item of. Most of
what an activity produces is a drawing, a report, a signed-off panel: real,
owed to somebody, and carrying no date of its own, no state, and nothing that
would ever be linked to it. Giving each one an id, a register and a row would
be paying the full price of an artifact for a line of text.

So the line of text is the whole of it. A name, nothing else, and **no link to
the milestone register** — not even where the words match. The few things worth
a date get made milestones, and say which activity they come out of from their
own side, which is a trace link and is checked like one. Nothing matches the
two up, because a name is a name: a tool that quietly decided
`Fabrication drawings` here and `Fabrication drawings` there were the same
thing would be inventing a link nobody wrote, and getting it wrong the first
time somebody renamed one.

The rule for when a list entry has outgrown the list is the useful one: **the
moment it needs a date or a state, it is not a list entry any more.** It is an
item in some register, and should be made one.

An empty list is not written at all. A key with nothing under it reads as
somebody having answered "none", and nobody did — the same reasoning as an
absent `channel`.

This artifact was called **Deliverables** until format 6, which renamed it
along with its module, its label and its ids. See the step for what moved.

A milestone keeps a **Forecasts** section: on each day it was asked, the day
it was then expected. That is a `log` whose `entry` is `date` rather than prose
— the same dated list, with a date on both sides of the colon:

```markdown
### Forecasts

- 2026-08-03: 2027-03-19
- 2026-09-07: 2027-03-26
```

The first entry is the baseline of the series — what was said the first time
anybody asked.

Beside the series a milestone carries a **due** date: the day it is owed.
These are two questions, not one said twice. Due is what was *agreed*, and it
holds still until somebody agrees something else; a forecast is what it looks
like *from here*, and there is a new one every time the question is asked. A
slip is the distance between them, which is what the trend draws.

This field was once deliberately absent, on the grounds that a second copy of
the baseline would drift from the series it was taken from. That risk is real
and the answer is to keep them distinct rather than to go without: due is not a
copy of the first forecast, and nothing keeps the two in step, because agreeing
a new date and expecting a different one are different events. Set due once,
and again only when it is genuinely re-agreed.

The product artifacts form one chain because each really does come from the
last. A risk and an activity do not stand in that relation, so nothing joins
them.

Attribute types: `text` · `markdown` · `enum` · `number` · `date` · `bool` ·
`members` (an ordered list of names with optional types, as a UML class's
attributes; shown on the item's page and diagram box, not as a table column).
Deliberately small; anything richer wants to be a linked item, not an attribute.

An `enum` that says `many` may hold more than one of its values at once, and is
written as a list on one line:

```yaml
channel: [email, meeting]
```

A party answered by email and seen at the monthly meeting is reached by both,
and making it choose would make it lie. The values are written in the order the
definitions declare them, however they were chosen, so the file reads the same
whoever clicked what. On its page they are a row to turn on and off rather than
a list to pick one from; in a table the cell holds a badge each; searching finds
a row by any one of them, and filtering on a value keeps every row that holds
it. A plan column that `follows` such an attribute takes the first — a line of a
plan is one conversation, held one way.

A `number` that runs between two ends says so, and is edited as a slider with
the figure beside it rather than as a box to type in:

```ts
progress: { type: 'number', default: 0, scale: { min: 0, max: 100, step: 1, unit: '%' } },
```

Where the figure says less than its extremes do, the scale names its two
**ends** and they are written either side of the handle:

```ts
interest: { type: 'number', scale: { min: 0, max: 100, ends: ['indifferent', 'invested'] } },
```

It writes when the slider is let go, and what it stores is the plain number it
always was.

A slider has no way to sit at nothing — every position on it is a value — so a
field that may be empty says so beside the handle rather than by where the
handle is: the figure reads `—` until the handle is taken hold of, and a cross
beside it puts the field back to empty. Otherwise a party nobody has placed
would be indistinguishable from one placed at the very bottom left, and there
would be no way to take one off the map again.

An enum may be **derived** from other enums instead of being asked for, and is
then shown as **Auto (what it works out to)** above the values that override it.
`mean` averages the sources' positions in their own lists — a requirement's
priority from its cost and its risk. `product` multiplies two of them, counting
from one, and bands the answer: the risk matrix. Either way a written value wins,
and the attributes it is worked out from stop showing their own badges on a
traceability card, since the answer is already there.

An attribute or a relation may carry a `description`: a sentence or two on what it
means, shown behind an (i) beside it. Written only where the name does not say
enough — which way a relation reads, what separates two enum values.

(Until format 1 each workspace declared its own artifacts in a `.pma/schema.yaml`.
Every workspace in fact wanted the same ones, and a workspace-level copy of the tool's
vocabulary only let them drift apart, so the definitions moved into the tool.)

## Deliberately not doing

- No `order` attribute. Order is the file's own order, which only an artifact
  whose items nest can rearrange; everywhere else sorting answers the question
  and is a view concern.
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

Kept out of the modules on purpose. Positions are **workspace** data — an
arrangement you made should come back, and travel with the repo — but they are
not part of the **model**: an item means the same thing wherever it sits. Keeping
them out of the yaml blocks also stops them becoming attributes, and so columns.

An item with no entry is placed on a grid, so a workspace that has never been
arranged still opens as a readable diagram. Deleting an item forgets its
position.

**Auto layout** (in the palette, under Draw) arranges what is on the canvas — the
current view, not the whole model — as a layered diagram, the method Throughline
uses and the usual one for UML class diagrams: hierarchy runs top to bottom (the
general concept above its kinds, the whole above its parts), associated concepts
share a layer, rows are ordered to cut crossing lines, and unconnected groups are
tiled side by side. Which relations are hierarchy is read from their notation, not
their names. The arrangement keeps its top-left corner where it was, writes every
position at once, and is one step for Undo. Since positions are shared, boxes
moved in one view move in all of them.

## `.pma/views/<artifact>.yaml`

Saved ways of looking at one artifact's diagram, beside its layout. A view is a
subset of the items, listed:

```yaml
views:
  - name: Lock assembly
    items: [ C-2, C-3, C-5, C-8 ]
```

**A list, not a rule.** However a view was arrived at — Scope, Remove, ticking
items one at a time — what is saved is what was on screen. **Relations are not
listed:** a line is drawn whenever both its ends are in the view. A relation is
never wanted out of a view while both the things it joins are in it, so it
follows them.

What changes a view's list:

- **Scope** keeps the selected item and whatever links to or from it.
- **Remove** takes the selected item out.
- **The items dropdown** lists every item, ticked if it is in the view; ticking
  and unticking puts items in and takes them out.
- **Clear filter** puts every item back.
- **Drawing** a new item inside a view adds it to that view, or it would vanish on
  placement. Items made elsewhere are not added: that is what a list means.

Editing what a view shows is an edit to that view, not a step out of it: the view
stays selected and a dot says it differs from what is saved. **Default** is not
saved: it is everything, always.

A view holds no positions. Move a box and every view moves with it, because where
things sit is the layout's business and what you are looking at is this file's.
Nor does it touch the model: taking something out of a view removes it from a
diagram, never from the workspace.

An entry naming something since deleted is skipped on display and dropped the
next time that view is saved, so deleting an item need not reach into every view
— and undoing the delete brings it straight back into the views that had it.

Workspace data, like the layout — a way of looking at a model is worth keeping and
worth sharing, unlike which column a table is sorted by, which stays in the
browser.

## Reserved, not built

`.pma/baseline.yaml` — what each trace link was last cleared against, so a link can
be flagged **suspect** when its upstream item changes. No format decision here may
make it impossible; nothing else about it is v1's problem.
