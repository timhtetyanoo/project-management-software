/** The vocabulary here follows docs/002-terminology.md: artifacts, items,
 *  modules, attributes, trace links, relations. These are the shapes of the
 *  tool's format; the format itself — which artifacts there are — is declared
 *  once, in definitions.ts. */

/** `members` is an ordered list of names, each with an optional type — the
 *  attributes of a UML class. Written as a yaml map, name to type.
 *
 *  `list` is an ordered list of plain names and nothing else. For the things
 *  worth writing down but not worth making items of: each one is a name, has
 *  no id, is not linked to and carries no fields. The moment one of them needs
 *  a date or a state it is not a list entry any more — it is an item in some
 *  register, and should be made one. */
export type AttributeKind = 'text' | 'markdown' | 'enum' | 'number' | 'date' | 'bool' | 'members' | 'list';

/** One entry of a `members` field. */
export interface Member { name: string; type: string }

/** A `members` value as a list, in file order, whatever shape it was read in.
 *  A name with no type has an empty type. */
export function membersOf(value: unknown): Member[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .filter(([name]) => name.trim())
    .map(([name, type]) => ({ name: name.trim(), type: type == null ? '' : String(type).trim() }));
}

/** A list of members as the map a file holds: names unique, first one kept,
 *  a missing type written as nothing rather than a placeholder. */
export function membersValue(members: Member[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const m of members) {
    const name = m.name.trim();
    if (!name || name in out) continue;
    out[name] = m.type.trim() || null;
  }
  return out;
}

export interface AttributeDef {
  type: AttributeKind;
  values?: string[];
  /** Whether more than one of its values may be chosen at once — a party
   *  reached by email and at the monthly meeting is reached by both, and
   *  making it pick would be making it lie. Written as a list, and read
   *  through `valuesOf` wherever it is shown or searched. Only for `enum`. */
  many?: boolean;
  default?: unknown;
  required?: boolean;
  /** One or two sentences on what the field means, shown behind an (i) beside
   *  it. Only worth writing where the name does not say enough. */
  description?: string;
  /** Worked out from other enum attributes when none is written. A written
   *  value overrides it either way.
   *
   *  `mean` takes the average of their positions in their own value lists,
   *  rounded half up, and picks the value at that position here.
   *
   *  `product` multiplies two of them, counting each from one, and bands the
   *  answer: it is the risk matrix, where likelihood and severity multiply
   *  rather than average — something that happens constantly and costs
   *  nothing is not a middling problem. `bands` holds the top of each value
   *  but the last, so four values take three numbers. */
  derive?: { mean: string[] } | { product: { of: [string, string]; bands: number[] } };
  /** When it is asked for at all. `kinds` limits it to items of those kinds —
   *  a requirement's quality only on quality requirements. `set` limits it to
   *  items where another attribute says something: a risk's findings only
   *  once the risk has happened. A field nobody can fill in yet is a field
   *  in the way.
   *
   *  `set` is about the item's own page. A table column is about the artifact
   *  rather than any one item, so it stays either way — otherwise a column
   *  would come and go as rows were edited. */
  when?: { kinds?: string[]; set?: string };
  /** A date shown as a switch rather than a box: on means it happened, and
   *  the day it was switched on unless another is chosen. For the dates that
   *  are really a yes-or-no with a when attached. Only for `date`. */
  toggle?: boolean;
  /** A guide to an enum's values, opened from beside the field: its title, and
   *  what each value means with the parts it covers. */
  guide?: { title: string; intro?: string; values: Record<string, { description: string; covers?: string[]; formerly?: string }> };
  /** A number that runs between two ends rather than being typed free: shown
   *  as a slider with the figure beside it, and written back as the plain
   *  number it is. Only for `number`. */
  scale?: {
    min: number; max: number; step?: number; unit?: string;
    /** What the two ends mean, written beside them. For a scale whose figure
     *  says less than its extremes do: 42 out of 100 is not an answer to how
     *  much a party cares, while "low" and "high" either side of the handle
     *  is. */
    ends?: [string, string];
  };
  /** Whether its value colours the item's box on a diagram: each value a
   *  soft tint of its own, which the diagram can switch off. The values are
   *  named in the stylesheet, so a value with no colour there stays plain.
   *  Only for a single-valued `enum`, and only one per artifact. */
  tint?: boolean;
  /** Whether an item with this switched on is starred wherever its title is
   *  shown — the list, its page, traceability cards — so it stands out from
   *  the rest. Only for `bool`. */
  star?: boolean;
  /** Whether it shows as a badge on traceability cards. On unless said. */
  onCards?: boolean;
  /** Kept in the file and read by the page, but never shown as a field or a
   *  column: which shape a description is written in is the page's own
   *  business, not something to fill in. */
  hidden?: boolean;
}

