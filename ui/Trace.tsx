import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item, Workspace } from '../src/core/types.ts';
import { chainOf, coverageGaps, downstream, traceEdges, traceGraph, traceLayout, type TraceEdge } from '../src/core/trace.ts';
import { APP_KEY } from '../src/core/app.ts';
import { Icon } from './icons.tsx';
import { Badge } from './badges.tsx';
import { problemsByItem } from './Table.tsx';
import { summaryOf } from '../src/core/sections.ts';
import { plainRefs } from '../src/core/refs.ts';
import { applies, attributeValue, derivedFrom, isStarred, starName } from '../src/core/types.ts';

/** What is shown is a per-viewer convenience, like a table's sort: kept in the
 *  browser, never in a file. Guarded, since storage can be blocked. */
const PREFS_KEY = `${APP_KEY}.trace`;
/** `hidden` lists what is switched off rather than what is on, so an
 *  artifact added to the tool later shows up rather than starting hidden. */
interface Prefs { hidden?: string[]; scope?: string | null }
function loadPrefs(): Prefs {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs; } catch { return {}; }
}
function savePrefs(p: Prefs): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* not essential */ }
}

interface Path extends TraceEdge { d: string }

/** The traceability view: the chain the trace links make, upstream on the
 *  left, with a line for every link. Each artifact sits one column right of
 *  what it traces to, so the chain can branch — artifacts equally far along
 *  share a column, stacked as groups.
 *
 *  Hover a card to light up its chain; click it to focus, and the columns
 *  narrow to that chain until Full view. The chain can be scoped to one item
 *  of the scope artifact — one stakeholder and all that flows from them — and
 *  columns can be hidden, in which case the lines bridge them, dotted. */
