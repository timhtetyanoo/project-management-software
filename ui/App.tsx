import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ArtifactDef, AttributeDef, Diagnostic, DiagramViewRef, Item, KindDef, Link, RelationDef, TreeDef, Workspace, TraceLinkDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { Confirm } from './confirm.tsx';
import { Slider } from './slider.tsx';
import { Guide } from './guide.tsx';
import { TradeoffDrawer } from './Tradeoff.tsx';
import { SectionField, StoryPart } from './Story.tsx';
import { introOf, joinSections, splitSections } from '../src/core/sections.ts';
import { ScenarioField } from './Scenario.tsx';
import { RichText } from './RichText.tsx';
import { FolderPicker, WorkspaceMenu, WorkspaceSettings } from './WorkspaceSwitcher.tsx';
import { overHttp, type Backend } from './backend.ts';
import { Diagram } from './Diagram.tsx';
import { MapView } from './Map.tsx';
import { PlanView } from './Plan.tsx';
import { GanttView } from './Gantt.tsx';
import { TrendView } from './Trend.tsx';
import { Traceability } from './Trace.tsx';
import { Help } from './Help.tsx';
import { Palette } from './Palette.tsx';
import { chainArtifacts } from '../src/core/trace.ts';
import { problemsByItem, Table, TableControls } from './Table.tsx';
import { DEFAULT_VIEW, type View } from './table.ts';
import { filterFromView, NO_FILTER, resolveFilter, sameSet, type DiagramFilter } from './view.ts';
import { applies, isSet, isStarred, starName, isStandalone, derivedValue, valuesOf, tagProblem, hasMultiplicity, inverseName, isMultiplicity, listOf, membersOf, membersValue, MULTIPLICITIES, type Member } from '../src/core/types.ts';
import { acceptsFrom, acceptsTo } from '../src/core/definitions.ts';
import { canHold, canNest, childrenOf, treeOrder } from '../src/core/tree.ts';
import { barOf, boundsOf } from '../src/core/gantt.ts';
import { dateOf } from '../src/core/days.ts';
import { APP_KEY, APP_NAME } from '../src/core/app.ts';

type Payload =
  | { ok: true; workspace: Workspace; path: string; recent: string[] }
  | { ok: false; error: string; path: string; recent: string[] };
/** What it takes to put one edit back: the files as they were, and as they
 *  were left. The second is checked before writing the first, so an undo never
 *  overwrites something that happened since. */
interface Undoable { was: Record<string, string | null>; expected: Record<string, string | null> }

/** One step back, and what to call it. A step either put something in a file,
 *  and is taken back by putting the file as it was, or only changed what the
 *  canvas shows, and is taken back by putting that filter back. */
interface Step { label: string; undo?: Undoable; filter?: DiagramFilter }

/** What each edit is called when it is offered back. */
const WORD: Record<string, string> = {
  update: 'edit', create: 'new item', delete: 'delete', link: 'link', unlink: 'unlink',
  multiplicity: 'multiplicity', 'move-relation': 'relation', node: 'move', arrange: 'arrange',
  'save-view': 'save view', 'rename-view': 'rename view', 'delete-view': 'delete view',
  restore: 'restore', rename: 'rename', place: 'place', duplicate: 'duplicate', 'update-many': 'edit', 'delete-many': 'delete', plan: 'plan', span: 'project dates', dates: 'notable dates', move: 'move',
};

type EditOp =
  | { op: 'update'; id: string; patch: Record<string, unknown> }
  | { op: 'undo'; was: Record<string, string | null>; expected: Record<string, string | null> }
  | { op: 'create'; artifact: string; kind?: string; afterId?: string; parent?: string; x?: number; y?: number }
  | { op: 'node'; id: string; x?: number; y?: number; w?: number; h?: number }
  | { op: 'link'; from: string; role: string; to: string }
  | { op: 'unlink'; from: string; role: string; to: string }
  | { op: 'multiplicity'; from: string; role: string; to: string; end: 'source' | 'target'; value: string }
  | { op: 'save-view'; artifact: string; name: string; items: string[] }
  | { op: 'move-relation'; was: Relation; now: Relation }
  | { op: 'rename-view'; artifact: string; from: string; to: string }
  | { op: 'delete-view'; artifact: string; name: string }
  | { op: 'arrange'; artifact: string; nodes: Record<string, { x: number; y: number }> }
  | { op: 'restore'; removed: unknown; box?: { x: number; y: number; w?: number; h?: number } }
  | { op: 'delete'; id: string }
  | { op: 'open'; path: string }
  | { op: 'init'; path: string; name: string }
  | { op: 'rename'; name: string }
  | { op: 'plan'; artifact: string; rows: Record<string, string>[] }
  | { op: 'span'; from: string; to: string }
  | { op: 'dates'; dates: { on: string; name: string }[] }
  | { op: 'nest'; id: string; parent: string }
  | { op: 'place'; id: string; parent: string; after: string }
  | { op: 'duplicate'; id: string }
  | { op: 'update-many'; ids: string[]; attributes: Record<string, unknown> }
  | { op: 'delete-many'; ids: string[] };

/** A relation is identified by its ends and its role — there is nothing else
 *  to identify it by, and the same pair may be related more than one way. */
export interface Relation { from: string; role: string; to: string }

/** A relation as opened: the relation itself, and the item it was opened from.
 *  The viewpoint is not part of what the relation is — two people looking at
 *  it from opposite ends are looking at the same relation — only of how it
 *  reads. Opened from the canvas, there is no viewpoint and it reads as stored. */
export type OpenRelation = Relation & { viewpoint?: string };

/** Somewhere the drawer can be: an item, one relation, or an item's trade-off
 *  analysis. */
type Spot = { item: string } | { rel: OpenRelation } | { tradeoff: string };

const sameRelation = (a: Relation, b: Relation) =>
  a.from === b.from && a.role === b.role && a.to === b.to;


const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A plural field name said once — "deliverables" as "deliverable" — for the
 *  places that talk about one entry rather than the field. Crude on purpose:
 *  it is placeholder text, and a field named something this gets wrong wants
 *  its own wording rather than a dictionary in here. */
/** How a notable date is named in a view's list of what a chart leaves out.
 *  Day and name together, because a date has no id to give. */
const dateKey = (d: { on: string; name: string }) => `${d.on}|${d.name}`;
const one = (s: string) => (s.endsWith('ies') ? `${s.slice(0, -3)}y` : s.endsWith('s') ? s.slice(0, -1) : s);

/** An item's icon, from its artifact's definition. */
const iconOf = (workspace: Workspace, artifact: string | undefined) =>
  workspace.schema.artifacts[artifact ?? '']?.icon ?? 'item';

/** How each table is being looked at — sort, hidden columns, filters — is a
 *  per-viewer convenience, not workspace data, so it stays in the browser and
 *  never reaches a file. Reads and writes are guarded: storage can be blocked
 *  or cleared. */
const VIEWS_KEY = `${APP_KEY}.views`;

type Theme = 'auto' | 'light' | 'dark';
const THEME_KEY = `${APP_KEY}.theme`;
const THEME_ICON: Record<Theme, string> = { auto: 'auto-theme', light: 'light', dark: 'dark' };
const THEME_LABEL: Record<Theme, string> = { auto: 'System theme', light: 'Light', dark: 'Dark' };
const nextTheme = (theme: Theme): Theme => (theme === 'auto' ? 'light' : theme === 'light' ? 'dark' : 'auto');

function loadTheme(): Theme {
  try {
    const held = localStorage.getItem(THEME_KEY);
    return held === 'light' || held === 'dark' ? held : 'auto';
  } catch {
    return 'auto';
  }
}

function loadViews(): Record<string, View> {
  try {
    return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? '{}') as Record<string, View>;
  } catch { return {}; }
}

function saveViews(views: Record<string, View>): void {
  try { localStorage.setItem(VIEWS_KEY, JSON.stringify(views)); } catch { /* not essential */ }
}


/** Browsing starts one level up from the open workspace, so its siblings show. */
const parentOf = (path: string) => path.replace(/\/[^/]+$/, '') || path;

