/** The vocabulary here follows docs/002-terminology.md: items, modules,
 *  attributes, trace links, link types. Nothing in this file knows what a
 *  "need" or a "stakeholder" is — that lives in a project's schema. */

export type AttributeKind = 'text' | 'markdown' | 'enum' | 'number' | 'date' | 'bool';

export interface AttributeDef {
  type: AttributeKind;
  values?: string[];
  default?: unknown;
  required?: boolean;
}

export interface ArtifactDef {
  key: string;
  name: string;
  plural: string;
  module: string;
  label: string;
  /** Whether this artifact can be laid out on a canvas as well as listed. */
  diagram: boolean;
  attributes: Record<string, AttributeDef>;
}

/** How UML draws a relation. The schema says what a link *is*; the renderer
 *  knows what each of these looks like, so adding a relation is a schema edit. */
export type Notation = 'association' | 'generalization' | 'aggregation' | 'composition' | 'dependency';

export interface LinkTypeDef {
  key: string;
  name: string;
  /** Drawing convention on a diagram. Defaults to a plain association line. */
  notation: Notation;
  /** Guillemet label drawn on the line, as in «Synonym». */
  stereotype?: string;
  /** Name of the computed incoming link, shown on the target item. */
  inverse?: string;
  from: string[] | '*';
  to: string[] | '*' | 'same-artifact';
  cardinality: 'one' | 'many';
  required: boolean;
}

export interface Schema {
  version: number;
  project: { name: string; description?: string };
  artifacts: Record<string, ArtifactDef>;
  linkTypes: Record<string, LinkTypeDef>;
}

/** A trace link as authored. `where` records which surface it came from — the
 *  yaml block or the description — purely so the UI can show it; the graph
 *  treats them identically. */
export interface TraceLink {
  role: string;
  to: string;
  where: 'yaml' | 'inline';
}

export interface Item {
  id: string;
  /** Which artifact this item belongs to — the key of one of the schema's
   *  artifacts, and so which module it is written in. */
  artifact: string;
  /** The `##` heading. */
  title: string;
  /** The markdown body under the heading. */
  description: string;
  attributes: Record<string, unknown>;
  links: TraceLink[];
  /** Stable ordinal, allocated once and stored. Never changes: not on reorder,
   *  not when an earlier item is deleted. `number` is this with the artifact's
   *  label, e.g. `N-3`. */
  ref: number;
  number: string;
  /** Where the item sits in its module. Presentational only — reordering moves
   *  this and leaves `ref` alone. */
  position: number;
  /** 1-based line of the item's heading in its module, for error messages. */
  line: number;
}

export type Severity = 'error' | 'warning';

export interface Diagnostic {
  severity: Severity;
  message: string;
  /** Module file the problem is in, relative to the project root. */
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

export interface Project {
  root: string;
  schema: Schema;
  items: Item[];
  /** Diagram nodes — position and optional size — by artifact then item id,
   *  from `.pma/layouts/<artifact>.yaml`. */
  layouts: Record<string, Record<string, { x: number; y: number; w?: number; h?: number }>>;
  /** Computed incoming trace links, keyed by target item id. */
  incoming: Record<string, IncomingLink[]>;
  diagnostics: Diagnostic[];
}
