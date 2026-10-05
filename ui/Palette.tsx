import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Item, Workspace } from '../src/core/types.ts';
import { summaryOf } from '../src/core/sections.ts';
import { plainRefs } from '../src/core/refs.ts';
import { Icon } from './icons.tsx';

/** Somewhere to go: an item, or a page of the app. */
export type Jump =
  | { item: Item }
  | { page: 'trace' | 'help' }
  | { artifact: string; kind?: string };

interface Row {
  key: string;
  icon: string;
  /** What it is called. */
  name: string;
  /** The id, or the artifact it belongs to. */
  mark?: string;
  /** A line of context, where there is one. */
  hint?: string;
  jump: Jump;
  score: number;
}

/** How well a row answers what was typed: an id typed in full first, then a
 *  word started, then a word contained. Below zero it is not shown. */
function score(needle: string, id: string, name: string, extra: string): number {
  if (!needle) return 0;
  const [lid, lname, lextra] = [id.toLowerCase(), name.toLowerCase(), extra.toLowerCase()];
  if (lid === needle) return 100;
  if (lid.startsWith(needle)) return 80;
  if (lname.startsWith(needle)) return 60;
  if (lname.includes(needle)) return 40;
  if (lextra.includes(needle)) return 20;
  return -1;
}

/** Jump to anything: every item by id, tag or title, and every page, from one
 *  box. Opened with ⌘K — the shortcut people already try — and worked with the
 *  keyboard alone: type, arrow, Enter. */
export function Palette({ workspace, onJump, onClose }: {
  workspace: Workspace; onJump: (jump: Jump) => void; onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const needle = search.trim().toLowerCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const pages: Row[] = [
    ...Object.values(workspace.schema.artifacts).flatMap((def): Row[] => (
      def.kinds?.length
        ? def.kinds.map((kind) => ({
          key: `go:${def.key}:${kind.key}`,
          icon: def.icon,
          name: kind.plural,
          mark: kind.label,
          hint: def.plural,
          jump: { artifact: def.key, kind: kind.key },
          score: score(needle, kind.label, kind.plural, `${def.plural} ${kind.name}`),
        }))
        : [{
          key: `go:${def.key}`,
          icon: def.icon,
          name: def.plural,
          mark: def.label,
          jump: { artifact: def.key },
          score: score(needle, def.label, def.plural, def.name),
        }]
    )),
    { key: 'go:trace', icon: 'trace', name: 'Traceability', jump: { page: 'trace' }, score: score(needle, '', 'Traceability', 'chain coverage gaps') },
    { key: 'go:help', icon: 'book', name: 'Help', jump: { page: 'help' }, score: score(needle, '', 'Help', 'how to guide tutorial') },
  ];

  const items: Row[] = workspace.items.map((item) => {
    const def = workspace.schema.artifacts[item.artifact];
    return {
      key: item.id,
      icon: def?.icon ?? 'item',
      name: item.title,
      mark: item.id,
      hint: item.tag || plainRefs(summaryOf(item.description, def), workspace.items).replace(/\s+/g, ' ').trim(),
      jump: { item },
      score: score(needle, item.id, item.title, `${item.tag} ${def?.name ?? ''} ${item.description}`),
    };
  });

  const shown = [
    ...pages.filter((r) => r.score >= 0),
    ...items.filter((r) => r.score >= 0),
  ].sort((a, b) => b.score - a.score).slice(0, needle ? 14 : 10);

  useLayoutEffect(() => { setChosen(0); }, [needle]);
  useLayoutEffect(() => {
    list.current?.querySelector('.cmdk-row.on')?.scrollIntoView({ block: 'nearest' });
  }, [chosen]);

  const take = (row?: Row) => { if (row) { onJump(row.jump); onClose(); } };

  return (
    <>
      <div className="scrim over" onClick={onClose} />
      <div className="cmdk">
        <div className="cmdk-search">
          <Icon name="search" size={16} />
          <input autoFocus value={search} placeholder="Go to an item or a page…"
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setChosen((n) => (n + 1) % Math.max(shown.length, 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setChosen((n) => (n - 1 + shown.length) % Math.max(shown.length, 1)); }
              if (e.key === 'Enter') { e.preventDefault(); take(shown[chosen]); }
            }} />
        </div>
        <div className="cmdk-list" ref={list}>
          {shown.map((row, n) => (
            <button key={row.key} className={`cmdk-row${n === chosen ? ' on' : ''}`}
              onMouseEnter={() => setChosen(n)} onClick={() => take(row)}>
              <span className="cmdk-icon"><Icon name={row.icon} size={15} /></span>
              {row.mark && <span className="cmdk-mark">{row.mark}</span>}
              <span className="cmdk-name">{row.name}</span>
              {row.hint && <span className="cmdk-hint">{row.hint}</span>}
            </button>
          ))}
          {shown.length === 0 && <div className="cmdk-none">Nothing matches “{search.trim()}”.</div>}
        </div>
      </div>
    </>
  );
}
