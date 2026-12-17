import ExcelJS from 'exceljs';
import {
  acceptsFrom, applies, attributeValue, isStandalone, listOf, plainRefs, readScenario, readTradeoff, valuesOf,
  round, splitSections, STEP_KEYWORDS, storyOf, summaryOf, totals, traceLayout,
  type ArtifactDef, type Item, type Workspace, type Tradeoff,
} from './core/index.ts';

/** The workspace as one workbook, for the people who will not open the tool.
 *
 *  A sheet per artifact, a row per item, ids everywhere so any sheet joins
 *  back to another. What has rows of its own gets a sheet of its own: each
 *  trade-off analysis, the links, and the requirements-against-tests matrix
 *  that is the deliverable people actually ask for. What is prose stays in a
 *  cell.
 *
 *  It is an export, not a round trip: editing the workbook changes nothing
 *  here. */

const HEAD = { bold: true } as const;
const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F0' } };
const GAP_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE9E7' } };
const BEST_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4EA' } };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A sheet name Excel will take: 31 characters, none of `[]:*?/\`, unique. */
function sheetName(want: string, taken: Set<string>): string {
  const base = want.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Sheet';
  let name = base;
  let n = 2;
  while (taken.has(name.toLowerCase())) name = `${base.slice(0, 28)} ${n++}`;
  taken.add(name.toLowerCase());
  return name;
}

/** A date cell where the value is a date, so it sorts and formats as one. */
function asDate(value: unknown): Date | string | null {
  const text = value == null ? '' : String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return text || null;
  const [y, m, d] = text.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** The analysis on an item, if its artifact keeps one and it has one. */
function tradeoffOf(item: Item, def: ArtifactDef): Tradeoff | null {
  const at = (def.sections ?? []).findIndex((s) => s.tradeoff);
  if (at < 0) return null;
  return readTradeoff(splitSections(item.description, def)[at]).tradeoff;
}

/** What an item says, as one cell: references read as the titles they name. */
function saying(item: Item, def: ArtifactDef, workspace: Workspace): string {
  if (def.scenario) {
    const { scenario, prose } = readScenario(item.description);
    const gherkin = String(item.attributes.shape ?? (scenario ? 'gherkin' : 'text')) === 'gherkin';
    // The steps, a line each. Not the scenario's name: that is the title, and
    // the title is the column beside this one.
    const steps = scenario
      ? (['given', 'when', 'then'] as const).flatMap((step) => scenario[step]
        .map((line, i) => `${i === 0 ? STEP_KEYWORDS[step] : 'And'} ${line}`))
      : [];
    return plainRefs(gherkin && steps.length > 0 ? steps.join('\n') : prose, workspace.items);
  }
  const part = def.sections?.[0]?.part;
  const text = part ? storyOf(item.description, def, part) : summaryOf(item.description, def);
  return plainRefs(text, workspace.items).trim();
}

/** The columns an artifact's sheet has, and what each row puts in them. */
function sheetFor(workspace: Workspace, def: ArtifactDef, taken: Set<string>, workbook: ExcelJS.Workbook): ExcelJS.Worksheet {
  const items = workspace.items.filter((i) => i.artifact === def.key);
  const sheet = workbook.addWorksheet(sheetName(def.plural, taken));

  const attrs = Object.entries(def.attributes).filter(([, a]) => !a.hidden && a.type !== 'members');
  const links = Object.values(workspace.schema.traceLinks).filter((l) => acceptsFrom(l, def.key));
  const derived = attrs.filter(([, a]) => a.derive).map(([name]) => name);

  const columns: Partial<ExcelJS.Column>[] = [
    { header: 'Id', key: 'id', width: 9 },
    ...(def.kinds?.length ? [{ header: 'Kind', key: 'kind', width: 16 }] : []),
    { header: 'Tag', key: 'tag', width: 16 },
    { header: 'Title', key: 'title', width: 38 },
    ...attrs.map(([name, a]) => ({ header: cap(name), key: `a:${name}`, width: a.type === 'date' ? 13 : 15 })),
    // A worked-out value is worth having, but so is knowing it was chosen.
    ...derived.map((name) => ({ header: `${cap(name)} set by hand`, key: `s:${name}`, width: 17 })),
    ...links.map((l) => ({ header: l.name, key: `l:${l.key}`, width: 16 })),
    { header: 'Description', key: 'says', width: 70 },
    ...(def.sections?.some((s) => s.tradeoff) ? [{ header: 'Trade-off', key: 'tradeoff', width: 18 }] : []),
  ];
  sheet.columns = columns;

  for (const item of items) {
    const kind = def.kinds?.find((k) => k.key === item.kind);
    const row: Record<string, unknown> = {
      id: item.id,
      ...(def.kinds?.length ? { kind: kind?.name ?? '' } : {}),
      tag: item.tag,
      title: item.title,
      says: saying(item, def, workspace),
    };
    for (const [name, a] of attrs) {
      if (!applies(a, item.kind)) continue;
      const value = attributeValue(item.attributes, name, def);
      row[`a:${name}`] = a.type === 'date' ? asDate(value)
        // Names somebody wrote, not values from a list, so they go in as
        // written: one per line, which is what the wrapped cell is for.
        : a.type === 'list' ? listOf(value).join('\n')
          : a.many ? valuesOf(value).map(cap).join(', ')
            : value == null ? '' : cap(String(value));
    }
    for (const name of derived) row[`s:${name}`] = item.attributes[name] ? 'yes' : '';
    for (const link of links) {
      row[`l:${link.key}`] = item.links.filter((l) => l.role === link.key).map((l) => l.to).join(', ');
    }
    const added = sheet.addRow(row);
    added.alignment = { vertical: 'top', wrapText: true };
    added.getCell('id').font = { name: 'Menlo', size: 10 };
  }

  sheet.getRow(1).font = HEAD;
  sheet.getRow(1).fill = HEAD_FILL;
  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];
  if (items.length > 0) {
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  }
  return sheet;
}

