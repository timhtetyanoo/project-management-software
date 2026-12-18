import type { AttributeDef, Item, ArtifactDef } from '../src/core/types.ts';
import { SCHEMA } from '../src/core/definitions.ts';
import { summaryOf } from '../src/core/sections.ts';
import { applies, attributeValue, valuesOf } from '../src/core/types.ts';
import { plainRefs } from '../src/core/refs.ts';

export interface Column {
  key: string;
  label: string;
  kind: 'ref' | 'tag' | 'title' | 'description' | 'attribute';
  attr?: AttributeDef;
  width: string;
}

/** Columns come from the schema: id, title, one per attribute, description.
 *  Nothing is named here, so a new attribute shows up as a column for free. */
export function columnsFor(type?: ArtifactDef, kind?: string): Column[] {
  if (!type) return [];
  return [
    // Where items nest, this column carries the shape as well as the number:
    // the catch, the stepping in, and a breakdown number that grows a part
    // with every level.
    // Where it nests the column shows the breakdown number, not the id — the
    // id is on hover — so it is headed for what it shows.
    { key: 'id', label: type.tree ? 'No.' : 'ID', kind: 'ref', width: type.tree ? '164px' : '84px' },
    { key: 'tag', label: 'Tag', kind: 'tag', width: '120px' },
    // Title and description are both flexible, so spare width splits between
    // them. One flexible column alone swallows all the slack and opens a gap.
    // Headed as the chart beside it heads the same names, where there is one.
    { key: 'title', label: type.gantt ? type.name : 'Title', kind: 'title', width: 'minmax(150px, 1.4fr)' },
    // A members list does not fit a cell; it lives on the item's page and in
    // its diagram box. An attribute a map reads as one of its axes is not a
    // column either: a pair of numbers says nothing in a row, and the map is
    // where you look at it. Its field stays on the item's page, for setting
    // one exactly or clearing it to take the item off the map.
    ...Object.entries(type.attributes)
      .filter(([name, attr]) => !attr.hidden && attr.type !== 'members' && applies(attr, kind)
        && name !== type.map?.x && name !== type.map?.y)
      .map(([name, attr]): Column => ({
      key: name,
      label: name.charAt(0).toUpperCase() + name.slice(1),
      kind: 'attribute',
      attr,
      // Wide enough for the longest value's badge, so none spills over.
      width: attr.type === 'date' ? '104px'
        : `${Math.max(100, Math.ceil(Math.max(0, ...(attr.values ?? []).map((v) => v.length)) * 6.6 + 28))}px`,
    })),
    { key: 'description', label: 'Description', kind: 'description', width: 'minmax(120px, 1fr)' },
  ];
}

export interface View {
  /** Which way this artifact is being looked at. Only types whose schema sets
   *  `diagram: true` can be in 'diagram'. */
  mode: 'list' | 'diagram';
  /** Sections of the page rolled up, by key. A per-viewer convenience like the
   *  sort and the hidden columns, so it stays in the browser. */
  closed?: string[];
  /** Items the chart under the list is not drawing, by id. A chart of many
   *  lines over one another is read by taking some of them away, and which
   *  ones is a way of looking rather than anything about the items — so it
   *  stays in the browser with the sort and the hidden columns, and the list
   *  goes on showing every one of them. */
  offChart?: string[];
  /** Notable dates this chart is not drawing, as `day|name`. Which of them
   *  belong on a chart is a question about the chart and not about the date:
   *  the same hearing worth a line on the Gantt is often noise on the trend,
   *  and a date that matters in March is noise in September. So it is a way
   *  of looking, kept in the browser per chart, and the workspace file goes
   *  on holding every date somebody wrote down.
   *
   *  Keyed by day and name together because a notable date has no id — there
   *  is nothing to give one to. Rename a date and it comes back on, which is
   *  the right way round: a line you had put away is not a line you would want
   *  silently kept away from something you have since changed. */
  offDates?: string[];
  /** Items whose children are folded away in the list, by id. Each way of
   *  looking at a breakdown folds its own way: the shape is one shape, but
   *  what you want out of sight in a list of rows is rarely what you want out
   *  of sight on a calendar. */
  folded?: string[];
  /** The same, for the chart. */
  chartFolded?: string[];
  /** Column widths set by dragging, in pixels, by column key. A way of
   *  looking rather than anything about the items, so it stays in the browser
   *  with the sort and the hidden columns. */
  widths?: Record<string, number>;
  /** How wide a day is drawn on the chart, in pixels. Unset, or nought, fits
   *  the whole of it to the room there is. A way of looking, so it stays in
   *  the browser with the sort and the hidden columns. */
  zoom?: number;
  sort: { key: string; dir: 'asc' | 'desc' } | null;
  hidden: string[];
  /** Enum attribute name → the values kept. An absent or empty list keeps all. */
  filters: Record<string, string[]>;
  grouped: boolean;
}