export function Traceability({ workspace, onOpen }: { workspace: Workspace; onOpen: (id: string) => void }) {
  const scopeArtifact = workspace.schema.traceability.scope;
  const artifacts = workspace.schema.artifacts;
  const layout = useMemo(() => traceLayout(workspace.schema), [workspace.schema]);
  const inChain = layout.flat();
  const graph = useMemo(() => traceGraph(workspace), [workspace]);
  const problems = useMemo(() => problemsByItem(workspace.diagnostics), [workspace.diagnostics]);
  // A card prints plain text, so a reference reads as the title it names.
  const summary = (item: Item) => plainRefs(summaryOf(item.description, artifacts[item.artifact]), workspace.items);

  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (next: Prefs) => { setPrefsState(next); savePrefs(next); };
  const hidden = new Set(prefs.hidden ?? []);
  const shownArtifacts = inChain.filter((a) => !hidden.has(a));
  const shown = useMemo(() => new Set(shownArtifacts), [shownArtifacts.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Columns as drawn: hidden artifacts drop out, and a column left empty goes. */
  const columns = layout.map((col) => col.filter((a) => shown.has(a))).filter((col) => col.length > 0);

  // Key ones first, so the stakeholders the project turns on are the first
  // offered; the rest keep their order.
  const scopeItems = workspace.items.filter((i) => i.artifact === scopeArtifact)
    .sort((a, b) => Number(isStarred(b, artifacts[scopeArtifact])) - Number(isStarred(a, artifacts[scopeArtifact])));
  // A remembered scope whose item has since been deleted scopes nothing.
  const scopeId = prefs.scope && graph.byId.has(prefs.scope) ? prefs.scope : null;
  const scope = scopeId ? downstream(graph, scopeId) : null;

  const [hover, setHover] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const focused = focusId && graph.byId.has(focusId) ? focusId : null;
  const chain = focused ? chainOf(graph, focused) : hover ? chainOf(graph, hover) : null;

  const visible = (id: string) => (!focused || chain!.has(id)) && (!scope || scope.has(id));
  const itemsOf = (artifact: string) => workspace.items.filter((i) => i.artifact === artifact && visible(i.id));

  const edges = useMemo(() => traceEdges(graph, shown), [graph, shown]);
  const [paths, setPaths] = useState<Path[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLDivElement>());

  // Lines are drawn between the cards as they actually sit, so they are
  // measured after layout and again whenever it moves.
  const measure = useCallback(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const g = grid.getBoundingClientRect();
    const next: Path[] = [];
    for (const e of edges) {
      const a = cards.current.get(e.from)?.getBoundingClientRect();
      const b = cards.current.get(e.to)?.getBoundingClientRect();
      if (!a || !b) continue;
      const x1 = a.right - g.left;
      const y1 = a.top - g.top + a.height / 2;
      const x2 = b.left - g.left;
      const y2 = b.top - g.top + b.height / 2;
      const dx = (x2 - x1) / 2;
      next.push({ ...e, d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` });
    }
    setPaths(next);
  }, [edges]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (gridRef.current) ro.observe(gridRef.current);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [measure, focused, scopeId, shown, workspace]);

  const toggle = (artifact: string) => {
    if (shown.has(artifact) && shown.size === 1) return; // never collapse to nothing
    const next = shown.has(artifact) ? [...hidden, artifact] : [...hidden].filter((a) => a !== artifact);
    setPrefs({ ...prefs, hidden: next });
    setFocusId(null);
  };

  /** What is wrong with the item itself — a missing field, a link pointing at
   *  nothing. Said with the same flag as everywhere else in the app. */
  const problemOf = (item: Item): string | null => problems.get(item.id)?.[0]?.message ?? null;

  /** A gap in coverage: nothing traces to it from an artifact whose link says
   *  something should — a need no requirement meets, a concern no decision
   *  addresses. Not a mistake in the file, so the card is marked rather than
   *  flagged: the edge goes red and the reason is on it. */
  const gapOf = (item: Item): string | null => {
    const gap = coverageGaps(workspace, graph, item)[0];
    return gap ? `Not covered by any ${artifacts[gap].name.toLowerCase()}` : null;
  };

  return (
    <div className="trace">
      <div className="trace-bar">
        <p>
          {focused ? (
            <>Focused on <strong>{focused}</strong>: the columns show only its trace chain. Click another card to move the focus, or go back to the full view.</>
          ) : (
            <>Hover a card to see its trace chain. Click a card to focus on it.</>
          )}
        </p>
        <span className="spacer" />
        {scopeItems.length > 0 && (
          <label className="trace-scope">
            <span>{artifacts[scopeArtifact].name}</span>
            <select value={scopeId ?? ''} onChange={(e) => { setPrefs({ ...prefs, scope: e.target.value || null }); setFocusId(null); }}>
              <option value="">All {artifacts[scopeArtifact].plural.toLowerCase()}</option>
              {scopeItems.map((i) => (
                <option key={i.id} value={i.id}>{isStarred(i, artifacts[scopeArtifact]) ? `★ ${i.title}` : i.title}</option>
              ))}
            </select>
          </label>
        )}
        {focused ? (
          <button className="chip" onClick={() => setFocusId(null)}>
            <Icon name="close" size={13} /> Full view
          </button>
        ) : (
          <div className="trace-show">
            <span>Show</span>
            {inChain.map((c) => (
              <button key={c} className={`trace-chip${shown.has(c) ? ' on' : ''}`} onClick={() => toggle(c)}>
                <Icon name={artifacts[c].icon} size={13} /> {artifacts[c].plural}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="trace-grid" ref={gridRef} style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(205px, 1fr))` }}>
        <svg className="trace-lines">
          {paths.map((p) => {
            const lit = chain != null && chain.has(p.from) && chain.has(p.to);
            return (
              <path key={`${p.from}|${p.to}`} d={p.d}
                className={`trace-line${lit ? ' lit' : ''}${p.indirect ? ' indirect' : ''}${chain && !lit ? ' faded' : ''}`} />
            );
          })}
        </svg>

        {columns.map((col) => (
          <div className="trace-col" key={col.join('|')}>
            {col.map((c) => {
              const list = itemsOf(c);
              return (
                <div className="trace-group" key={c}>
                  <div className="trace-col-head">
                    <Icon name={artifacts[c].icon} size={15} />
                    <span>{artifacts[c].plural}</span>
                    <span className="n">{list.length}</span>
                  </div>
                  {list.map((item) => {
                    const problem = problemOf(item);
                    const gap = gapOf(item);
                    const isFocus = item.id === focused;
                    return (
                      <div key={item.id}
                        ref={(el) => { if (el) cards.current.set(item.id, el); else cards.current.delete(item.id); }}
                        title={gap ?? undefined}
                        className={`trace-card${gap ? ' gap' : ''}${isFocus ? ' focus' : ''}${!focused && chain?.has(item.id) ? ' lit' : ''}${!focused && chain && !chain.has(item.id) ? ' dim' : ''}`}
                        onMouseEnter={focused ? undefined : () => setHover(item.id)}
                        onMouseLeave={focused ? undefined : () => setHover(null)}
                        onClick={() => { setHover(null); setFocusId(item.id); }}>
                        <div className="trace-card-head">
                          <span className="id">{item.id}</span>
                          {problem && <span className="warn" title={problem}><Icon name="warn" size={13} /></span>}
                          <span className="spacer" />
                          {Object.entries(artifacts[c].attributes)
                            // What an attribute is worked out from is shown by
                            // what it works out to: priority, not cost and risk.
                            .filter(([name, def]) => def.type === 'enum' && !def.hidden && def.onCards !== false
                              && applies(def, item.kind)
                              && !Object.values(artifacts[c].attributes).some((d) => derivedFrom(d).includes(name)))
                            .map(([name]) => {
                              const v = String(attributeValue(item.attributes, name, artifacts[c]) ?? '');
                              return v ? <Badge key={name} value={v} /> : null;
                            })}
                        </div>
                        <div className="trace-card-title">
                          {isStarred(item, artifacts[c]) && <span className="star" title={starName(artifacts[c])}><Icon name="star" size={12} /></span>}
                          {item.title}
                        </div>
                        {isFocus && (
                          <>
                            {summary(item) && <div className="trace-card-body">{summary(item)}</div>}
                            {problem && <div className="trace-card-warn"><Icon name="warn" size={12} /> {problem}</div>}
                            {gap && <div className="trace-card-gap">{gap}</div>}
                            <button className="trace-open" onClick={(e) => { e.stopPropagation(); onOpen(item.id); }}>
                              Open {item.id} <Icon name="right" size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