/** One analysis, laid out as it is in the app: criteria down, options across,
 *  with the totals as formulas so a weight can be changed here and the numbers
 *  follow. */
function tradeoffSheet(workbook: ExcelJS.Workbook, name: string, item: Item, t: Tradeoff): void {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow([`${item.id} — ${item.title}`]).font = { bold: true, size: 13 };
  sheet.addRow([]);

  const head = sheet.addRow(['Criterion', 'Weight', ...t.options]);
  head.font = HEAD;
  head.fill = HEAD_FILL;
  const first = head.number + 1;
  for (const c of t.criteria) {
    sheet.addRow([c.name, round(c.weight), ...c.scores.map((s) => (s == null ? null : s))]);
  }
  const last = first + t.criteria.length - 1;

  const sums = totals(t);
  const best = Math.max(...sums);
  const letters = t.options.map((_, k) => sheet.getColumn(k + 3).letter);
  const totalRow = sheet.addRow([
    'Total', { formula: `SUM(B${first}:B${last})` },
    ...letters.map((col) => ({ formula: `SUMPRODUCT($B${first}:$B${last},${col}${first}:${col}${last})` })),
  ]);
  totalRow.font = HEAD;
  sums.forEach((sum, k) => {
    if (sum === best && best > 0) totalRow.getCell(k + 3).fill = BEST_FILL;
  });

  sheet.getColumn(1).width = 28;
  sheet.getColumn(2).width = 9;
  t.options.forEach((_, k) => { sheet.getColumn(k + 3).width = 18; });
  sheet.getColumn(2).numFmt = '0.00';
}

