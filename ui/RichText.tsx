import { useLayoutEffect, useRef, useState } from 'react';
import type { Item, Project } from '../src/core/types.ts';
import { refOf, resolveRef, splitRefs } from '../src/core/refs.ts';
import { Icon } from './icons.tsx';

/** Prose that can name other items — `@stakeholder.skp` — written with an @
 *  picker and read as links.
 *
 *  Read, the references are buttons into the items they name; one that names
 *  nothing reads as what was written, marked as unresolved. Clicking the text
 *  opens it for editing, where typing `@` offers the items to name, filtered
 *  as the words after it are typed. Prototyped here on the description; if it
 *  reads well it belongs wherever prose is written. */
export function RichText({ value, project, onSave, onOpenItem, placeholder }: {
  value: string;
  project: Project;
  onSave: (text: string) => void;
  onOpenItem: (id: string) => void;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const area = useRef<HTMLTextAreaElement>(null);
  /** Where the @ being typed starts, and what has been typed after it. */
  const [picking, setPicking] = useState<{ at: number; query: string } | null>(null);
  const [chosen, setChosen] = useState(0);
  /** Set when Escape leaves the box, so the blur behind it writes nothing. */
  const dropped = useRef(false);

  const open = () => { setText(value); dropped.current = false; setEditing(true); };

  // Opening puts the caret after the text rather than before it.
  useLayoutEffect(() => {
    if (!editing || !area.current) return;
    const end = area.current.value.length;
    area.current.setSelectionRange(end, end);
  }, [editing]);
  const close = () => { setPicking(null); setEditing(false); };

  /** The @ word the cursor is in, if any: from the last @ back to a space. */
  const findPicking = (t: string, caret: number) => {
    const before = t.slice(0, caret);
    const at = before.lastIndexOf('@');
    if (at < 0) return null;
    const word = before.slice(at + 1);
    if (/[\s@]/.test(word)) return null;
    // Once the reference is whole, it is a reference, not a search.
    if (/^[a-z][a-z0-9_]*\.[A-Za-z0-9][A-Za-z0-9_]*$/.test(word)) return null;
    return { at, query: word };
  };

  /** What the @ could name: anything tagged, its artifact and title searched. */
  const needle = (picking?.query ?? '').toLowerCase().replace(/[.]/g, ' ');
  const offers = picking
    ? project.items
      .filter((i) => i.tag)
      .filter((i) => !needle || `${i.artifact} ${i.tag} ${i.title}`.toLowerCase().includes(needle))
      .slice(0, 8)
    : [];

  useLayoutEffect(() => { setChosen(0); }, [picking?.query]);

  const put = (item: Item) => {
    const el = area.current!;
    const caret = el.selectionStart;
    const next = `${text.slice(0, picking!.at)}${refOf(item)} ${text.slice(caret)}`;
    setText(next);
    setPicking(null);
    requestAnimationFrame(() => {
      el.focus();
      const to = picking!.at + refOf(item).length + 1;
      el.setSelectionRange(to, to);
    });
  };

  if (!editing) {
    return (
      <div className="richtext" onClick={open} role="textbox" tabIndex={0}
        onFocus={open} title="Click to edit">
        {value.trim() ? splitRefs(value).map((piece, i) => {
          if ('text' in piece) return <span key={i}>{piece.text}</span>;
          const target = resolveRef(project.items, piece.ref);
          if (!target) return <span key={i} className="ref gone" title="Names nothing">{piece.raw}</span>;
          return (
            <button key={i} className="ref" title={`Open ${target.id} — ${target.title}`}
              onClick={(e) => { e.stopPropagation(); onOpenItem(target.id); }}>
              <Icon name={project.schema.artifacts[target.artifact]?.icon ?? 'item'} size={12} />
              {target.title}
            </button>
          );
        }) : <span className="richtext-empty">{placeholder ?? 'Nothing yet'}</span>}
      </div>
    );
  }

  return (
    <div className="richtext-edit">
      <textarea ref={area} value={text} autoFocus placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setPicking(findPicking(e.target.value, e.target.selectionStart));
        }}
        onKeyDown={(e) => {
          if (!picking || offers.length === 0) {
            if (e.key === 'Escape') { e.stopPropagation(); dropped.current = true; close(); }
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); setChosen((n) => (n + 1) % offers.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setChosen((n) => (n - 1 + offers.length) % offers.length); }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); put(offers[chosen]); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicking(null); }
        }}
        onBlur={() => {
          // Losing the box to the picker is not leaving the field.
          setTimeout(() => {
            if (area.current && document.activeElement === area.current) return;
            if (!dropped.current && text.trim() !== value.trim()) onSave(text);
            close();
          }, 120);
        }} />
      {picking && offers.length > 0 && (
        <div className="atlist">
          {offers.map((item, n) => (
            <button key={item.id} className={`atrow${n === chosen ? ' on' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); put(item); }}
              onMouseEnter={() => setChosen(n)}>
              <Icon name={project.schema.artifacts[item.artifact]?.icon ?? 'item'} size={14} />
              <span className="atref">{item.artifact}.{item.tag}</span>
              <span className="attitle">{item.title}</span>
            </button>
          ))}
        </div>
      )}
      <div className="hint richtext-hint">Type @ to name another item</div>
    </div>
  );
}