export const DEFAULT_VIEW: View = { mode: 'list', sort: null, hidden: [], filters: {}, grouped: true };

export function valueOf(item: Item, column: Column, items: Item[] = []): string {
  switch (column.kind) {
    case 'ref': return String(item.ref);
    case 'tag': return item.tag;
    case 'title': return item.title;
    case 'description': return plainRefs(summaryOf(item.description, SCHEMA.artifacts[item.artifact]), items)
      .replace(/\[\[[^\]]+\]\]/g, '').replace(/\s+/g, ' ').trim();
    default: {
      const raw = attributeValue(item.attributes, column.key, SCHEMA.artifacts[item.artifact]);
      // An attribute holding several reads as all of them, so searching finds
      // a row by any one and sorting puts the same answers together.
      if (column.attr?.many) return valuesOf(raw).join(', ');
      // On reads as yes; off is nothing, so it sorts and filters with the blanks.
      if (column.attr?.type === 'bool') return raw === true ? 'yes' : '';
      return raw == null ? '' : String(raw);
    }
  }
}

export function applyFilters(items: Item[], filters: Record<string, string[]>, columns: Column[]): Item[] {
  const active = Object.entries(filters).filter(([, values]) => values.length > 0);
  if (active.length === 0) return items;
  return items.filter((item) =>
    active.every(([key, values]) => {
      const column = columns.find((c) => c.key === key);
      if (!column) return true;
      // Filtering on one of several keeps the row: a party reached by email
      // and at meetings is one of the parties reached by email.
      if (column.attr?.many) {
        return valuesOf(attributeValue(item.attributes, key, SCHEMA.artifacts[item.artifact]))
          .some((v) => values.includes(v));
      }
      return values.includes(valueOf(item, column));
    }));
}

/** Sorting is presentational — it never writes. An enum sorts by the order its
 *  values are declared in the schema, so MoSCoW runs must → won't rather than
 *  alphabetically. Blanks always sort last, in both directions. */
export function sortItems(items: Item[], view: View, columns: Column[]): Item[] {
  if (!view.sort) return items;
  const column = columns.find((c) => c.key === view.sort!.key);
  if (!column) return items;
  const sign = view.sort.dir === 'asc' ? 1 : -1;

  const rank = (item: Item): number | string => {
    const value = valueOf(item, column);
    if (column.kind === 'ref') return item.ref;
    if (column.attr?.type === 'enum' && column.attr.values) {
      const at = column.attr.values.indexOf(value);
      return at < 0 ? column.attr.values.length : at;
    }
    if (column.attr?.type === 'number') return Number(value) || 0;
    return value.toLowerCase();
  };

  return [...items].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const [xs, ys] = [valueOf(a, column) === '', valueOf(b, column) === ''];
    if (xs !== ys) return xs ? 1 : -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sign;
    return String(x).localeCompare(String(y)) * sign;
  });
}