/** Every trace link as a row, so the graph can be read or pivoted. */
function linksSheet(workspace: Workspace, workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet('Links');
  sheet.columns = [
    { header: 'From', key: 'from', width: 9 },
    { header: 'Title', key: 'fromTitle', width: 34 },
    { header: 'Link', key: 'role', width: 14 },
    { header: 'To', key: 'to', width: 9 },
    { header: 'Title', key: 'toTitle', width: 34 },
  ];
  const byId = new Map(workspace.items.map((i) => [i.id, i]));
  for (const item of workspace.items) {
    for (const link of item.links) {
      const def = workspace.schema.traceLinks[link.role];
      if (!def) continue;
      sheet.addRow({
        from: item.id, fromTitle: item.title, role: def.name,
        to: link.to, toTitle: byId.get(link.to)?.title ?? '',
      });
    }
  }
  sheet.getRow(1).font = HEAD;
  sheet.getRow(1).fill = HEAD_FILL;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

/** An artifact's plan, as its own sheet: the columns the schema declares, with
 *  the item a row names written as its id and its title rather than the id
 *  alone — the point of the export is to be read without the tool. */
function planSheet(workspace: Workspace, def: ArtifactDef, taken: Set<string>, workbook: ExcelJS.Workbook): void {
  const plan = def.plan!;
  const rows = workspace.plans[def.key] ?? [];
  const sheet = workbook.addWorksheet(sheetName(plan.title, taken));
  const byId = new Map(workspace.items.map((i) => [i.id, i]));
  sheet.columns = plan.columns.flatMap((column) => (column.type === 'item'
    ? [{ header: column.name, key: column.key, width: 10 },
       { header: 'Title', key: `${column.key}:title`, width: 30 }]
    : [{ header: column.name, key: column.key, width: column.type === 'text' ? 44 : 16 }]));

  for (const row of rows) {
    const out: Record<string, unknown> = {};
    for (const column of plan.columns) {
      const value = row[column.key] ?? '';
      out[column.key] = column.type === 'enum' ? cap(value) : value;
      if (column.type === 'item') out[`${column.key}:title`] = byId.get(value)?.title ?? '';
    }
    const added = sheet.addRow(out);
    added.alignment = { vertical: 'top', wrapText: true };
    for (const column of plan.columns) {
      if (column.type === 'item') added.getCell(column.key).font = { name: 'Menlo', size: 10 };
    }
  }
  sheet.getRow(1).font = HEAD;
  sheet.getRow(1).fill = HEAD_FILL;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

/** The traceability matrix: one row per trace path, an artifact per column,
 *  read left to right — the stakeholder, the need they raised, the requirement
 *  that meets it, and what comes of that. A blank where something should be
 *  covered is the gap, and is shaded.
 *
 *  Columns come from the chain the definitions describe, so an artifact added
 *  there appears here without this knowing its name. */
function traceabilitySheet(workspace: Workspace, workbook: ExcelJS.Workbook): void {
  const schema = workspace.schema;
  // Depth puts them in chain order; within a depth, what nothing traces on
  // from comes first, so a branch that ends — a test — sits beside the
  // requirement it belongs to rather than splitting one that carries on.
  const carriesOn = (artifact: string): number => Object.values(schema.traceLinks)
    .filter((l) => l.to.includes(artifact))
    .flatMap((l) => l.from)
    .reduce((n, from) => n + 1 + carriesOn(from), 0);
  const order = [
    schema.traceability.scope,
    ...traceLayout(schema).flatMap((depth) => [...depth].sort((a, b) => carriesOn(a) - carriesOn(b))),
  ].filter((key) => schema.artifacts[key]);
  if (order.length < 2) return;

  /** Which artifacts an item of this one traces up to, and by which link. */
  const upstream = (artifact: string) => Object.values(schema.traceLinks)
    .filter((l) => acceptsFrom(l, artifact))
    .flatMap((l) => l.to.map((to) => ({ to, link: l })));

  const of = (artifact: string) => workspace.items.filter((i) => i.artifact === artifact);
  const sheet = workbook.addWorksheet('Traceability');

  const header = order.flatMap((key) => [schema.artifacts[key].name, 'Title']);
  const head = sheet.addRow(header);
  head.font = HEAD;
  head.fill = HEAD_FILL;

  /** Every path onwards from what has been chosen so far. A branch with
   *  nothing in it leaves blanks, which is what makes a gap visible. */
  const paths = (chosen: (Item | null)[]): (Item | null)[][] => {
    const at = chosen.length;
    if (at === order.length) return [chosen];
    const artifact = order[at];
    const ups = upstream(artifact);
    // Not down into something that stands alone. A constraint may name the
    // need it came from, and following it there would fill the need's row and
    // hide that the need has no requirement meeting it. The constraint gets a
    // row of its own below, and its link is in the Requirements sheet.
    const next = of(artifact).filter((item) => !isStandalone(schema.artifacts[artifact], item.kind)
      && ups.some(({ to, link }) => {
        const parent = chosen[order.indexOf(to)];
        return !!parent && item.links.some((l) => l.role === link.key && l.to === parent.id);
      }));
    if (next.length === 0) return paths([...chosen, null]);
    return next.flatMap((item) => paths([...chosen, item]));
  };

  const rows = of(order[0]).flatMap((item) => paths([item]));

  // Anything the chain never reaches: a constraint, or an item whose upstream
  // link is missing. It belongs in the matrix as much as the rest — that is
  // where you would look for it.
  const seen = new Set(rows.flat().filter(Boolean).map((i) => i!.id));
  for (const [at, artifact] of order.entries()) {
    for (const item of of(artifact)) {
      if (seen.has(item.id)) continue;
      rows.push([...Array(at).fill(null), item, ...Array(order.length - at - 1).fill(null)]);
    }
  }

  /** Whether a blank here is a gap: something upstream of it exists, and a
   *  link that asks to be covered runs between them. */
  const isGap = (path: (Item | null)[], at: number) => Object.values(schema.traceLinks).some((link) => {
    if (!link.covers || !acceptsFrom(link, order[at])) return false;
    return link.to.some((to) => {
      const parent = path[order.indexOf(to)];
      return !!parent && !isStandalone(schema.artifacts[to], parent.kind);
    });
  });

  for (const path of rows) {
    const row = sheet.addRow(path.flatMap((item) => [item?.id ?? '', item?.title ?? '']));
    row.alignment = { vertical: 'top' };
    path.forEach((item, at) => {
      row.getCell(at * 2 + 1).font = { name: 'Menlo', size: 10 };
      if (!item && isGap(path, at)) {
        row.getCell(at * 2 + 1).fill = GAP_FILL;
        row.getCell(at * 2 + 2).fill = GAP_FILL;
      }
    });
  }

  order.forEach((_, at) => {
    sheet.getColumn(at * 2 + 1).width = 11;
    sheet.getColumn(at * 2 + 2).width = 34;
  });
  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: order.length * 2 } };
}