export function App({ backend = overHttp, onPickFolder }: {
  /** Where the workspace comes from: the local server, or a folder this page
   *  was granted. Nothing below here knows which. */
  backend?: Backend;
  /** Where choosing another folder is the browser's own picker rather than a
   *  path typed into ours — the static build, which has no paths. */
  onPickFolder?: (mode: 'open' | 'new') => void;
} = {}) {
  const [payload, setPayload] = useState<Payload | null>(null);
  /** Which half of the workspace is on screen — Product or Project. */
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [artifactKey, setTypeKey] = useState<string | null>(null);
  /** An artifact's own page, or the traceability view across them. */
  const [page, setPage] = useState<'artifact' | 'trace' | 'help'>('artifact');
  /** Which kind's table, for an artifact with kinds. */
  const [kindKey, setKindKey] = useState<string | null>(null);
  /** Where the drawer has been, oldest first: the way back is the way it came,
   *  as in a browser. Opening something from a list starts a new trail, and
   *  closing the drawer forgets it, so Back never leads out of the drawer. */
  const [trail, setTrail] = useState<Spot[]>([]);
  const here = trail[trail.length - 1] ?? null;
  const openId = here ? ('item' in here ? here.item : 'tradeoff' in here ? here.tradeoff : null) : null;
  const openRel = here && 'rel' in here ? here.rel : null;
  const tradeoffOpen = !!(here && 'tradeoff' in here);
  const canGoBack = trail.length > 1;
  /** Follow something from where the drawer is: the trail keeps the way back. */
  const goTo = (spot: Spot) => setTrail((was) => [...was, spot]);
  /** Open something from a list or a diagram: a trail of its own. */
  const goFresh = (spot: Spot | null) => setTrail(spot ? [spot] : []);
  const goBack = () => setTrail((was) => was.slice(0, -1));
  const trailRef = useRef(trail);
  trailRef.current = trail;
  /** The rows as each table on the page is showing them, by table, for
   *  stepping from one to the next. One list per table rather than one for
   *  the page: where a page is a section per kind, the arrows should walk
   *  down the section the item is in and stop at the end of it, not fall
   *  into the next kind. Kept in a ref: read by a key handler, never drawn. */
  const order = useRef<Record<string, string[]>>({});
  /** The rows ticked, for an edit that is about a set of items rather than
   *  one — kept with the table they were ticked in, so a selection made in
   *  one simply does not apply in another. Nothing has to clear it. */
  const [picked, setPicked] = useState<{ table: string; ids: string[] }>({ table: '', ids: [] });
  /** Where the next new item goes, where its artifact nests. Kept while the
   *  page is open so a run of them can go in the same place. */
  const [under, setUnder] = useState('');
  /** One sink per table, kept and handed back, so a table is not told its own
   *  order again on every redraw of the page around it. */
  const orderSinks = useRef(new Map<string, (ids: string[]) => void>());
  const onOrderFor = useCallback((table: string) => {
    const had = orderSinks.current.get(table);
    if (had) return had;
    const sink = (ids: string[]) => { order.current[table] = ids; };
    orderSinks.current.set(table, sink);
    return sink;
  }, []);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<'menu' | 'open' | 'new' | 'settings' | null>(null);
  /** What is selected on the canvas — several at once, with a modifier. */
  const [onCanvas, setOnCanvas] = useState<string[]>([]);
  /** What the diagram is showing. Here rather than inside the Diagram because
   *  the view picker sits in the topbar and the filter buttons in the palette,
   *  and they are two halves of one thing. */
  const [filter, setFilter] = useState<DiagramFilter>(NO_FILTER);
  const [views, setViews] = useState<Record<string, View>>(loadViews);
  /** Jump to anything, on ⌘K. */
  const [jumping, setJumping] = useState(false);
  /** Every edit that reached a file, newest last, and what to call each one.
   *  Kept here rather than in a screen: an edit made on an item's page and one
   *  made on the canvas are the same kind of thing to the person undoing. */
  const [steps, setSteps] = useState<Step[]>([]);
  const stepsRef = useRef<Step[]>([]);
  stepsRef.current = steps;
  /** The last delete, offered back for a while — the edit worth catching. */
  const [undoable, setUndoable] = useState<Step | null>(null);
  const [theme, setTheme] = useState<Theme>(loadTheme);

  // Light, dark, or whatever the system says. Kept in the browser, like every
  // other way of looking at things, and never written to the workspace.
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage can be blocked */ }
  }, [theme]);

  /** The change count of the workspace as last loaded, for the change poll. */
  const seen = useRef(-1);
  const reload = useCallback(async () => {
    const body = await backend.workspace();
    if (typeof body.version === 'number') seen.current = body.version;
    setPayload(body);
  }, [backend]);
  useEffect(() => { void reload(); }, [reload]);

  // Follow the files, so an edit made in any editor reaches the UI.
  useEffect(() => {
    let live = true;
    void (async () => {
      while (live) {
        try {
          const { changed } = await backend.changes(seen.current);
          if (!live) return;
          if (changed) await reload();
        } catch { await new Promise((r) => setTimeout(r, 2000)); }
      }
    })();
    return () => { live = false; };
  }, [reload, backend]);

  const edit = useCallback(async (op: EditOp, label?: string) => {
    const body = await backend.edit(op);
    if (!body.workspace) { setError(body.error ?? 'Edit failed.'); return; }
    setError(null);
    if (body.undo) {
      const step: Step = { label: label ?? WORD[op.op] ?? 'edit', undo: body.undo as Undoable };
      setSteps((was) => [...was.slice(-39), step]);
      if (op.op === 'delete') setUndoable(step);
    }
    if (typeof body.version === 'number') seen.current = body.version;
    if (op.op === 'duplicate' && body.id) setTrail([{ item: body.id }]);
    if (op.op === 'create' && body.id) {
      if (op.x === undefined) setTrail([{ item: body.id }]); else setOnCanvas([body.id]);
    }
    if (op.op === 'delete') setTrail([]);
    if (op.op === 'open' || op.op === 'init') { setTrail([]); setTypeKey(null); setPicker(null); }
    setPayload(body);
    return body as { id?: string; removed?: unknown; box?: { x: number; y: number; w?: number; h?: number } };
  }, [backend]);

  /** One step back. The stack is dropped past the one being taken, since what
   *  came after it was undone with it. */
  const undo = useCallback(async () => {
    const step = stepsRef.current[stepsRef.current.length - 1];
    if (!step) return;
    setSteps((was) => was.slice(0, -1));
    setUndoable(null);
    if (step.filter) { setFilter(step.filter); return; }
    if (step.undo) await edit({ op: 'undo', ...step.undo });
  }, [edit]);

  /** A step the files know nothing about: what the canvas was showing. */
  const rememberFilter = useCallback((label: string, filter: DiagramFilter) => {
    setSteps((was) => [...was.slice(-39), { label, filter }]);
  }, []);

  // Another artifact is another diagram, and its views are not this one's.
  useEffect(() => { setFilter(NO_FILTER); }, [artifactKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      // In a box, Cmd-Z is the box's own: it takes back the typing, not the
      // last thing written to a file.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        void undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setJumping(true);
        return;
      }
      // Up and down walk the list without leaving the drawer, which is how a
      // register is read: open the first, then keep going. Only from the top
      // of the trail — having followed a link somewhere else, the list you
      // came from is no longer what the arrows would mean.
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !typing) {
        const at = trailRef.current;
        const only = at.length === 1 && 'item' in at[0] ? at[0].item : null;
        // The table the item is actually in, which on a page of several is
        // the one whose rows it is among.
        const rows = only ? Object.values(order.current).find((list) => list.includes(only)) : undefined;
        const where = rows && only ? rows.indexOf(only) : -1;
        if (!rows || where < 0) return;
        const next = rows[where + (e.key === 'ArrowDown' ? 1 : -1)];
        if (!next) return;
        e.preventDefault();
        setTrail([{ item: next }]);
        return;
      }
      if (e.key !== 'Escape') return;
      // Escape unstacks one level: out of a relation back to the item it came
      // from, and only then out of the item.
      // One step back, as Back would go, and out of the drawer at the end.
      setTrail((was) => was.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  if (!payload) return <div className="fatal">Loading…</div>;

  if (!payload.ok) {
    return (
      <>
        <div className="fatal">
          <h2>Could not load the workspace</h2>
          <pre>{payload.error}</pre>
          <button className="primary"
            onClick={() => (onPickFolder ? onPickFolder('open') : setPicker('open'))}>
            Open another workspace
          </button>
        </div>
        {picker === 'open' && (
          <FolderPicker mode="open" start={parentOf(payload.path)} backend={backend}
            onPick={(path) => void edit({ op: 'open', path })}
            onClose={() => setPicker(null)} />
        )}
      </>
    );
  }

  const workspace = payload.workspace;
  const categories = Object.values(workspace.schema.categories);
  const fills = (key: string) => Object.values(workspace.schema.artifacts).some((t) => t.category === key);
  // Opens on the first tab with anything in it, so a half still to be built is
  // not what you land on.
  const category = (categoryKey ? workspace.schema.categories[categoryKey] : undefined)
    ?? categories.find((c) => fills(c.key)) ?? categories[0];
  const types = Object.values(workspace.schema.artifacts).filter((t) => t.category === category?.key);
  // The artifact last picked, if this tab is the one holding it: switching tabs
  // and switching back comes back to where you were rather than to the top.
  const remembered = artifactKey ? workspace.schema.artifacts[artifactKey] : undefined;
  const type = (remembered?.category === category?.key ? remembered : undefined) ?? types[0];
  const chain = chainArtifacts(workspace.schema);
  const artifactGroups = [types.filter((t) => chain.has(t.key)), types.filter((t) => !chain.has(t.key))]
    .filter((g) => g.length > 0);
  /** Traceability is a view of one chain, so it sits in the tab that chain is
   *  in; Help is the tool's own and sits outside the tabs altogether. */
  const traceCategory = workspace.schema.artifacts[workspace.schema.traceability.scope]?.category;
  const showTrace = traceCategory === category?.key;
  /** Show an artifact wherever it is, bringing its tab with it. */
  const showArtifact = (artifact: string, kind?: string) => {
    setCategoryKey(workspace.schema.artifacts[artifact]?.category ?? null);
    setTypeKey(artifact);
    // Named without a kind, it is the artifact that is meant: its own page,
    // not whichever kind's table was last open.
    setKindKey(kind ?? null);
    setSearch('');
    setPage('artifact');
  };

  /** The page as shown. A tab that does not hold the traceability view falls
   *  back to its own first table rather than showing another tab's. */
  const on = page === 'trace' && !showTrace ? 'artifact' : page;
  /** One kind's table, where one was picked. No kind means the artifact's own
   *  page, which is every kind at once, a section apiece. */
  const kind = type?.kinds?.find((k) => k.key === kindKey);
  /** The kinds this page is a section apiece of — the artifact's own page —
   *  or nothing, where it is one kind's table or an artifact with no kinds. */
  const kindParts = type?.kinds?.length && !kind ? type.kinds : null;
  const all = workspace.items.filter((i) => i.artifact === type?.key && (!kind || i.kind === kind.key));
  const needle = search.trim().toLowerCase();
  const items = needle
    ? all.filter((i) => `${i.id} ${i.tag} ${i.title} ${i.description}`.toLowerCase().includes(needle))
    : all;
  const open = workspace.items.find((i) => i.id === openId) ?? null;

  // Problems are shown where they are: Checks lists the ones on this page, the
  // sidebar marks the tables that have any, and the row itself carries a flag.
  // Nothing counts them in the topbar — three sayings of one thing is two too
  // many. Traceability, across all, lists them all.
  const byItem = new Map(workspace.items.map((i) => [i.id, i]));
  const onPage = (i: Item) => i.artifact === type?.key && (!kind || i.kind === kind.key);
  const pageDiagnostics = on === 'trace' ? workspace.diagnostics
    : workspace.diagnostics.filter((d) => !d.itemId || (byItem.has(d.itemId) && onPage(byItem.get(d.itemId)!)));
  const flagged = (inTable: (i: Item) => boolean) =>
    workspace.diagnostics.some((d) => d.severity === 'error' && d.itemId && byItem.has(d.itemId) && inTable(byItem.get(d.itemId)!));
  const flag = <span className="nav-warn" title="Has errors"><Icon name="warn" size={12} /></span>;

  // A diagram is the same items drawn instead of listed, so it replaces the
  // list and the topbar switches between them. A map or a plan is a separate
  // analysis of the same artifact, so it sits under the list on the one page
  // rather than hiding it.
  const modes: { key: View['mode']; name: string; icon: string }[] = [
    { key: 'list', name: 'List', icon: 'list' },
    ...(type?.diagram ? [{ key: 'diagram' as const, name: 'Diagram', icon: 'diagram' }] : []),
  ];

  // Each kind is its own table, so remembers its own sort and columns — and
  // goes on doing so on the artifact's own page, where its table is a section
  // of a longer one. The artifact's own key is a table of its own only where
  // it has no kinds; with kinds it is what the page itself remembers, which
  // is which sections are rolled up.
  const viewKeyFor = (k?: string) => `${type?.key ?? ''}${k ? `:${k}` : ''}`;
  const viewFor = (k?: string) => views[viewKeyFor(k)] ?? DEFAULT_VIEW;
  const setViewFor = (k: string | undefined, next: View) => {
    const updated = { ...views, [viewKeyFor(k)]: next };
    setViews(updated);
    saveViews(updated);
  };
  const view = viewFor(kind?.key);
  /** What the chart under this page's list is leaving out. Read here so the
   *  chart part and the list part are given the one set rather than each
   *  working it out — and plainly rather than remembered, because this sits
   *  below the returns that hold the page while a workspace is loading, where
   *  a hook would not be reached every time. */
  const offChart = new Set(view.offChart ?? []);
  /** Notable dates this page's charts are not drawing, and the ones they are.
   *  Per page rather than per chart: a page has one chart of a calendar, and
   *  two sets to keep would be two sets to explain. */
  const offDates = new Set(view.offDates ?? []);
  const shownDates = (workspace.dates ?? []).filter((d) => !offDates.has(dateKey(d)));
  const datesControl = (
    <ChartDates dates={workspace.dates ?? []} off={offDates}
      setOff={(keys) => setView({ ...view, offDates: keys })} />
  );

  /** What is actually on screen. A mode remembered for another artifact, or
   *  one since taken away, falls back to the list rather than a blank page. */
  const mode = modes.some((m) => m.key === view.mode) ? view.mode : 'list';
  const setView = (next: View) => setViewFor(kind?.key, next);

  /** Which of a table's ticked rows are still here, and still that table's.
   *  Each kind's section ticks its own, so a sweep over one kind never
   *  quietly carries a row from another. */
  const pickedIn = (k: string | undefined, rows: Item[]) => new Set(
    picked.table === viewKeyFor(k) ? picked.ids.filter((id) => rows.some((i) => i.id === id)) : [],
  );
  const pickFor = (k: string | undefined) => (ids: string[]) => setPicked({ table: viewKeyFor(k), ids });
  const pickedSet = pickedIn(kind?.key, items);
  /** Rows are ticked, so the bar over the list offers what can be done to
   *  them instead of what can be done to the list. */
  const sweeping = mode === 'list' && pickedSet.size > 0;
  const bulkBarFor = (k: string | undefined, ticked: ReadonlySet<string>) => (
    <BulkBar type={type} kind={k} picked={[...ticked]} all={workspace.items}
      onSet={(name, value) => void edit({ op: 'update-many', ids: [...ticked], attributes: { [name]: value } })}
      onDelete={() => { const ids = [...ticked]; pickFor(k)([]); void edit({ op: 'delete-many', ids }); }}
      onClear={() => pickFor(k)([])} />
  );
  const bulkBar = bulkBarFor(kind?.key, pickedSet);

  /** One kind's table, dressed as a part of the page. The whole of what a
   *  kind's own page shows, bar the search: on the artifact's own page the
   *  search is the page's, since it is asked of every kind at once. */
  const tablePart = (k?: KindDef) => {
    const rows = k ? items.filter((i) => i.kind === k.key) : items;
    const mine = k ? all.filter((i) => i.kind === k.key) : all;
    const ticked = pickedIn(k?.key, rows);
    const theirView = viewFor(k?.key);
    const setTheirView = (next: View) => setViewFor(k?.key, next);
    // A chart under the list is read by taking lines off it, so the list is
    // where that is said. Only where there is a chart to take them off.
    const chartable = !!type?.trend;
    return {
      key: k?.key ?? 'list',
      title: k?.plural ?? type?.plural ?? 'Items',
      count: rows.length,
      controls: ticked.size > 0 ? bulkBarFor(k?.key, ticked) : (
        <>
          {!kindParts && (
            <label className="search">
              <Icon name="search" size={15} />
              <input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          )}
          <TableControls type={type} kind={k?.key} items={rows} view={theirView} setView={setTheirView} />
          <NewItem type={type} what={k?.name ?? type?.name ?? 'item'} all={mine} under={under} setUnder={setUnder}
            onNew={(parent) => type
              && void edit({ op: 'create', artifact: type.key, kind: k?.key, parent: parent || undefined })} />
        </>
      ),
      body: <Table workspace={workspace} type={type} kind={k?.key} items={rows}
        view={theirView} setView={setTheirView} onOpen={(id) => goFresh({ item: id })}
        onOrder={onOrderFor(viewKeyFor(k?.key))}
        picked={ticked} setPicked={pickFor(k?.key)}
        offChart={chartable
          ? { hidden: offChart, set: (ids) => setTheirView({ ...theirView, offChart: ids }) }
          : undefined}
        onAddUnder={(parent) => type && void edit({ op: 'create', artifact: type.key, kind: k?.key, parent })} />,
    };
  };

  // The page's parts, in reading order: the items, then each analysis the
  // artifact declares of them. One part alone needs no heading over it.
  // An artifact with kinds has no one list: its own page is a section per
  // kind, each its own table, which is how the register is read — all of it
  // at once, with any part of it rolled out of the way.
  const parts: { key: string; title: string; count?: number; controls?: ReactNode; body: ReactNode }[] = [
    ...(kindParts ? kindParts.map((k) => tablePart(k)) : [tablePart(kind)]),
    // The map and the plan read every item, not the ones a search left: the
    // search box belongs to the list it sits in.
    ...(type?.map ? [{
      key: 'map',
      title: type.map.title,
      body: <MapView type={type} items={all} map={type.map}
        onPlace={(id, x, y) => void edit({ op: 'update', id,
          patch: { attributes: { [type.map!.x]: x, [type.map!.y]: y } } }, 'place')}
        onUnplace={(id) => void edit({ op: 'update', id,
          patch: { attributes: { [type.map!.x]: '', [type.map!.y]: '' } } }, 'place')}
        onOpen={(id) => goFresh({ item: id })} />,
    }] : []),
    ...(type?.gantt ? [{
      key: 'gantt',
      title: type.gantt.title,
      controls: datesControl,
      body: <GanttView type={type} items={all} gantt={type.gantt} span={workspace.span}
        dates={shownDates}
        zoom={view.zoom || undefined} setZoom={(zoom) => setView({ ...view, zoom })}
        folded={new Set(view.chartFolded ?? [])}
        setFolded={(chartFolded) => setView({ ...view, chartFolded })}
        onOpen={(id) => goFresh({ item: id })}
        onAdd={() => type && void edit({ op: 'create', artifact: type.key })}
        onMove={(id, from, to) => void edit({ op: 'update', id,
          patch: { attributes: { [type.gantt!.from]: from, [type.gantt!.to]: to } } }, 'move')}
        onProgress={(id, percent) => void edit({ op: 'update', id,
          patch: { attributes: { [type.gantt!.progress]: percent } } }, 'progress')}
        onPlace={(id, parent, after) => void edit({ op: 'place', id, parent, after })} />,
    }] : []),
    ...(type?.trend ? [{
      key: 'trend',
      title: type.trend.title,
      controls: datesControl,
      body: <TrendView type={type} items={all} trend={type.trend} span={workspace.span}
        dates={shownDates} hidden={offChart}
        onOpen={(id) => goFresh({ item: id })} />,
    }] : []),
    ...(type?.plan ? [{
      key: 'plan',
      title: type.plan.title,
      count: (workspace.plans[type.key] ?? []).length,
      body: <PlanView type={type} plan={type.plan} rows={workspace.plans[type.key] ?? []}
        items={all} workspace={workspace} onOpen={(id) => goFresh({ item: id })}
        onWrite={(rows) => void edit({ op: 'plan', artifact: type!.key, rows }, 'plan')} />,
    }] : []),
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="mark"><Icon name="mark" size={15} /></span>
          <span className="name" title={APP_NAME}>{APP_KEY}</span>
          <button className="iconbtn theme" title={`${THEME_LABEL[theme]} — click for ${THEME_LABEL[nextTheme(theme)].toLowerCase()}`}
            onClick={() => setTheme(nextTheme(theme))}>
            <Icon name={THEME_ICON[theme]} size={15} />
          </button>
        </div>
        {/* The two halves of the workspace. Everything below follows the tab:
            its artifacts, and the traceability view if its chain is in here. */}
        <div className="cats">
          {categories.map((c) => (
            <button key={c.key} aria-current={c.key === category?.key}
              onClick={() => { setCategoryKey(c.key); setSearch(''); setPage('artifact'); }}>
              {c.name}
            </button>
          ))}
        </div>
        {/* Artifacts in the traceability chain first, then Traceability, then
            the artifacts outside the chain — a model of the domain rather than
            a link in it — as their own section. Read from the definitions, so
            no artifact is named. */}
        {artifactGroups.map((group, n) => (
          <Fragment key={n}>
            <nav className={`nav${n > 0 ? ' nav-section' : ''}`}>
              {group.map((t) => t.kinds?.length ? (
                // An artifact with kinds is its own page over a table per
                // kind. The heading is the page — every kind at once, each a
                // section — and each kind under it is that one section alone.
                <Fragment key={t.key}>
                  <button className="nav-parent"
                    aria-current={on === 'artifact' && t.key === type?.key && !kind}
                    onClick={() => { setTypeKey(t.key); setKindKey(null); setSearch(''); setPage('artifact'); }}>
                    <Icon name={t.icon} size={16} />
                    {t.plural}
                    {flagged((i) => i.artifact === t.key) && flag}
                    <span className="count">{workspace.items.filter((i) => i.artifact === t.key).length}</span>
                  </button>
                  {t.kinds.map((k) => (
                    <button key={k.key} className="nav-child"
                      aria-current={on === 'artifact' && t.key === type?.key && k.key === kind?.key}
                      onClick={() => { setTypeKey(t.key); setKindKey(k.key); setSearch(''); setPage('artifact'); }}>
                      <span className="nav-label">{k.label}</span>
                      {k.short}
                      {flagged((i) => i.artifact === t.key && i.kind === k.key) && flag}
                      <span className="count">{workspace.items.filter((i) => i.artifact === t.key && i.kind === k.key).length}</span>
                    </button>
                  ))}
                </Fragment>
              ) : (
                <button key={t.key} aria-current={on === 'artifact' && t.key === type?.key}
                  onClick={() => { setTypeKey(t.key); setSearch(''); setPage('artifact'); }}>
                  <Icon name={t.icon} size={16} />
                  {t.short ?? t.plural}
                  {flagged((i) => i.artifact === t.key) && flag}
                  <span className="count">{workspace.items.filter((i) => i.artifact === t.key).length}</span>
                </button>
              ))}
            </nav>
            {n === 0 && showTrace && (
              <nav className="nav nav-section">
                <button aria-current={on === 'trace'} onClick={() => setPage('trace')}>
                  <Icon name="trace" size={16} />
                  Traceability
                </button>
              </nav>
            )}
          </Fragment>
        ))}
        <nav className="nav nav-section">
          <button aria-current={on === 'help'} onClick={() => setPage('help')}>
            <Icon name="book" size={16} />
            Help
          </button>
        </nav>
        <span className="nav-fill" />
        <button className="wscard" onClick={() => setPicker('menu')} title={payload.path}>
          <span className="swatch" />
          <span style={{ minWidth: 0 }}>
            <div className="name">{workspace.name}</div>
            <div className="meta">local files</div>
          </span>
          <span className="chev"><Icon name="swap" size={15} /></span>
        </button>
      </aside>

      <main className="main">
        {on === 'help' ? (
          <>
            <header className="topbar">
              <h1>Help</h1>
            </header>
            <Help workspace={workspace} onGo={showArtifact} />
          </>
        ) : on === 'trace' ? (
          <>
            <header className="topbar">
              <h1>Traceability</h1>
              <span className="spacer" />
              {error && <span className="pill bad">{error}</span>}
            </header>
            <Traceability workspace={workspace} onOpen={(id) => goFresh({ item: id })} />
          </>
        ) : !type ? (
          // A tab with no artifacts in it yet. It says what it is for rather
          // than showing an empty table of nothing.
          <>
            <header className="topbar">
              <h1>{category?.name}</h1>
            </header>
            <div className="cat-empty">
              <p>{category?.lead}</p>
              <p className="hint">Nothing in here yet.</p>
            </div>
          </>
        ) : (<>
        <header className="topbar">
          <h1>{kind?.plural ?? type?.pageTitle ?? type?.plural ?? 'Items'}</h1>
          {(parts.length === 1 || kindParts) && <span className="total">{items.length}</span>}
          {/* Beside the page's name, left of the spacer, because it is about
              the page rather than about what is on it — and because what sits
              to the right of it is a different set of controls in each mode.
              Put it over there and it would shift as you pressed it, which is
              the one button that must not. */}
          {modes.length > 1 && (
            <div className="modes">
              {modes.map((m) => (
                <button key={m.key} aria-current={mode === m.key}
                  onClick={() => setView({ ...view, mode: m.key })}>
                  <Icon name={m.icon} size={14} /> {m.name}
                </button>
              ))}
            </div>
          )}
          <span className="spacer" />
          {/* A page of several sections keeps each section's own controls with
              it; only the page's own belong up here. The search is the page's
              where every section is a kind of the same thing: one box asked of
              all of them beats one box per section, each asking less. */}
          {(parts.length === 1 || kindParts) && !sweeping && (
            <label className="search">
              <Icon name="search" size={15} />
              <input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          )}
          {parts.length === 1 && sweeping && bulkBar}
          {mode === 'list' && parts.length === 1 && !sweeping
            && <TableControls type={type} kind={kind?.key} items={items} view={view} setView={setView} />}
          {error && <span className="pill bad">{error}</span>}
          {/* A diagram makes items with the palette's own tool, so the topbar
              is free for the views the palette's filter feeds. */}
          {mode === 'diagram' && type?.diagram ? (
            <Views artifact={type} saved={workspace.views[type.key] ?? []}
              workspace={workspace} all={all}
              filter={filter} setFilter={setFilter} edit={edit} />
          ) : parts.length === 1 && !sweeping ? (
            <NewItem type={type} what={kind?.name ?? type?.name ?? 'item'} all={all} under={under} setUnder={setUnder}
              onNew={(parent) => type
                && void edit({ op: 'create', artifact: type.key, kind: kind?.key, parent: parent || undefined })} />
          ) : null}
        </header>

        {mode === 'diagram' && type?.diagram ? (
          <Diagram workspace={workspace} type={type} items={items}
            selected={onCanvas} onSelect={setOnCanvas} onOpen={(id) => goFresh({ item: id })}
            onOpenRelation={(rel) => goFresh({ rel })} filter={filter} setFilter={setFilter} edit={edit}
            remember={rememberFilter} undo={() => void undo()} canUndo={steps.length > 0} />
        ) : parts.length === 1 ? (
          parts[0].body
        ) : (
          <div className="sheet">
            {parts.map((part) => {
              const shut = (view.closed ?? []).includes(part.key);
              return (
                <section className="sheet-part" key={part.key}>
                  <div className="sheet-bar">
                    <button className="sheet-head" aria-expanded={!shut}
                      onClick={() => setView({
                        ...view,
                        closed: shut
                          ? (view.closed ?? []).filter((k) => k !== part.key)
                          : [...(view.closed ?? []), part.key],
                      })}>
                      {/* The same catch as a breakdown's, turned the same
                          way: one glyph that rotates, rather than two that
                          swap and shift the heading as they go. */}
                      <span className={`fold${shut ? '' : ' open'}`}><Icon name="right" size={14} /></span>
                      <h2>{part.title}</h2>
                      {part.count !== undefined && <span className="total">{part.count}</span>}
                    </button>
                    {!shut && part.controls && <div className="sheet-tools">{part.controls}</div>}
                  </div>
                  {!shut && <div className="sheet-body">{part.body}</div>}
                </section>
              );
            })}
          </div>
        )}
        </>)}

        {pageDiagnostics.length > 0 && <Checks diagnostics={pageDiagnostics} />}
      </main>

      {openRel ? (
        <RelationDrawer key={`${openRel.from}/${openRel.role}/${openRel.to}`}
          relation={openRel} workspace={workspace} edit={edit}
          onRetarget={(rel) => setTrail((was) => [...was.slice(0, -1), { rel }])}
          onOpenItem={(id) => goTo({ item: id })}
          onBack={canGoBack ? goBack : undefined}
          onClose={() => setTrail([])} />
      ) : open && tradeoffOpen && workspace.schema.artifacts[open.artifact] ? (
        <TradeoffDrawer key={`${open.id}/tradeoff`} item={open} artifactDef={workspace.schema.artifacts[open.artifact]}
          save={(patch) => void edit({ op: 'update', id: open.id, patch })}
          onBack={goBack}
          onClose={() => setTrail([])} />
      ) : open ? (
        <Drawer key={open.id} item={open} workspace={workspace} edit={edit}
          canRelate={!(mode === 'diagram' && type?.diagram && type.key === open.artifact)}
          onOpenRelation={(rel) => goTo({ rel })} onOpenTradeoff={() => goTo({ tradeoff: open.id })}
          onOpenItem={(id) => goTo({ item: id })}
          onBack={canGoBack ? goBack : undefined}
          onClose={() => setTrail([])} />
      ) : null}

      {undoable && (
        <div className="undobar">
          <span>Deleted.</span>
          <button onClick={() => void undo()}>Undo</button>
          <button className="iconbtn" title="Dismiss" onClick={() => setUndoable(null)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      {jumping && (
        <Palette workspace={workspace} onClose={() => setJumping(false)}
          onJump={(jump) => {
            if ('item' in jump) { setTrail([{ item: jump.item.id }]); return; }
            setTrail([]);
            if ('page' in jump) { setPage(jump.page); return; }
            showArtifact(jump.artifact, jump.kind);
          }} />
      )}

      {picker === 'menu' && (
        <WorkspaceMenu path={payload.path}
          onSettings={() => setPicker('settings')}
          onOpen={() => (onPickFolder ? onPickFolder('open') : setPicker('open'))}
          onNew={() => (onPickFolder ? onPickFolder('new') : setPicker('new'))}
          onClose={() => setPicker(null)} />
      )}

      {picker === 'settings' && (
        <WorkspaceSettings name={workspace.name} span={workspace.span} dates={workspace.dates}
          onSave={({ name, span, dates }) => {
            setPicker(null);
            // In turn, not together: they write the same one file, and two
            // edits racing for it would leave whichever finished last.
            void (async () => {
              if (name !== undefined) await edit({ op: 'rename', name });
              if (span) await edit({ op: 'span', from: span.from, to: span.to }, 'project dates');
              if (dates) await edit({ op: 'dates', dates }, 'notable dates');
            })();
          }}
          onClose={() => setPicker(null)} />
      )}

      {(picker === 'open' || picker === 'new') && (
        <FolderPicker mode={picker} start={parentOf(payload.path)} backend={backend}
          onPick={(path, name) =>
            void (name ? edit({ op: 'init', path, name }) : edit({ op: 'open', path }))}
          onClose={() => setPicker(null)} />
      )}
    </div>
  );
}

/** A field's label. "(required)" and "(optional)" on every label is noise on
 *  the fields that are fine; what matters is the one that is required and
 *  empty, and that earns a flag. */
function FieldLabel({ children, missing, info }: {
  children: React.ReactNode; missing?: boolean; info?: string;
}) {
  return (
    <label>
      {children}
      {info && <Info text={info} />}
      {missing && (
        <span className="missing" title="Required, and empty">
          <Icon name="warn" size={12} />
        </span>
      )}
    </label>
  );
}

/** What can be done to a set of rows at once.
 *
 *  Enums only. A title or a tag names one thing, and setting either on a
 *  dozen items names none of them; what a selection is for is the sweep —
 *  these fifteen are all "should" — and that is always a value from a list.
 *  One write, so one step back. */
/** The New button, and — where the artifact nests — where the new one goes.
 *
 *  Asked here rather than afterwards, because where a thing sits is part of
 *  making it: somebody filling in a work package's parts should say so once
 *  and then press New five times, not make five items at the top level and
 *  move each one. The choice is kept between presses for that reason, and the
 *  row's own **+** is still the quickest way to make one somewhere else.
 *
 *  Only what has room for another is offered, so the limit the breakdown
 *  declares is as true here as everywhere else, and a parent that has since
 *  been deleted or filled up is forgotten rather than quietly used. */
function NewItem({ type, what, all, under, setUnder, onNew }: {
  type?: ArtifactDef;
  /** What one of these is called, which a kind may answer differently. */
  what: string;
  all: Item[];
  under: string; setUnder: (id: string) => void;
  onNew: (parent: string) => void;
}) {
  const tree = type?.tree;
  const open = tree ? all.filter((i) => canHold(i.id, all, tree)) : [];
  const at = open.some((i) => i.id === under) ? under : '';
  return (
    <>
      {tree && open.length > 0 && (
        <select className="chip" value={at} title={`Where a new ${what.toLowerCase()} goes`}
          onChange={(e) => setUnder(e.target.value)}>
          <option value="">Top level</option>
          <optgroup label={tree.name}>
            {open.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
          </optgroup>
        </select>
      )}
      <button className="primary" onClick={() => onNew(at)}>
        <Icon name="plus" size={15} /> New {what}
      </button>
    </>
  );
}

function BulkBar({ type, kind, picked, all, onSet, onDelete, onClear }: {
  type?: ArtifactDef; kind?: string; picked: string[];
  /** Every item in the workspace, to say what else the delete would reach. */
  all: Item[];
  onSet: (name: string, value: string) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const settable = Object.entries(type?.attributes ?? {})
    .filter(([, def]) => !def.hidden && !def.derive && applies(def, kind));
  const enums = settable.filter(([, def]) => def.type === 'enum');
  // A date is as much a sweep as a status is — fifteen registered the same
  // day, a dozen pushed to the same finish — and it was the one field the bar
  // could not set. Shown as a date field rather than as a menu, because a
  // date has no list to choose from.
  const dates = settable.filter(([, def]) => def.type === 'date');

  const chosen = new Set(picked);
  const what = picked.length === 1
    ? (type?.name ?? 'item').toLowerCase()
    : (type?.plural ?? 'items').toLowerCase();
  /** Items staying behind that point at one of the ones going. Said before
   *  the fact: a delete that quietly takes links with it is a delete somebody
   *  finds out about later. */
  const pointing = all.filter((i) => !chosen.has(i.id)
    && i.links.some((l) => l.where === 'yaml' && chosen.has(l.to)));
  const also = pointing.length === 0 ? ''
    : ` It also removes ${pointing.length === 1 ? 'a link' : `${pointing.length} links`} from ${
      pointing.length === 1 ? pointing[0].id : 'other items'}.`;

  return (
    <>
      <span className="picked-count">{picked.length} selected</span>
      {enums.map(([name, def]) => (
        <select key={name} className="chip" value=""
          onChange={(e) => e.target.value && onSet(name, e.target.value)}>
          <option value="">Set {name}…</option>
          {(def.values ?? []).map((v) => <option key={v} value={v}>{cap(v)}</option>)}
          <option value="">— clear —</option>
        </select>
      ))}
      {/* The field is always empty: it says what to put on the lot of them,
          not what any one of them holds. The cross beside it empties them,
          which is what "— clear —" is to a menu. */}
      {dates.map(([name]) => (
        <span key={name} className="chip bulk-date">
          {cap(name)}
          <input type="date" value="" title={`Set ${name} on ${picked.length}`}
            onChange={(e) => e.target.value && onSet(name, e.target.value)} />
          <button className="bulk-clear" title={`Clear ${name} on ${picked.length}`}
            onClick={() => onSet(name, '')}>
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <button className="chip bad" onClick={() => setConfirming(true)}>
        <Icon name="trash" size={14} /> Delete
      </button>
      <button className="chip" onClick={onClear}>Done</button>
      {confirming && (
        <Confirm verb={`Delete ${picked.length}`}
          question={`Delete ${picked.length} ${what}?${also} This can be undone.`}
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); onDelete(); }} />
      )}
    </>
  );
}

/** A members list, one row per entry: a name, then an optional type, as a
 *  UML class writes `length : metres`. Edited in place and written when a
 *  field is left, so a half-typed name is never saved; a row left without a
 *  name is dropped. */
function MembersEditor({ value, onCommit }: { value: Member[]; onCommit: (list: Member[]) => void }) {
  const [rows, setRows] = useState<Member[]>(value);
  const [focusLast, setFocusLast] = useState(false);
  const saved = JSON.stringify(value);
  useEffect(() => { setRows(JSON.parse(saved)); }, [saved]);

  const commit = (next: Member[]) => {
    const kept = next.filter((m) => m.name.trim());
    if (JSON.stringify(kept.map((m) => ({ name: m.name.trim(), type: m.type.trim() }))) !== saved) onCommit(kept);
  };
  const set = (i: number, patch: Partial<Member>) =>
    setRows((prev) => prev.map((m, n) => (n === i ? { ...m, ...patch } : m)));

  return (
    <div className="members">
      {rows.map((m, i) => (
        <div className="member" key={i}>
          <input className="member-name" value={m.name} placeholder="name"
            autoFocus={focusLast && i === rows.length - 1}
            onChange={(e) => set(i, { name: e.target.value })}
            onBlur={() => commit(rows)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          <span className="member-colon">:</span>
          <input className="member-type" value={m.type} placeholder="type"
            onChange={(e) => set(i, { type: e.target.value })}
            onBlur={() => commit(rows)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          <button className="iconbtn" title="Remove"
            onClick={() => { const next = rows.filter((_, n) => n !== i); setRows(next); commit(next); }}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
      <button className="member-add"
        onClick={() => { setFocusLast(true); setRows((prev) => [...prev, { name: '', type: '' }]); }}>
        <Icon name="plus" size={13} /> Add attribute
      </button>
    </div>
  );
}

/** A list of plain names: one box each, a cross to drop one, and a button to
 *  add another. Enter commits and opens the next, because these are written a
 *  handful at a time in one sitting — typing a name and reaching for the
 *  mouse to type the next one would be the slow way round. */
function NameList({ value, label, onCommit }: {
  value: string[];
  /** What one of them is, for the empty boxes and the add button. */
  label: string;
  onCommit: (names: string[]) => void;
}) {
  const [rows, setRows] = useState<string[]>(value);
  const [focusLast, setFocusLast] = useState(false);
  const saved = JSON.stringify(value);
  useEffect(() => { setRows(JSON.parse(saved)); }, [saved]);

  const commit = (next: string[]) => {
    const kept = next.map((n) => n.trim()).filter(Boolean);
    if (JSON.stringify(kept) !== saved) onCommit(kept);
  };
  const add = () => { setFocusLast(true); setRows((prev) => [...prev, '']); };

  return (
    <div className="namelist">
      {rows.map((name, i) => (
        <div className="nameline" key={i}>
          <input value={name} placeholder={label}
            autoFocus={focusLast && i === rows.length - 1}
            onChange={(e) => setRows((prev) => prev.map((n, at) => (at === i ? e.target.value : n)))}
            onBlur={() => commit(rows)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              commit(rows);
              if (i === rows.length - 1 && rows[i].trim()) add();
              else (e.target as HTMLInputElement).blur();
            }} />
          <button className="iconbtn" title="Remove"
            onClick={() => { const next = rows.filter((_, at) => at !== i); setRows(next); commit(next); }}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
      <button className="member-add" onClick={add}>
        <Icon name="plus" size={13} /> Add {label}
      </button>
    </div>
  );
}

/** Which of the workspace's notable dates this chart draws.
 *
 *  Not an editor: the dates themselves are the project's, written once in
 *  Project settings. This is the chart asking which of them it should show,
 *  which is a different question and belongs to whoever is reading the chart —
 *  the hearing worth a line on the Gantt is often noise on the trend, and a
 *  date that matters in March is noise in September.
 *
 *  So it sits in the chart's own toolbar beside Columns, which is the other
 *  control of its kind, and it is kept in the browser rather than the file.
 *  Nothing here changes what anybody else sees.
 *
 *  Absent where the workspace has named none: a button whose only answer is
 *  "nothing yet" is a button in the way. */
function ChartDates({ dates, off, setOff }: {
  dates: { on: string; name: string }[];
  off: ReadonlySet<string>;
  setOff: (keys: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  if (dates.length === 0) return null;
  const shown = dates.filter((d) => !off.has(dateKey(d))).length;
  return (
    <div className="anchor">
      <button className={`chip${shown > 0 ? ' on' : ''}`} onClick={() => setOpen(!open)}>
        <Icon name="mark" size={14} /> Dates ({shown}/{dates.length})
      </button>
      {open && (
        <>
          <div className="menu-scrim" onClick={() => setOpen(false)} />
          <div className="popover">
            <div className="pop-group">
              {dates.map((d) => {
                const key = dateKey(d);
                const on = !off.has(key);
                return (
                  <button key={key} className="pop-row plain"
                    onClick={() => setOff(on ? [...off, key] : [...off].filter((k) => k !== key))}>
                    <span className={`pop-tick${on ? ' on' : ''}`}>{on && <Icon name="check" size={12} />}</span>
                    {d.name} <span className="pop-aside">{d.on}</span>
                  </button>
                );
              })}
            </div>
            {/* One button, and it does whichever of the two is left to do.
                With a single date the tick is already that button. */}
            {dates.length > 1 && (
              <div className="pop-group">
                <button className="pop-action"
                  onClick={() => setOff(shown === dates.length ? dates.map(dateKey) : [])}>
                  {shown === dates.length ? 'Hide all' : 'Show all'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Saving, switching and deleting the diagram's views. In the topbar, where
 *  the New button would be in a list: on a canvas you make items by drawing
 *  them, so that button has nothing to do here. */
function Views({ artifact, saved, workspace, all, filter, setFilter, edit }: {
  artifact: ArtifactDef;
  saved: DiagramViewRef[];
  workspace: Workspace;
  /** Every item of the artifact, unfiltered — what a view is a subset of. */
  all: Item[];
  filter: DiagramFilter;
  setFilter: (f: DiagramFilter) => void;
  edit: (op: EditOp) => Promise<unknown>;
}) {
  const current = saved.find((v) => v.name === filter.name);
  /** What is on screen — which is exactly what saving writes. */
  const shown = resolveFilter(filter, all);
  /** Whether the view on screen still matches the one that was saved. Editing
   *  what it shows is an edit to the view you are in, not a step out of it, so
   *  the name stays and this says the change is not kept yet. Compared as
   *  resolved against what exists now, so a deleted item does not leave a view
   *  looking edited forever. */
  const edited = !!current && !sameSet(resolveFilter(filterFromView(current), all), shown);
  /** Non-null while naming: a field in the row, not a `prompt()`, which throws
   *  outright in some of the browsers this runs in. `how` says what pressing
   *  Enter will do — keep this filter under the name, or move the view to it. */
  const [naming, setNaming] = useState<string | null>(null);
  const [how, setHow] = useState<'save' | 'rename'>('save');
  const [confirming, setConfirming] = useState(false);

  const keep = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setNaming(null);
    if (how === 'rename' && current) {
      if (trimmed === current.name) return;
      setFilter({ ...filter, name: trimmed });
      void edit({ op: 'rename-view', artifact: artifact.key, from: current.name, to: trimmed });
      return;
    }
    // Saved as what is on screen, however it came about.
    const items = [...shown];
    setFilter({ name: trimmed, items });
    void edit({ op: 'save-view', artifact: artifact.key, name: trimmed, items });
  };

  if (naming !== null) {
    return (
      <div className="views">
        <input autoFocus className="viewname" value={naming}
          placeholder={how === 'rename' ? 'Rename this view' : 'Name this view'}
          onChange={(e) => setNaming(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') keep(naming);
            if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); }
          }} />
        <button className="primary" disabled={!naming.trim()} onClick={() => keep(naming)}>
          <Icon name="check" size={15} /> {how === 'rename' ? 'Rename' : 'Save'}
        </button>
        <button className="iconbtn" title="Cancel" onClick={() => setNaming(null)}>
          <Icon name="close" size={15} />
        </button>
      </div>
    );
  }

  return (
    <div className="views">
      <select value={filter.name}
        title="Switch between saved views"
        onChange={(e) => {
          const next = saved.find((v) => v.name === e.target.value);
          setFilter(next ? filterFromView(next) : NO_FILTER);
        }}>
        <option value="">Default</option>
        {saved.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
      </select>

      {edited && <span className="unsaved" title="This view has changes that are not saved">•</span>}

      <button className="primary"
        title={current ? `Save over "${current.name}", or under a new name` : 'Keep this filter under a name'}
        onClick={() => { setHow('save'); setNaming(filter.name); }}>
        <Icon name="save" size={15} /> Save view
      </button>

      {current && (
        <button className="iconbtn" title={`Rename "${current.name}"`}
          onClick={() => { setHow('rename'); setNaming(current.name); }}>
          <Icon name="rename" size={15} />
        </button>
      )}

      {current && (
        <button className="iconbtn" title={`Delete the view "${current.name}"`}
          onClick={() => setConfirming(true)}>
          <Icon name="trash" size={15} />
        </button>
      )}

      {confirming && current && (
        <Confirm verb="Delete view"
          question={`Delete the view "${current.name}"? The ${artifact.plural.toLowerCase()} stay where they are.`}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void edit({ op: 'delete-view', artifact: artifact.key, name: current.name });
            // The picker falls back to Default, so the diagram has to as well:
            // keeping the filter would leave it narrowed under a name that
            // says it is showing everything.
            setFilter(NO_FILTER);
          }} />
      )}
    </div>
  );
}

function Drawer({ item, workspace, edit, onOpenRelation, onOpenTradeoff, onOpenItem, canRelate, onBack, onClose }: {
  item: Item; workspace: Workspace; edit: (op: EditOp) => Promise<unknown>;
  onOpenRelation: (rel: OpenRelation) => void;
  onOpenTradeoff: () => void;
  /** Open another item, followed from a link on this one. */
  onOpenItem: (id: string) => void;
  /** Whether relations can be made here: on a canvas they are drawn instead. */
  canRelate: boolean;
  /** Back to wherever the drawer came from, when it came from somewhere. */
  onBack?: () => void;
  onClose: () => void;
}) {
  const artifactDef = workspace.schema.artifacts[item.artifact];
  const problems = problemsByItem(workspace.diagnostics).get(item.id) ?? [];
  const [title, setTitle] = useState(item.title);
  const [tag, setTag] = useState(item.tag);
  const [tagIssue, setTagIssue] = useState<string | null>(null);
  const kindDef = artifactDef?.kinds?.find((k) => k.key === item.kind);
  /** The attribute whose guide is open, if any. */
  const [guideFor, setGuideFor] = useState<string | null>(null);
  const [description, setDescription] = useState(item.description);
  const [confirming, setConfirming] = useState(false);
  /** Wider while a story is open for editing, so its boxes have room. */
  const [wide, setWide] = useState(false);

  const save = (patch: Record<string, unknown>) => {
    if (typeof patch.description === 'string') described.current = patch.description;
    void edit({ op: 'update', id: item.id, patch });
  };
  /** The description as last written, ahead of the reload that brings it back,
   *  so two sections left in quick succession do not each write over the
   *  other from the same stale copy. */
  const described = useRef(item.description);
  useEffect(() => { described.current = item.description; }, [item.description]);
  const current = { ...item, get description() { return described.current; } };

  const yamlLinks = item.links.filter((l) => l.where === 'yaml');

  const attrs = Object.entries(artifactDef?.attributes ?? {});
  const enums = attrs.filter(([, d]) => d.type === 'enum');
  const dates = attrs.filter(([, d]) => d.type === 'date');
  // Members and lists both run down the page rather than sitting in the
  // grid of short fields, because either can be a dozen lines long.
  const members = attrs.filter(([, d]) => d.type === 'members' || d.type === 'list');
  const rest = attrs.filter(([, d]) => d.type !== 'enum' && d.type !== 'date'
    && d.type !== 'members' && d.type !== 'list');
  /** Where it sits in the breakdown, for an artifact whose items nest. */
  const outline = useMemo(() => {
    if (!artifactDef?.tree) return '';
    const mine = workspace.items.filter((i) => i.artifact === item.artifact);
    const row = treeOrder(mine, artifactDef.tree).find((r) => r.item.id === item.id);
    return row ? `${item.id.split('-')[0]}${row.number}` : '';
  }, [workspace.items, artifactDef, item.artifact, item.id]);

  // Two registries, two treatments. A trace link says which artifact this item
  // belongs with — one target, so it is a field like any other. A relation is a
  // statement about this artifact's own model, and there may be many, so each
  // gets a row of its own and a page behind it.
  const traceLinks = Object.values(workspace.schema.traceLinks)
    .filter((l) => acceptsFrom(l, item.artifact));
  const relations = Object.values(workspace.schema.relations).filter((r) => r.on === item.artifact);
  /** Which relation the Add row is set to, and what it could point at: any
   *  other item of this artifact not already related that way. */
  const [relating, setRelating] = useState('');
  const relatingRole = relating || relations[0]?.key;
  const relatable = workspace.items.filter((c) => c.artifact === item.artifact && c.id !== item.id
    && !item.links.some((l) => l.role === relatingRole && l.to === c.id));

  /** Computed on load: every link that points *at* this item. */
  const incoming = workspace.incoming[item.id] ?? [];

  /** What every part of the page needs to name other items in its prose. */
  const prose = { workspace, onOpenItem };

  /** One attribute's field, by its type. */
  const attrField = (name: string, def: AttributeDef) => {
    if (def.hidden || !applies(def, item.kind, item.attributes)) return null;
    const missing = def.required && !item.attributes[name] && def.default === undefined;
    /** One of a map's two axes, and so the map's to set. */
    const onAxis = name === artifactDef?.map?.x || name === artifactDef?.map?.y;
    /** What a chart rolls up from an item's parts, where this is the attribute
     *  it rolls and the item has parts. A summary's progress is its parts'
     *  answer: the page shows it and does not ask, the same as the chart does.
     *  Two places to say one thing is one place too many, and the half that
     *  was written by hand would quietly lose to the half that is worked out
     *  every time one of the parts moved. */
    const mine = artifactDef?.gantt?.progress === name && artifactDef.tree
      ? workspace.items.filter((c) => c.artifact === item.artifact)
      : null;
    const rolled = mine && childrenOf(item.id, mine, artifactDef!.tree!).length > 0
      ? barOf(item, mine, artifactDef!.tree, artifactDef!.gantt!)?.progress ?? 0
      : null;
    const told = onAxis || rolled !== null;
    /** Where a chart holds parts inside their whole and this is one of the
     *  two dates it reads, the days the field will take. The picker greys out
     *  the rest, so the limit is something you see before you reach it rather
     *  than a refusal after you have. */
    const window = artifactDef?.gantt && (name === artifactDef.gantt.from || name === artifactDef.gantt.to)
      ? boundsOf(item.id, workspace.items.filter((c) => c.artifact === item.artifact),
        artifactDef.tree, artifactDef.gantt)
      : null;
    const set = (value: unknown) => save({ attributes: { [name]: value } });
    return (
      <div className="field" key={name}>
        <FieldLabel missing={def.type !== 'members' && missing} info={def.description}>
          {name}
          {def.guide && (
            <button className="guide-open" onClick={() => setGuideFor(name)}>
              <Icon name="book" size={12} /> Guide
            </button>
          )}
        </FieldLabel>
        {def.type === 'enum' && def.many ? (
          // Several may be true at once, so they are offered as a row to turn
          // on and off rather than as a list to pick one from. A value nobody
          // has chosen is still shown, faintly: the choice is the whole set.
          <div className="picks">
            {(def.values ?? []).map((v) => {
              const on = valuesOf(item.attributes[name]).includes(v);
              return (
                <button key={v} className={`pick${on ? ' on' : ''}`} aria-pressed={on}
                  onClick={() => {
                    const was = valuesOf(item.attributes[name]);
                    const next = on ? was.filter((x) => x !== v) : [...was, v];
                    // Kept in the order the definitions declare them, so the
                    // file reads the same however they were clicked.
                    set((def.values ?? []).filter((x) => next.includes(x)));
                  }}>
                  {cap(v)}
                </button>
              );
            })}
          </div>
        ) : def.type === 'enum' ? (
          // A derived field offers "Auto", what it works out to, above the
          // values that override it; choosing Auto clears the override.
          <select value={String(item.attributes[name] ?? (def.derive ? '' : def.default) ?? '')}
            onChange={(e) => set(e.target.value)}>
            {!def.derive && def.default === undefined && <option value="">—</option>}
            {def.derive && (() => {
              const auto = artifactDef && derivedValue(item.attributes, def, artifactDef);
              return <option value="">{auto ? `Auto (${cap(auto)})` : 'Auto'}</option>;
            })()}
            {(def.values ?? []).map((v) => <option key={v} value={v}>{cap(v)}</option>)}
          </select>
        ) : def.type === 'bool' ? (
          // Off is said by leaving it out of the file, so only what is on is
          // written down.
          <div className="switchrow">
            <button role="switch" aria-checked={item.attributes[name] === true}
              className={`switch${item.attributes[name] === true ? ' on' : ''}`}
              onClick={() => set(item.attributes[name] === true ? null : true)}>
              <span className="knob" />
            </button>
            <span className={item.attributes[name] === true ? 'switch-on' : 'switch-off'}>
              {item.attributes[name] === true ? 'Yes' : 'No'}
            </span>
          </div>
        ) : def.type === 'date' && def.toggle ? (
          // On means it happened. The day is the day it was switched on, and
          // stays there to be corrected — the question is "has it?", and
          // "when?" is the answer's small print.
          <div className="switchrow">
            <button role="switch" aria-checked={!!item.attributes[name]}
              className={`switch${item.attributes[name] ? ' on' : ''}`}
              onClick={() => set(item.attributes[name] ? '' : new Date().toISOString().slice(0, 10))}>
              <span className="knob" />
            </button>
            {item.attributes[name] ? (
              <input type="date" value={String(item.attributes[name])} onChange={(e) => set(e.target.value)} />
            ) : <span className="switch-off">No</span>}
          </div>
        ) : def.type === 'date' ? (
          <input type="date" value={String(item.attributes[name] ?? '')}
            min={window ? dateOf(window.from) : undefined}
            max={window ? dateOf(window.to) : undefined}
            title={window ? `Within ${dateOf(window.from)} to ${dateOf(window.to)}, which is what this is part of` : undefined}
            onChange={(e) => set(e.target.value)} />
        ) : def.type === 'members' ? (
          <MembersEditor key={`${item.id}:${name}`} value={membersOf(item.attributes[name])}
            onCommit={(list) => set(membersValue(list))} />
        ) : def.type === 'list' ? (
          // Named by the field it is, singular — "Add deliverable" rather than
          // "Add item", which would be the tool talking about itself.
          <NameList key={`${item.id}:${name}`} value={listOf(item.attributes[name])}
            label={one(name)} onCommit={(names) => set(names)} />
        ) : def.scale ? (
          // An attribute a map reads as one of its axes is set by dragging the
          // item on that map, and only there: two places to say one thing is
          // one place too many, and the number on its own says less than where
          // it sits among the others. So the page shows it and does not ask.
          //
          // Nothing set is not the bottom of the scale either, so the field
          // says so rather than sitting the handle at nought.
          <Slider key={`${item.id}:${name}`} scale={def.scale}
            value={rolled ?? (isSet(item.attributes[name] ?? def.default)
              ? Number(item.attributes[name] ?? def.default)
              : null)}
            readOnly={told} bare={onAxis}
            title={onAxis
              ? `Set by dragging ${item.id} on the ${artifactDef?.map?.title.toLowerCase()}`
              : rolled !== null ? `${rolled}% — taken from what is in it` : undefined}
            onCommit={set} onClear={def.required || told ? undefined : () => set('')} />
        ) : (
          <input value={String(item.attributes[name] ?? '')} onChange={(e) => set(e.target.value)} />
        )}
      </div>
    );
  };

  /** The page as the definitions lay it out, for an artifact that says: each
   *  entry is an attribute, a trace link, a part of the description, or one
   *  section of it. */
  /** The item's own description, the one every item has.
   *
   *  Where the artifact declares sections, this is only what was written above
   *  the first of them — the sections have fields of their own further down
   *  the page, and a box that showed the whole description would show their
   *  text twice and overwrite it on the next keystroke. */
  const descriptionField = () => {
    const sectioned = (artifactDef?.sections ?? []).length > 0 && artifactDef;
    const value = sectioned ? introOf(description, sectioned) : description;
    return (
      <div className="field" key="Description">
        <label>Description</label>
        <RichText value={value} workspace={workspace}
          onSave={(text) => {
            const whole = sectioned
              ? joinSections(splitSections(description, sectioned), sectioned, text)
              : text;
            setDescription(whole);
            save({ description: whole });
          }}
          onOpenItem={onOpenItem} />
      </div>
    );
  };

  const pageEntry = (entry: string) => {
    const attr = artifactDef?.attributes[entry];
    if (attr) return attrField(entry, attr);
    if (artifactDef?.tree && entry === artifactDef.tree.role) return treeField(artifactDef.tree);
    const trace = workspace.schema.traceLinks[entry];
    if (trace && acceptsFrom(trace, item.artifact)) return traceField(trace);
    const sections = artifactDef?.sections ?? [];
    if (artifactDef && sections.some((x) => x.part === entry)) {
      return <StoryPart key={entry} item={current} artifactDef={artifactDef} part={entry} save={save}
        onEditing={setWide} prose={prose} />;
    }
    const index = sections.findIndex((x) => x.title === entry);
    if (artifactDef && index >= 0 && sections[index].when && !isSet(item.attributes[sections[index].when!.set])) {
      return null;
    }
    if (artifactDef && index >= 0) {
      return <SectionField key={entry} item={current} artifactDef={artifactDef} index={index} save={save}
        onOpenTradeoff={onOpenTradeoff} prose={prose} />;
    }
    // Where no section is written in parts under that name, it is the plain
    // description — the one thing every item has, wherever the page puts it.
    if (entry === 'Description') return descriptionField();
    return null;
  };

  /** What this item is part of, where its artifact nests: one of its own,
   *  and never one of its own descendants — a thing cannot be part of
   *  something that is part of it, so that is not offered rather than
   *  reported afterwards. */
  const treeField = (tree: TreeDef) => {
    const up = yamlLinks.find((l) => l.role === tree.role);
    const mine = workspace.items.filter((c) => c.artifact === item.artifact);
    const open = mine.filter((c) => canNest(item.id, c.id, mine, tree));
    const to = up && mine.find((c) => c.id === up.to);
    return (
      <div className="field" key={tree.role}>
        <label>{tree.name}</label>
        <div className="withgo">
          <select value={up?.to ?? ''}
            onChange={(e) => void edit({ op: 'nest', id: item.id, parent: e.target.value })}>
            <option value="">— nothing —</option>
            {open.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          {to && (
            <button className="iconbtn" title={`Open ${to.id}`} onClick={() => onOpenItem(to.id)}>
              <Icon name="right" size={15} />
            </button>
          )}
        </div>
      </div>
    );
  };

  /** One trace link's editor. */
  const traceField = (trace: TraceLinkDef) => {
    const mine = yamlLinks.filter((l) => l.role === trace.key);
    const candidates = workspace.items.filter((c) => acceptsTo(trace, c.artifact));
    // Offered to everything that can hold it, asked only of what the check
    // asks it of: a kind that stands on its own may leave it empty, and an
    // empty one is not marked missing.
    const demanded = trace.required && !isStandalone(artifactDef, item.kind);
    if (trace.cardinality === 'one') {
      // One target: a plain field, the same as any other field on the item,
      // with a way through to the item it names.
      const to = mine[0] && workspace.items.find((c) => c.id === mine[0].to);
      return (
        <div className="field" key={trace.key}>
          <FieldLabel missing={demanded && !mine[0]}>{trace.name}</FieldLabel>
          <div className="withgo">
            <select value={mine[0]?.to ?? ''}
              onChange={(e) => {
                if (mine[0]) void edit({ op: 'unlink', from: item.id, role: trace.key, to: mine[0].to });
                if (e.target.value) void edit({ op: 'link', from: item.id, role: trace.key, to: e.target.value });
              }}>
              <option value="">— none —</option>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            {to && (
              <button className="iconbtn" title={`Open ${to.id}`} onClick={() => onOpenItem(to.id)}>
                <Icon name="right" size={15} />
              </button>
            )}
          </div>
        </div>
      );
    }
    const taken = new Set(mine.map((l) => l.to));
    const open = candidates.filter((c) => !taken.has(c.id));
    return (
      <div className="field" key={trace.key}>
        <FieldLabel missing={demanded && mine.length === 0}>
          {trace.name}
          {mine.length > 1 && <span className="hint"> · {mine.length}</span>}
        </FieldLabel>
        {mine.length > 0 && (
          <div className="rel-list">
            {mine.map((l) => {
              const target = workspace.items.find((c) => c.id === l.to);
              return (
                <div className="rel-row linked" key={l.to}>
                  <button className="rel-open" disabled={!target}
                    title={target ? `Open ${target.id}` : undefined}
                    onClick={() => target && onOpenItem(target.id)}>
                    <span className="rel-mark">
                      <Icon name={iconOf(workspace, target?.artifact)} size={16} />
                    </span>
                    <span className="rel-num">{target?.id ?? '—'}</span>
                    <span className="rel-title">{target?.title ?? l.to}</span>
                    {target && <span className="rel-go"><Icon name="right" size={15} /></span>}
                  </button>
                  <button className="iconbtn" title={`Remove this ${trace.name.toLowerCase()}`}
                    onClick={() => void edit({ op: 'unlink', from: item.id, role: trace.key, to: l.to })}>
                    <Icon name="close" size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <select className="rel-add" value="" disabled={open.length === 0}
          onChange={(e) => e.target.value && void edit({
            op: 'link', from: item.id, role: trace.key, to: e.target.value,
          })}>
          <option value="">
            {open.length === 0 ? 'Nothing left to add' : `Add ${(workspace.schema.artifacts[trace.to[0]]?.name ?? trace.name).toLowerCase()}…`}
          </option>
          {open.map((c) => <option key={c.id} value={c.id}>{c.id} — {c.title}</option>)}
        </select>
      </div>
    );
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className={`drawer${wide ? ' wide' : ''}`}>
        <div className="head">
          {onBack && (
            <button className="iconbtn" title="Back" onClick={onBack}><Icon name="left" size={15} /></button>
          )}
          <span style={{ display: 'flex', color: 'var(--sub)' }}><Icon name={iconOf(workspace, item.artifact)} size={16} /></span>
          <span className="num">{item.id}</span>
          {/* Where the artifact nests, where this one sits as well as which one
              it is — so the number the list shows is answered for here too. */}
          {outline && <span className="num outline" title="Where it sits in the breakdown">{outline}</span>}
          <span className="sep" />
          <span className="kind">{kindDef?.name ?? artifactDef?.name ?? item.artifact}</span>
          {isStarred(item, artifactDef) && (
            <span className="starpill"><Icon name="star" size={12} /> {starName(artifactDef)}</span>
          )}
          {problems.length > 0 && (
            <span className="warnpill" title={problems.map((d) => d.message).join('\n')}>
              <Icon name="warn" size={12} />
              {problems[0].message}
            </span>
          )}
          <span className="spacer" />
          <button className="iconbtn" title="Duplicate — a copy of this, without its tag"
            onClick={() => void edit({ op: 'duplicate', id: item.id })}>
            <Icon name="copy" size={15} />
          </button>
          <button className="iconbtn danger" title="Delete"
            onClick={() => setConfirming(true)}><Icon name="trash" size={15} /></button>
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="body">
          <input className="title-input" value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== item.title && save({ title })} />


          <div className="field">
            <label>Tag</label>
            <input className={`mono${tagIssue ? ' invalid' : ''}`} value={tag}
              onChange={(e) => { setTag(e.target.value); setTagIssue(null); }}
              onBlur={() => {
                const next = tag.trim();
                if (next === item.tag) return;
                // Checked here as well as on save, so a clash is said beside
                // the field rather than as an error at the top of the page.
                const problem = tagProblem(next, item, workspace.items);
                if (problem) setTagIssue(problem); else save({ tag: next });
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            {tagIssue && <div className="field-error">{tagIssue}</div>}
          </div>

          {artifactDef?.page ? artifactDef.page.map(pageEntry) : (<>
          {enums.length > 0 && (
            <div className="grid2">
              {enums.map(([name, def]) => attrField(name, def))}
            </div>
          )}

          {artifactDef?.tree && treeField(artifactDef.tree)}

          {traceLinks.map((t) => traceField(t))}

          {/* Through attrField, the same as every other field here. It drew
              its own date input once, which is how an artifact with no page
              order of its own came to be the one place a date field knew
              nothing about the window it has to sit in. */}
          {dates.length > 0 && (
            <div className="grid2">
              {dates.map(([name, def]) => attrField(name, def))}
            </div>
          )}

          {rest.map(([name, def]) => attrField(name, def))}

          {/* Through attrField like everything else. Drawing the editor again
              here is how the date bounds came to be missing from exactly the
              fields that needed them: one field, one place that knows how to
              draw it. */}
          {members.map(([name, def]) => attrField(name, def))}

          {artifactDef?.scenario
            ? <ScenarioField item={current} save={save} onEditing={setWide} prose={prose} />
            : descriptionField()}
          </>)}

          {relations.length > 0 && (
            <div className="subsection">
              <div className="subsection-head">Relations</div>
            {/* Both directions show. A relation is stored once, on the item it
                was drawn from, so the other end would otherwise look unrelated —
                a gate is related to a sill and the sill knew nothing about it.
                The far end is computed, named by the relation's inverse, and
                opens the same relation. */}
            {relations.map((relation) => {
              const out = yamlLinks.filter((l) => l.role === relation.key);
              const back = incoming.filter((l) => l.role === relation.key);
              if (out.length === 0 && back.length === 0) return null;
              const label = inverseName(relation);
              // A symmetric relation reads the same either way, so both
              // directions belong under one heading rather than two saying the
              // same thing.
              const together = relation.symmetric;
              const rows = (
                ends: { id: string; from: string; to: string }[],
              ) => (
                <div className="rel-list">
                  {ends.map((e) => (
                    <RelationRow key={`${e.from}:${e.to}`} notation={relation.notation}
                      target={workspace.items.find((c) => c.id === e.id)} fallback={e.id}
                      onClick={() => onOpenRelation({ from: e.from, role: relation.key, to: e.to, viewpoint: item.id })} />
                  ))}
                </div>
              );
              const outEnds = out.map((l) => ({ id: l.to, from: item.id, to: l.to }));
              const backEnds = back.map((l) => ({ id: l.from, from: l.from, to: item.id }));

              if (together) {
                const all = [...outEnds, ...backEnds];
                return (
                  <div className="field" key={relation.key}>
                    <label>
                      {relation.name}
                      {all.length > 1 && <span className="hint"> · {all.length}</span>}
                    </label>
                    {rows(all)}
                  </div>
                );
              }

              return (
                <div key={relation.key}>
                  {outEnds.length > 0 && (
                    <div className="field">
                      <label>
                        {relation.name}
                        {outEnds.length > 1 && <span className="hint"> · {outEnds.length}</span>}
                      </label>
                      {rows(outEnds)}
                    </div>
                  )}
                  {backEnds.length > 0 && (
                    <div className="field">
                      <label>
                        {label}
                        {backEnds.length > 1 && <span className="hint"> · {backEnds.length}</span>}
                      </label>
                      {rows(backEnds)}
                    </div>
                  )}
                </div>
              );
            })}

            {/* On the canvas a relation is drawn between two boxes, so it is made
                with the palette; in the list there is nothing to draw on, and this
                is how one is made. */}
            {canRelate && relations.length > 0 && (
              <div className="field">
                <label>Add relation</label>
                <div className="relate">
                  <select value={relating} onChange={(e) => setRelating(e.target.value)}>
                    {relations.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                  </select>
                  <select value="" disabled={relatable.length === 0}
                    onChange={(e) => e.target.value && void edit({
                      op: 'link', from: item.id, role: relating || relations[0].key, to: e.target.value,
                    })}>
                    <option value="">
                      {relatable.length === 0
                        ? `Nothing left to relate`
                        : `Choose a ${(artifactDef?.name ?? 'item').toLowerCase()}…`}
                    </option>
                    {relatable.map((c) => <option key={c.id} value={c.id}>{c.id} — {c.title}</option>)}
                  </select>
                </div>
              </div>
            )}
            </div>
          )}

        </div>
      </div>

      {guideFor && artifactDef?.attributes[guideFor] && (
        <Guide def={artifactDef.attributes[guideFor]} current={String(item.attributes[guideFor] ?? '')}
          onPick={(value) => save({ attributes: { [guideFor]: value } })}
          onClose={() => setGuideFor(null)} />
      )}


      {confirming && (() => {
        const pointing = workspace.items.filter((i) => i.links.some((l) => l.where === 'yaml' && l.to === item.id));
        const ids = pointing.map((i) => i.id);
        const list = ids.length > 1 ? `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}` : ids[0];
        const also = ids.length === 0 ? ' This can be undone.'
          : ` This removes the ${ids.length === 1 ? 'link' : 'links'} from ${list}. It can be undone.`;
        return (
          <Confirm verb="Delete"
            question={`Delete ${item.id} — "${item.title}"?${also}`}
            onCancel={() => setConfirming(false)}
            onConfirm={() => { setConfirming(false); void edit({ op: 'delete', id: item.id }); }} />
        );
      })()}
    </>
  );
}

/** One relation as a row: the notation it is drawn with, and the item at the
 *  other end. Clicking opens the relation itself, not the item. */
function RelationRow({ notation, target, fallback, onClick }: {
  notation: string; target?: Item; fallback: string; onClick: () => void;
}) {
  return (
    <button className="rel-row" onClick={onClick}
      title="Open this relation">
      <span className="rel-mark"><Icon name={`notation-${notation}`} size={18} /></span>
      <span className="rel-num">{target?.id ?? '—'}</span>
      <span className="rel-title">{target?.title ?? fallback}</span>
      <span className="rel-go"><Icon name="right" size={15} /></span>
    </button>
  );
}

/** A picker over the allowed multiplicities, which are all there are. A value
 *  a file holds that is not one of them is a schema error the check reports,
 *  not something to offer here. */
function MultiplicityInput({ value, disabled, onCommit }: {
  value: string; disabled?: boolean; onCommit: (value: string) => void;
}) {
  return (
    <select value={isMultiplicity(value) ? value : ''} disabled={disabled}
      onChange={(e) => onCommit(e.target.value)}>
      <option value="">—</option>
      {MULTIPLICITIES.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  );
}

/** One end's multiplicity, under the end it belongs to. UML writes it beside
 *  that end of the line, so it reads as part of that end here too. */
function Mult({ end, relation, link, disabled, edit }: {
  end: 'source' | 'target';
  relation: Relation;
  link?: Link;
  disabled?: boolean;
  edit: (op: EditOp) => Promise<unknown>;
}) {
  return (
    <div className="submult">
      <span>Multiplicity</span>
      <MultiplicityInput value={link?.multiplicity?.[end] ?? ''} disabled={disabled}
        onCommit={(value) => void edit({
          op: 'multiplicity', from: relation.from, role: relation.role, to: relation.to, end, value,
        })} />
    </div>
  );
}

/** The detail view for a single relation. A relation has no record of its own —
 *  it is a role between two items — so everything here reads from the ends and
 *  the schema, and every edit is an unlink and a link. */
function RelationDrawer({ relation, workspace, edit, onRetarget, onOpenItem, onBack, onClose }: {
  relation: OpenRelation;
  workspace: Workspace;
  edit: (op: EditOp) => Promise<unknown>;
  onRetarget: (rel: OpenRelation) => void;
  onOpenItem: (id: string) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const byId = (id: string) => workspace.items.find((i) => i.id === id);
  const from = byId(relation.from);
  const to = byId(relation.to);
  const def: RelationDef | undefined = workspace.schema.relations[relation.role];

  const gone = !from || !to || !def;

  /** Read from wherever it was opened. From the target end the sentence turns
   *  round and takes the relation's inverse — "Gate · part of · Pound lock" —
   *  and a symmetric relation reads the same words either way. Opened from the
   *  canvas, or from an item no longer at either end after an edit, it reads
   *  as stored. The pickers below always show the stored direction: that is
   *  what they edit. */
  const fromTarget = relation.viewpoint === relation.to && relation.viewpoint !== relation.from;
  const first = fromTarget ? { id: relation.to, item: to } : { id: relation.from, item: from };
  const second = fromTarget ? { id: relation.from, item: from } : { id: relation.to, item: to };
  const verb = !def ? relation.role
    : (fromTarget ? inverseName(def) : def.name).toLowerCase();

  /** The stored link, for whatever it carries beyond its two ends. */
  const link = from?.links.find((l) => l.where === 'yaml'
    && l.role === relation.role && l.to === relation.to);

  /** Multiplicity is an association-end thing; a generalization or a
   *  dependency has nowhere to put one. One already stored keeps its fields
   *  even so: change a relation to a kind that cannot carry it and the check
   *  says so, which is no help if the only way to clear it has vanished. */
  const held = !!(link?.multiplicity?.source || link?.multiplicity?.target);
  const mults = (def ? hasMultiplicity(def) : false) || held;

  /** The other kinds of relation this artifact's model offers. A relation never
   *  leaves its artifact, so this is every relation declared on it. */
  const kinds = Object.values(workspace.schema.relations).filter((r) => from && r.on === from.artifact);

  /** Every change is a move: drop the old relation, make the new one. Order
   *  matters — unlinking first keeps a cardinality-one role from briefly
   *  holding two targets and failing its own check. */
  /** One edit in core: the relation moves, keeping its multiplicity where the
   *  new kind can hold one. */
  const moveTo = async (next: Relation) => {
    if (sameRelation(next, relation)) return;
    const was = { from: relation.from, role: relation.role, to: relation.to };
    await edit({ op: 'move-relation', was, now: next });
    onRetarget({ ...next, viewpoint: relation.viewpoint });
  };

  /** Either end may be any item of the artifact the relation is on, except
   *  the one at the other end — nothing relates to itself. */
  const ends = def ? workspace.items.filter((c) => c.artifact === def.on) : [];
  const sources = ends.filter((c) => c.id !== relation.to);
  const targets = ends.filter((c) => c.id !== relation.from);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer">
        <div className="head">
          {/* Always here: it leaves this relation, whether that means back to
              the item it was opened from or back to the diagram. */}
          <button className="iconbtn" title={onBack ? 'Back' : 'Close'}
            onClick={() => (onBack ? onBack() : onClose())}>
            <Icon name="left" size={15} />
          </button>
          <span style={{ display: 'flex', color: 'var(--sub)' }}>
            <Icon name={`notation-${def?.notation ?? 'association'}`} size={18} />
          </span>
          <span className="kind">Relation</span>
          <span className="spacer" />
          <button className="iconbtn danger" title="Delete this relation" disabled={gone}
            onClick={() => {
              void edit({ op: 'unlink', from: relation.from, role: relation.role, to: relation.to });
              onBack ? onBack() : onClose();
            }}><Icon name="trash" size={15} /></button>
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="body">
          {/* The relation reads as a sentence, and both ends of it are the way
              to the items — not a separate "open" button on one side only. */}
          <div className="rel-sentence">
            <button className="rel-end" onClick={() => onOpenItem(first.id)}
              title={first.item ? `Open ${first.item.id}` : undefined}>
              {first.item?.title ?? first.id}
            </button>
            <span className="rel-verb">{verb}</span>
            <button className="rel-end" onClick={() => onOpenItem(second.id)}
              title={second.item ? `Open ${second.item.id}` : undefined}>
              {second.item?.title ?? second.id}
            </button>
          </div>

          {gone && <div className="rel-gone">This relation no longer exists.</div>}

          <div className="field">
            <label>Source</label>
            <select value={relation.from} disabled={gone}
              onChange={(e) => void moveTo({ ...relation, from: e.target.value })}>
              {sources.map((c) => <option key={c.id} value={c.id}>{c.id} — {c.title}</option>)}
            </select>
            {mults && <Mult end="source" relation={relation} link={link} disabled={gone} edit={edit} />}
          </div>

          <div className="field">
            <label>Relation{def?.description && <Info text={def.description} />}</label>
            <select value={relation.role} disabled={gone}
              onChange={(e) => void moveTo({ ...relation, role: e.target.value })}>
              {kinds.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
          </div>

          <div className="field">
            <label>Target</label>
            <select value={relation.to} disabled={gone}
              onChange={(e) => void moveTo({ ...relation, to: e.target.value })}>
              {targets.map((c) => <option key={c.id} value={c.id}>{c.id} — {c.title}</option>)}
            </select>
            {mults && <Mult end="target" relation={relation} link={link} disabled={gone} edit={edit} />}
          </div>
        </div>
      </div>
    </>
  );
}

function Checks({ diagnostics }: { diagnostics: Diagnostic[] }) {
  return (
    <div className="checks">
      <div className="head">Checks</div>
      {diagnostics.map((d, i) => (
        <div key={i} className={`check ${d.severity}`}>
          <span className="sev">{d.severity}</span>
          <span className="at">{[d.module, d.line].filter(Boolean).join(':')}</span>
          <span>{d.message}</span>
        </div>
      ))}
    </div>
  );
}
