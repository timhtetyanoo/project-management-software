import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item, Project } from '../src/core/types.ts';
import { chainOf, coveredBy, downstream, traceEdges, traceGraph, type TraceEdge } from '../src/core/trace.ts';
import { APP_KEY } from '../src/core/app.ts';
import { Icon } from './icons.tsx';
import { Badge } from './badges.tsx';
import { problemsByItem } from './Table.tsx';

/** What is shown is a per-viewer convenience, like a table's sort: kept in the
 *  browser, never in a file. Guarded, since storage can be blocked. */
const PREFS_KEY = `${APP_KEY}.trace`;
interface Prefs { columns?: string[]; scope?: string | null }
function loadPrefs(): Prefs {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs; } catch { return {}; }
}
function savePrefs(p: Prefs): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* not essential */ }
}

interface Path extends TraceEdge { d: string }

/** The traceability view: the chain the definitions declare, one column per
 *  artifact, upstream on the left, with a line for every trace link.
 *
 *  Hover a card to light up its chain; click it to focus, and the columns
 *  narrow to that chain until Full view. The chain can be scoped to one item
 *  of the scope artifact — one stakeholder and all that flows from them — and
 *  columns can be hidden, in which case the lines bridge them, dotted. */
export function Traceability({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  const { columns: allColumns, scope: scopeArtifact } = project.schema.traceability;
  const artifacts = project.schema.artifacts;
  const graph = useMemo(() => traceGraph(project), [project]);
  const problems = useMemo(() => problemsByItem(project.diagnostics), [project.diagnostics]);

  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (next: Prefs) => { setPrefsState(next); savePrefs(next); };
  const shownColumns = allColumns.filter((c) => (prefs.columns ?? allColumns).includes(c));
  const shown = useMemo(() => new Set(shownColumns), [shownColumns.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const scopeItems = project.items.filter((i) => i.artifact === scopeArtifact);
  // A remembered scope whose item has since been deleted scopes nothing.
  const scopeId = prefs.scope && graph.byId.has(prefs.scope) ? prefs.scope : null;
  const scope = scopeId ? downstream(graph, scopeId) : null;

  const [hover, setHover] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const focused = focusId && graph.byId.has(focusId) ? focusId : null;
  const chain = focused ? chainOf(graph, focused) : hover ? chainOf(graph, hover) : null;

  const visible = (id: string) => (!focused || chain!.has(id)) && (!scope || scope.has(id));
  const itemsOf = (artifact: string) => project.items.filter((i) => i.artifact === artifact && visible(i.id));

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
  }, [measure, focused, scopeId, shown, project]);

  const toggle = (artifact: string) => {
    const next = shown.has(artifact) ? shownColumns.filter((c) => c !== artifact) : [...shownColumns, artifact];
    if (next.length === 0) return; // never collapse to nothing
    setPrefs({ ...prefs, columns: allColumns.filter((c) => next.includes(c)) });
    setFocusId(null);
  };

  /** A card's flag: its own problems first, then a gap in coverage — nothing
   *  from the next column traces to it. */
  const warningOf = (item: Item): string | null => {
    const own = problems.get(item.id);
    if (own?.length) return own[0].message;
    const next = allColumns[allColumns.indexOf(item.artifact) + 1];
    if (next && !coveredBy(graph, item.id, next)) return `Not covered by any ${artifacts[next].name.toLowerCase()}`;
    return null;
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
              {scopeItems.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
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
            {allColumns.map((c) => (
              <button key={c} className={`trace-chip${shown.has(c) ? ' on' : ''}`} onClick={() => toggle(c)}>
                <Icon name={artifacts[c].icon} size={13} /> {artifacts[c].plural}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="trace-grid" ref={gridRef} style={{ gridTemplateColumns: `repeat(${shownColumns.length}, minmax(0, 1fr))` }}>
        <svg className="trace-lines">
          {paths.map((p) => {
            const lit = chain != null && chain.has(p.from) && chain.has(p.to);
            return (
              <path key={`${p.from}|${p.to}`} d={p.d}
                className={`trace-line${lit ? ' lit' : ''}${p.indirect ? ' indirect' : ''}${chain && !lit ? ' faded' : ''}`} />
            );
          })}
        </svg>

        {shownColumns.map((c) => {
          const list = itemsOf(c);
          return (
            <div className="trace-col" key={c}>
              <div className="trace-col-head">
                <Icon name={artifacts[c].icon} size={15} />
                <span>{artifacts[c].plural}</span>
                <span className="n">{list.length}</span>
              </div>
              {list.map((item) => {
                const warn = warningOf(item);
                const isFocus = item.id === focused;
                return (
                  <div key={item.id}
                    ref={(el) => { if (el) cards.current.set(item.id, el); else cards.current.delete(item.id); }}
                    className={`trace-card${isFocus ? ' focus' : ''}${!focused && chain?.has(item.id) ? ' lit' : ''}${!focused && chain && !chain.has(item.id) ? ' dim' : ''}`}
                    onMouseEnter={focused ? undefined : () => setHover(item.id)}
                    onMouseLeave={focused ? undefined : () => setHover(null)}
                    onClick={() => { setHover(null); setFocusId(item.id); }}>
                    <div className="trace-card-head">
                      <span className="id">{item.id}</span>
                      {warn && <span className="warn" title={warn}><Icon name="warn" size={13} /></span>}
                      <span className="spacer" />
                      {Object.entries(artifacts[c].attributes)
                        .filter(([, def]) => def.type === 'enum')
                        .map(([name, def]) => {
                          const v = String(item.attributes[name] ?? def.default ?? '');
                          return v ? <Badge key={name} value={v} /> : null;
                        })}
                    </div>
                    <div className="trace-card-title">{item.title}</div>
                    {isFocus && (
                      <>
                        {item.description && <div className="trace-card-body">{item.description}</div>}
                        {warn && <div className="trace-card-warn"><Icon name="warn" size={12} /> {warn}</div>}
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
    </div>
  );
}