/** The whole workspace as a workbook, ready to write out. */
export async function workbookOf(workspace: Workspace): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Project Management Artifacts';
  workbook.created = new Date();

  const taken = new Set<string>();
  const artifacts = Object.values(workspace.schema.artifacts);
  const sheets = new Map(artifacts.map((def) => [def.key, sheetFor(workspace, def, taken, workbook)]));

  // A decision's row points at its analysis rather than carrying it.
  for (const def of artifacts) {
    if (!def.sections?.some((s) => s.tradeoff)) continue;
    const sheet = sheets.get(def.key)!;
    for (const item of workspace.items.filter((i) => i.artifact === def.key)) {
      const t = tradeoffOf(item, def);
      if (!t) continue;
      const name = sheetName(`${item.id} trade-off`, taken);
      tradeoffSheet(workbook, name, item, t);
      const row = sheet.getRows(2, sheet.rowCount)?.find((r) => r.getCell('id').value === item.id);
      const cell = row?.getCell('tradeoff');
      if (cell) {
        cell.value = { text: name, hyperlink: `#'${name}'!A1` };
        cell.font = { underline: true, color: { argb: 'FF3B3C40' } };
      }
    }
  }

  for (const def of artifacts) if (def.plan) planSheet(workspace, def, taken, workbook);

  linksSheet(workspace, workbook);
  traceabilitySheet(workspace, workbook);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** What the file is called: the workspace, as a filename. */
export function workbookName(workspace: Workspace): string {
  const name = workspace.name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'workspace';
  return `${name}.xlsx`;
}
