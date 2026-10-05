import { useLayoutEffect, useState, type RefObject } from 'react';
import type { Item, Workspace } from '../src/core/types.ts';
import { refOf, resolveRef, splitRefs } from '../src/core/refs.ts';
import { Icon } from './icons.tsx';

/** Prose read back with its references as links — `@stakeholder.skp` becomes
 *  the item it names. One that names nothing reads as it was written and is
 *  marked, so a tag that has gone is visible rather than silent. */
export function RefText({ text, workspace, onOpenItem }: {
  text: string; workspace: Workspace; onOpenItem: (id: string) => void;
}) {
  return (
    <>
      {splitRefs(text).map((piece, i) => {
        if ('text' in piece) return <span key={i}>{piece.text}</span>;
        const target = resolveRef(workspace.items, piece.ref);
        if (!target) return <span key={i} className="ref gone" title="Names nothing">{piece.raw}</span>;
        return (
          <button key={i} className="ref" title={`Open ${target.id} — ${target.title}`}
            onClick={(e) => { e.stopPropagation(); onOpenItem(target.id); }}>
            <Icon name={workspace.schema.artifacts[target.artifact]?.icon ?? 'item'} size={12} />
            {target.title}
          </button>
        );
      })}
    </>
  );
}

/** Typing `@` in a text box offers the items that can be named — the tagged
 *  ones — narrowing as the word is typed. Arrows move, Enter or Tab or a click
 *  writes the reference, Escape gives up on it.
 *
 *  Returned as handlers to spread over the box and a list to render beside it,
 *  so every place prose is written works the same way. */
export function useAtPicker({ workspace, area, value, setValue }: {
  workspace: Workspace;
  area: RefObject<HTMLTextAreaElement | null>;
  value: string;
  setValue: (text: string) => void;
}) {
  /** Where the @ being typed starts, and what has been typed after it. */
  const [picking, setPicking] = useState<{ at: number; query: string } | null>(null);
  const [chosen, setChosen] = useState(0);

  /** The @ word the caret is in, if any: from the last @ up to a space. */
  const findPicking = (text: string, caret: number) => {
    const before = text.slice(0, caret);
    const at = before.lastIndexOf('@');
    if (at < 0) return null;
    const word = before.slice(at + 1);
    if (/[\s@]/.test(word)) return null;
    // Once the reference is whole it is a reference, not a search.
    if (/^[a-z][a-z0-9_]*\.[A-Za-z0-9][A-Za-z0-9_]*$/.test(word)) return null;
    return { at, query: word };
  };

  const needle = (picking?.query ?? '').toLowerCase().replace(/\./g, ' ');
  // Only a tagged item can be named: the reference is its tag.
  const offers = picking
    ? workspace.items
      .filter((i) => i.tag)
      .filter((i) => !needle || `${i.artifact} ${i.tag} ${i.title}`.toLowerCase().includes(needle))
      .slice(0, 8)
    : [];

  useLayoutEffect(() => { setChosen(0); }, [picking?.query]);

  const put = (item: Item) => {
    const el = area.current!;
    const caret = el.selectionStart;
    const ref = refOf(item);
    setValue(`${value.slice(0, picking!.at)}${ref} ${value.slice(caret)}`);
    setPicking(null);
    requestAnimationFrame(() => {
      el.focus();
      const to = picking!.at + ref.length + 1;
      el.setSelectionRange(to, to);
    });
  };

  return {
    open: !!picking && offers.length > 0,
    /** Called with the box after it changes, to catch an @ being typed. */
    seek: (el: HTMLTextAreaElement) => setPicking(findPicking(el.value, el.selectionStart)),
    forget: () => setPicking(null),
    /** Returns true when the key was the picker's, so the box ignores it. */
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!picking || offers.length === 0) return false;
      if (e.key === 'ArrowDown') { e.preventDefault(); setChosen((n) => (n + 1) % offers.length); return true; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setChosen((n) => (n - 1 + offers.length) % offers.length); return true; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); put(offers[chosen]); return true; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicking(null); return true; }
      return false;
    },
    list: picking && offers.length > 0 ? (
      <div className="atlist">
        {offers.map((item, n) => (
          <button key={item.id} className={`atrow${n === chosen ? ' on' : ''}`}
            onMouseDown={(e) => { e.preventDefault(); put(item); }}
            onMouseEnter={() => setChosen(n)}>
            <Icon name={workspace.schema.artifacts[item.artifact]?.icon ?? 'item'} size={14} />
            <span className="atref">{item.artifact}.{item.tag}</span>
            <span className="attitle">{item.title}</span>
          </button>
        ))}
      </div>
    ) : null,
  };
}