/** Whether an attribute applies, given its `when`: to items of a kind, and —
 *  where the item's own attributes are to hand — whether what it waits on has
 *  been said. Asked without them, only the kind is judged, which is what a
 *  column wants. */
export function applies(def: AttributeDef, kind: string | undefined, attributes?: Record<string, unknown>): boolean {
  if (!def.when) return true;
  if (def.when.kinds && !(kind !== undefined && def.when.kinds.includes(kind))) return false;
  if (def.when.set && attributes && !isSet(attributes[def.when.set])) return false;
  return true;
}

/** What an attribute holds, as a list: one value for an ordinary attribute,
 *  several for one that may hold more than one, and none where it says
 *  nothing. Everything that shows, sorts, filters or exports a value goes
 *  through here, so neither shape is a special case anywhere else. */
export function valuesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  const one = value === undefined || value === null ? '' : String(value).trim();
  return one ? [one] : [];
}

/** A `list` value as the names it holds, in file order, whatever shape it was
 *  read in: trimmed, the empty ones dropped, and no two the same. A single
 *  name reads as a list of one, so a file written by hand is not punished for
 *  leaving the brackets off. */
export function listOf(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : value == null || value === '' ? [] : [value];
  const out: string[] = [];
  for (const one of raw) {
    const name = String(one).trim();
    if (name && !out.some((had) => had.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

/** Whether an attribute says anything. Nought is something; an empty box is
 *  not, and neither is a date nobody has set. */
/** Whether an item carries a star: any `star` switch of its artifact is on. */
export function isStarred(item: { attributes: Record<string, unknown> }, artifactDef: ArtifactDef | undefined): boolean {
  return !!artifactDef && Object.entries(artifactDef.attributes)
    .some(([name, def]) => def.type === 'bool' && def.star && item.attributes[name] === true);
}

/** What a star stands for, as its switch is named: "Key". */
export function starName(artifactDef: ArtifactDef | undefined): string {
  const name = Object.entries(artifactDef?.attributes ?? {}).find(([, def]) => def.type === 'bool' && def.star)?.[0] ?? '';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

/** Whether items of this kind stand alone, holding no trace links. */
export function isStandalone(artifactDef: ArtifactDef | undefined, kind: string | undefined): boolean {
  return !!artifactDef?.kinds?.find((k) => k.key === kind)?.standalone;
}

/** The labels an artifact's ids may carry: one per kind, or its own. */
export function labelsOf(artifactDef: ArtifactDef): string[] {
  return artifactDef.kinds?.length ? artifactDef.kinds.map((k) => k.label) : [artifactDef.label];
}

/** The kind an id's label says, for an artifact with kinds. */
export function kindOfLabel(artifactDef: ArtifactDef, label: string): string | undefined {
  return artifactDef.kinds?.find((k) => k.label === label)?.key;
}

/** The label new items of a kind take — the first kind's when none is said. */
export function labelFor(artifactDef: ArtifactDef, kind?: string): string {
  if (!artifactDef.kinds?.length) return artifactDef.label;
  return (artifactDef.kinds.find((k) => k.key === kind) ?? artifactDef.kinds[0]).label;
}

/** An attribute's value as shown: what is written, else what it works out
 *  to, else its default. */
export function attributeValue(attributes: Record<string, unknown>, name: string, artifactDef: ArtifactDef | undefined): unknown {
  const written = attributes[name];
  if (written !== undefined && written !== null && written !== '') return written;
  const def = artifactDef?.attributes[name];
  return (def && artifactDef ? derivedValue(attributes, def, artifactDef) : undefined) ?? def?.default;
}

/** The attributes a derived one is worked out from, whichever way it is
 *  derived. Asked by anything that wants to show the answer rather than the
 *  workings — priority, not cost and risk. */
export function derivedFrom(def: AttributeDef): string[] {
  if (!def.derive) return [];
  return 'product' in def.derive ? def.derive.product.of : def.derive.mean;
}

/** What an attribute works out to from the ones it is derived from, if it is
 *  derived and they are all set. */
export function derivedValue(attributes: Record<string, unknown>, def: AttributeDef, artifactDef: ArtifactDef): string | undefined {
  if (!def.derive || !def.values?.length) return undefined;
  /** Where a value sits in its own list, from nought. Below nought where it
   *  says nothing, which is what stops a derivation half-made. */
  const at = (source: string) =>
    (artifactDef.attributes[source]?.values ?? []).indexOf(String(attributes[source] ?? ''));

  if ('product' in def.derive) {
    const { of, bands } = def.derive.product;
    const [a, b] = of.map(at);
    if (a < 0 || b < 0) return undefined;
    const score = (a + 1) * (b + 1);
    const band = bands.findIndex((top) => score <= top);
    return def.values[band < 0 ? def.values.length - 1 : Math.min(band, def.values.length - 1)];
  }

  const positions = def.derive.mean.map(at);
  if (positions.length === 0 || positions.some((p) => p < 0)) return undefined;
  const mean = positions.reduce((a, b) => a + b, 0) / positions.length;
  return def.values[Math.min(def.values.length - 1, Math.floor(mean + 0.5))];
}

/** A part of an item's description with a heading of its own — a decision's
 *  Context or Rationale. Written as a `###` heading in the description, so the
 *  file stays plain markdown. */
export interface SectionDef {
  title: string;
  /** Only shown once another attribute says something — a risk's findings
   *  once it has happened. The same rule as an attribute's `when.set`, and
   *  for the same reason: a field nobody can fill in yet is in the way. */
  when?: { set: string };
  /** Sections that are edited together under one name — a decision's story is
   *  six of them under "Description". Without one, a section stands alone. */
  part?: string;
  /** The words that lead into it when its part is read as one sentence. */
  lead?: string;
  /** Shown in the empty field. */
  placeholder?: string;
  /** What belongs in it, shown behind an (i). */
  description?: string;
  /** Whether it can also hold a trade-off analysis: see tradeoff.ts. */
  tradeoff?: boolean;
  /** Whether it is a log of dated entries rather than prose: see log.ts. */
  log?: boolean;
  /** What each log entry holds. Prose unless said. `date` makes it a series
   *  of estimates — on this day, that was the day expected — which is what a
   *  trend is drawn from: see trend.ts. */
  entry?: 'date';
}

/** One kind of item within an artifact — a functional requirement, a
 *  quality requirement. Each has its own label, so its own numbering (`FR-3`,
 *  `QR-1`) and its own table, while still being the one artifact to trace
 *  links, checks and the traceability view. */
export interface KindDef {
  key: string;
  name: string;
  plural: string;
  /** Its name in the sidebar, under the artifact's: "Functional". */
  short: string;
  label: string;
  /** Stands on its own in the chain: never asked to trace anywhere, and
   *  nothing is asked to cover it — a constraint, noted for the limit it puts
   *  on the solution. It may still hold the links its artifact can hold; a
   *  constraint that did come from a need can say so. They are offered to it,
   *  never demanded of it. */
  standalone?: boolean;
}

/** One of the two halves everything is split into: **Product** — the system
 *  being built and the reasoning behind it — and **Project** — the running of
 *  the work that builds it. Each is a tab at the top of the sidebar, holding
 *  its own artifacts and nothing else.
 *
 *  The split is about subject, not about time: a stakeholder's need is product
 *  whenever it is written, and a risk to the schedule is project. */
export interface CategoryDef {
  key: string;
  name: string;
  /** One line on what belongs in it, in its own words. */
  lead: string;
}

/** A plane the items are placed on, two of their own number attributes as its
 *  axes, each read 0 to 100, and a name for each quarter of it.
 *
 *  Where an item sits *is* the analysis — a stakeholder in the top right is
 *  being told something about — which is what separates this from a diagram's
 *  layout, where position is only how you happened to arrange the boxes. So it
 *  is stored on the item, in the module, and travels with it; `.pma/layouts`
 *  never hears about it. An item with neither axis set is simply not on the
 *  map yet. */
export interface MapDef {
  /** What this analysis is called, above it on the page. */
  title: string;
  /** The attribute each axis reads and writes. */
  x: string;
  y: string;
  /** What each quarter of the plane means, keyed by which half of each axis it
   *  is in: `<x>-<y>`. */
  quadrants: Record<'low-low' | 'high-low' | 'low-high' | 'high-high', string>;
}

/** One row of a plan, by column key. Free text throughout: what a column may
 *  hold is the schema's to say and the check's to enforce, not the shape's. */
export type PlanRow = Record<string, string>;

/** A table kept beside an artifact's items, in its own module: a line per
 *  thing to be done rather than per thing that exists. A communication plan is
 *  one — who is told what, how, and how often.
 *
 *  A row belongs to no single item, the way a relation belongs to neither of
 *  its ends, so it is a list of its own rather than a field on one. */
export interface PlanDef {
  /** The heading its block sits under in the module, and what the view is
   *  called above it. */
  title: string;
  columns: {
    key: string;
    name: string;
    /** `item` is one of the artifact's own items; `enum` is a closed list;
     *  `text` is free. */
    type: 'item' | 'enum' | 'text';
    /** An enum's values, where they are the plan's own. */
    values?: string[];
    /** An enum's values taken from this attribute of the artifact instead, so
     *  the two cannot drift apart. A new row starts from what the item named
     *  in the row's `item` column holds there. */
    follows?: string;
  }[];
}

/** Items of this artifact nest inside one another: a work breakdown, where
 *  the top level is the work packages and anything under one is part of it.
 *  See tree.ts for why the parent is written on the child rather than in a
 *  list beside the items. */
export interface TreeDef {
  /** The field the parent is written under, which is also the role of the
   *  link it reads as. */
  role: string;
  /** What that field is called on the item's page. */
  name: string;
  /** How many levels the breakdown may go, counting the top one. Absent means
   *  as many as anyone cares to make.
   *
   *  A limit is a thing the plan says, not a thing the views work around: it
   *  is read wherever something could be put inside something else, so a
   *  nesting that would go past it is never offered rather than refused after
   *  the fact, and read again when a workspace is opened, so files written
   *  before the limit existed are brought into line rather than drawn wrong. */
  depth?: number;
}

/** A chart of when the work happens, drawn from three of an item's own
 *  attributes and the shape its tree makes. See gantt.ts. */
export interface GanttDef {
  /** What this analysis is called, above it on the page. */
  title: string;
  /** The attributes it reads: two dates and a percentage. */
  from: string;
  to: string;
  progress: string;
  /** Whether what is under something has to run inside it: a part may sit
   *  anywhere within its whole, and may not begin before it or end after it.
   *
   *  Only where the whole says a span of its own. One that says none is not
   *  claiming a window its parts have to respect — it is leaving the question
   *  to them, and its bar goes on being read off what is in it.
   *
   *  A limit is a thing the plan says, not a thing the views work around: it
   *  is read wherever a date could be set, so a span that would break it is
   *  never offered rather than refused after the fact, and read again when a
   *  workspace is opened, so files written before the limit existed are
   *  brought into line rather than drawn wrong. */
  within?: boolean;
}

/** A milestone trend analysis drawn from the artifact's items: the day each
 *  one was expected, as it was said on each day it was said. See trend.ts. */
export interface TrendDef {
  /** What this analysis is called, above it on the page. */
  title: string;
  /** The section holding the series. Its `entry` is `date`. */
  section: string;
  /** The attribute saying it has landed, and when. */
  delivered: string;
}

export interface ArtifactDef {
  key: string;
  name: string;
  plural: string;
  /** What the whole page is called, where it is more than a list of items —
   *  the parties, their map and their plan together are a stakeholder
   *  analysis. The plural still names the items themselves. */
  pageTitle?: string;
  /** Its name in the sidebar, where the plural is not what you would look for
   *  and the page's own name is too long for a row. */
  short?: string;
  /** Which category's tab it is under: a key of the schema's `categories`. */
  category: string;
  module: string;
  label: string;
  /** Name of the icon it is shown with. */
  icon: string;
  /** Whether this artifact can be laid out on a canvas as well as listed.
   *  Off unless said. */
  diagram?: boolean;
  /** A plane its items can be placed on, beside the list. */
  map?: MapDef;
  /** A table kept beside its items, in the same module. */
  plan?: PlanDef;
  /** Whether its items nest inside one another, and under what field. */
  tree?: TreeDef;
  /** A chart of its items along a calendar, beside the list. */
  gantt?: GanttDef;
  /** A trend of how its items' expected dates have moved. */
  trend?: TrendDef;
  attributes: Record<string, AttributeDef>;
  /** Kinds of item within it, each with its own label. Without any, every
   *  item takes the artifact's own label. */
  kinds?: KindDef[];
  /** Whether its description holds a Gherkin scenario named for the item,
   *  with free notes after it: see gherkin.ts. */
  scenario?: boolean;
  /** Headed parts the description is edited in. None: one free description. */
  sections?: SectionDef[];
  /** The order of the item's page after its title: attribute names, trace link
   *  keys, section titles and parts. Without one, the page's own order. */
  page?: string[];
}

/** Two kinds of link, kept apart on purpose.
 *
 *  A **trace link** runs *between* artifacts — a need to the stakeholder who
 *  raised it, later a requirement to the need it meets. It is the traceability
 *  graph: what covers what, what is unowned, what goes suspect when its
 *  upstream changes. Direction and legality are about which artifact sits at
 *  each end.
 *
 *  A **relation** runs *within* one artifact — a concept is a kind of another
 *  concept, consists of another. It is a statement about the domain the
 *  artifact models, drawn on that artifact's diagram in UML notation. It says
 *  nothing about where anything came from, and no coverage or baseline
 *  question is ever asked of it.
 *
 *  They share a storage shape in an item's yaml block and nothing else. */

/** How UML draws a relation. The schema says what a relation *is*; the renderer
 *  knows what each of these looks like, so adding one is a schema edit.
 *  Trace links have no notation — they are not drawn. */
export type Notation = 'association' | 'generalization' | 'aggregation' | 'composition' | 'dependency';

/** A link type between two artifacts: the traceability graph. */
export interface TraceLinkDef {
  key: string;
  name: string;
  /** Name of the computed incoming link, shown on the target item. */
  inverse?: string;
  from: string[];
  to: string[];
  cardinality: 'one' | 'many';
  /** Whether an item of a `from` artifact must have one. Only a trace link can
   *  be required: an item with nothing to trace to is a gap in coverage, while
   *  a concept that happens to relate to nothing is just a concept. */
  required: boolean;
  /** Whether every item it points at should be pointed at by one of these —
   *  the other end's side of `required`. Every need should be met by a
   *  requirement, every requirement verified by a test; but not every
   *  requirement raises an architectural concern, so that link does not ask
   *  to cover. A target left uncovered is a gap the traceability view flags. */
  covers: boolean;
  /** Whether this link is a step in the chain traceability reads — what comes
   *  from what. Absent means it is, which is what a trace link usually is.
   *
   *  A link saying one thing is a *case* of another is not a step. A party
   *  standing for a stakeholder is a reference, not a derivation: nothing was
   *  worked out from anything, and reading it as a step would put the people
   *  register in among the coverage columns. */
  chain?: boolean;
}

/** The multiplicities a relation end may hold, in UML's own order. A closed
 *  set: the picker offers these and the check accepts these, so a file cannot
 *  hold a multiplicity the UI has no way to show or set. */
export const MULTIPLICITIES = ['1', '0..1', '*', '1..*', '0..*'] as const;

export function isMultiplicity(value: string): boolean {
  return (MULTIPLICITIES as readonly string[]).includes(value);
}

/** UML puts multiplicities on the ends of an *association* — aggregation and
 *  composition included, since both are associations. A generalization does not
 *  take one ("a gate is a kind of 2 barriers" says nothing), and neither does a
 *  dependency. So whether a relation has multiplicity follows from how it is
 *  drawn, which the schema already declares.
 *
 *  It lives here rather than in schema.ts because the UI needs it too, and
 *  schema.ts reads files. This module is vocabulary only. */
const ASSOCIATIONS = new Set<Notation>(['association', 'aggregation', 'composition']);

/** What this relation is called when read from the target back to the source.
 *  A symmetric one reads the same both ways; otherwise the schema's `inverse`,
 *  falling back to the forward name so nothing renders nameless. */
export function inverseName(relation: RelationDef): string {
  if (relation.symmetric) return relation.name;
  return relation.inverse ?? relation.name;
}

export function hasMultiplicity(relation: RelationDef): boolean {
  return ASSOCIATIONS.has(relation.notation);
}

/** A relation type inside one artifact's model, drawn on its diagram. */
export interface RelationDef {
  key: string;
  name: string;
  /** Name of the computed incoming relation, shown on the target item. Not
   *  needed for a symmetric one, which reads the same from either end. */
  inverse?: string;
  /** Whether the relation says the same thing both ways. `is related` does —
   *  a gate related to a sill *is* a sill related to a gate — while `consists
   *  of` does not. A symmetric relation is still stored once, on whichever end
   *  it was drawn from; the arrow a notation draws is then only a record of
   *  which way round it was written. */
  symmetric?: boolean;
  /** The artifact this relation belongs to. Both ends are items of it — a
   *  domain model relates its own concepts, not concepts to needs. */
  on: string;
  cardinality: 'one' | 'many';
  /** Drawing convention. Defaults to a plain association line. */
  notation: Notation;
  /** What the relation means and which way it reads, shown behind an (i). */
  description?: string;
}

/** The tool's format, as a whole: see definitions.ts. */
export interface Schema {
  /** The top-level split, in the order the tabs are shown. */
  categories: Record<string, CategoryDef>;
  artifacts: Record<string, ArtifactDef>;
  /** Between artifacts. */
  traceLinks: Record<string, TraceLinkDef>;
  /** Within one artifact. */
  relations: Record<string, RelationDef>;
  /** The artifact the traceability view can be scoped to: the root of the
   *  chain. Everything else about the view — which artifacts, in which column —
   *  follows from the trace links. */
  traceability: { scope: string };
}

/** A link as authored, of either kind — the role says which registry it came
 *  from. `where` records which surface it was written on, the yaml block or the
 *  description, purely so the UI can show it; the graph treats them
 *  identically. */
/** How many of the thing at one end take part, in UML's notation: `1`, `0..1`,
 *  `*`, `1..*`, `0..*`. A property of this one relation, not of its kind — two
 *  concepts may consist of different numbers of the same thing. */
export interface Multiplicity {
  /** At the source end of the line. */
  source?: string;
  /** At the target end. */
  target?: string;
}

export interface Link {
  role: string;
  to: string;
  where: 'yaml' | 'inline';
  /** Relations only, and only when the author has given one. Trace links do
   *  not carry multiplicity: "this need has 0..1 stakeholders" is the
   *  cardinality the schema already declares, not a statement about the
   *  domain. */
  multiplicity?: Multiplicity;
}

export interface Item {
  /** The item's identity and its number as the tool shows it: its artifact's
   *  label and a number, `C-3`. Allocated once and never changed — not on
   *  retitle, not on reorder, not when an earlier item is deleted, and never
   *  reused — so every link, relation, layout and view can point at it. */
  id: string;
  /** Which artifact this item belongs to — the key of one of the schema's
   *  artifacts, and so which module it is written in. */
  artifact: string;
  /** Which of its artifact's kinds it is, read from its id's label; absent for
   *  an artifact without kinds. */
  kind?: string;
  /** A name of the author's choosing to refer to the item by — `lock-level`,
   *  `interlock` — unique within its artifact. Empty when not given. Unlike the
   *  id it can be changed, so links, layouts and views never use it. */
  tag: string;
  /** The `##` heading. */
  title: string;
  /** The markdown body under the heading. */
  description: string;
  attributes: Record<string, unknown>;
  links: Link[];
  /** The number in the id, read back out of it — `3` for `C-3` — for picking
   *  the next one and for sorting in number order. Not stored separately. */
  ref: number;
  /** Where the item sits in its module. Presentational only — reordering moves
   *  this and leaves `ref` alone. */
  position: number;
  /** 1-based line of the item's heading in its module, for error messages. */
  line: number;
}

/** What a tag may look like: a letter or digit, then letters, digits and
 *  underscores — one word, however long, that can be typed and quoted
 *  anywhere. */
export const TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_]*$/;

/** What is wrong with giving an item this tag, if anything: its shape, a clash
 *  with an id, or another item of the same artifact already using it. Case is
 *  ignored when comparing, so `Level` and `level` count as the same. */
export function tagProblem(tag: string, item: Item, items: Item[]): string | null {
  if (!tag) return null;
  if (!TAG_PATTERN.test(tag)) return `Tag "${tag}" can hold letters, digits and underscores, and must start with a letter or digit.`;
  if (/^[A-Za-z]+-[1-9]\d*$/.test(tag)) return `Tag "${tag}" looks like an id; pick a name instead.`;
  const other = items.find((i) => i !== item && i.id !== item.id && i.artifact === item.artifact
    && i.tag.toLowerCase() === tag.toLowerCase());
  return other ? `Tag "${tag}" is already used by ${other.id}.` : null;
}

/** Mirrors `DiagramView` in views.ts, which cannot be imported here: this
 *  module is browser-safe vocabulary and that one reads files. */
export interface DiagramViewRef { name: string; items: string[] }

export type Severity = 'error' | 'warning';

export interface Diagnostic {
  severity: Severity;
  message: string;
  /** Module file the problem is in, relative to the workspace root. */
  module?: string;
  line?: number;
  itemId?: string;
}

export interface IncomingLink {
  role: string;
  /** The inverse role name, if the schema gave the link type one. */
  inverse?: string;
  from: string;
}

export interface Workspace {
  root: string;
  /** From `.pma/workspace.yaml` — all a workspace says about itself. */
  name: string;
  /** The tool's format, sent along so the screens read their rules from it. */
  schema: Schema;
  items: Item[];
  /** Diagram nodes — position and optional size — by artifact then item id,
   *  from `.pma/layouts/<artifact>.yaml`. */
  layouts: Record<string, Record<string, { x: number; y: number; w?: number; h?: number }>>;
  /** Saved ways of looking at each artifact's diagram, from
   *  `.pma/views/<artifact>.yaml`. */
  views: Record<string, DiagramViewRef[]>;
  /** Each artifact's plan, by artifact key, for the artifacts that have one. */
  plans: Record<string, PlanRow[]>;
  /** How long the project runs, where the workspace says. */
  span?: { from?: string; to?: string };
  /** The days the project is read against — a stoppage, a hearing — each a
   *  day and what it is. A chart draws them across everything it shows. */
  dates?: { on: string; name: string }[];
  /** Computed incoming trace links, keyed by target item id. */
  incoming: Record<string, IncomingLink[]>;
  diagnostics: Diagnostic[];
}
