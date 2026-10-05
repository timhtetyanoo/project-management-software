import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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

/** The icon of each artifact as markup, for chips made outside React. */
const iconMarkup = new Map<string, string>();
function iconHtml(name: string): string {
  if (!iconMarkup.has(name)) iconMarkup.set(name, renderToStaticMarkup(<Icon name={name} size={12} />));
  return iconMarkup.get(name)!;
}

/** A reference as it sits in a box being written: the item's title in a chip,
 *  one piece that the caret steps over and Backspace takes whole. The reference
 *  itself rides along on the chip, and is what the box gives back. */
function chip(item: Item, workspace: Workspace): HTMLElement {
  const el = document.createElement('span');
  el.className = 'ref';
  el.contentEditable = 'false';
  el.dataset.ref = refOf(item);
  el.title = `${item.id} — ${item.title}`;
  el.innerHTML = iconHtml(workspace.schema.artifacts[item.artifact]?.icon ?? 'item');
  el.append(item.title);
  return el;
}

/** The box's contents for some prose: text as text, each reference as a chip.
 *  One that names nothing stays as written, so it can be seen and mended. */
function nodesFor(text: string, workspace: Workspace): Node[] {
  return splitRefs(text).map((piece) => {
    if ('text' in piece) return document.createTextNode(piece.text);
    const target = resolveRef(workspace.items, piece.ref);
    return target ? chip(target, workspace) : document.createTextNode(piece.raw);
  });
}

/** The prose a box holds: its text, with every chip read back as the
 *  reference it stands for. Line breaks may arrive as text, as <br> or as a
 *  block, depending on how they were typed; all read as one newline. */
function textOf(box: HTMLElement): string {
  let out = '';
  const walk = (node: Node) => {
    node.childNodes.forEach((child, i) => {
      if (child.nodeType === Node.TEXT_NODE) { out += (child as Text).data; return; }
      if (!(child instanceof HTMLElement)) return;
      if (child.dataset.ref) { out += child.dataset.ref; return; }
      if (child.tagName === 'BR') {
        // The browser keeps a <br> at the very end so an empty last line has
        // height; it is not a line of its own.
        if (!(node === box && i === node.childNodes.length - 1)) out += '\n';
        return;
      }
      const block = child.tagName === 'DIV' || child.tagName === 'P';
      if (block && out && !out.endsWith('\n')) out += '\n';
      walk(child);
    });
  };
  walk(box);
  return out;
}

/** A text box that names other items the way a chat does: typing `@` lists
 *  the items that can be named, by name, narrowing as the word is typed; Enter,
 *  Tab or a click puts the item in as a chip with its title. What the box gives
 *  back is the prose as the file holds it, with `@artifact.tag` in place of
 *  each chip — the reference is never shown while writing.
 *
 *  `onKeyDown` sees a key only when the list has not taken it; a handler that
 *  calls preventDefault keeps it from the box. */
export const MentionBox = forwardRef<HTMLDivElement, {
  value: string;
  onChange: (text: string) => void;
  workspace: Workspace;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBlur?: () => void;
}>(function MentionBox({ value, onChange, workspace, placeholder, autoFocus, className, onKeyDown, onBlur }, ref) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current!);
  /** What the box last showed or gave back. A value that matches it is the
   *  box's own echo and leaves the contents, and so the caret, alone. */
  const shown = useRef<string | null>(null);
  /** The @ word being typed: the text node it is in, where the @ sits, and
   *  what follows it. */
  const [picking, setPicking] = useState<{ node: Text; at: number; caret: number; query: string } | null>(null);
  const [chosen, setChosen] = useState(0);

  useLayoutEffect(() => {
    if (!box.current || value === shown.current) return;
    box.current.replaceChildren(...nodesFor(value, workspace));
    shown.current = value;
  }, [value, workspace]);

  useLayoutEffect(() => {
    if (!autoFocus || !box.current) return;
    box.current.focus();
    // The caret goes after what is there rather than before it.
    const range = document.createRange();
    range.selectNodeContents(box.current);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [autoFocus]);

  const emit = () => {
    const text = textOf(box.current!);
    shown.current = text;
    onChange(text);
  };

  /** The @ word the caret is in, if any: from the last @ up to a space. */
  const seek = () => {
    const sel = window.getSelection();
    const node = sel?.anchorNode;
    if (!sel?.isCollapsed || !(node instanceof Text) || !box.current?.contains(node)) { setPicking(null); return; }
    const before = node.data.slice(0, sel.anchorOffset);
    const at = before.lastIndexOf('@');
    const word = before.slice(at + 1);
    if (at < 0 || /[\s@]/.test(word)) { setPicking(null); return; }
    setPicking({ node, at, caret: sel.anchorOffset, query: word });
  };

  const needle = (picking?.query ?? '').toLowerCase();
  // Only a tagged item can be named: the reference is its tag.
  const offers = picking
    ? workspace.items
      .filter((i) => i.tag)
      .filter((i) => {
        if (!needle) return true;
        const kind = workspace.schema.artifacts[i.artifact]?.name ?? i.artifact;
        return `${i.title} ${i.tag} ${kind}`.toLowerCase().includes(needle);
      })
      .slice(0, 8)
    : [];

  useLayoutEffect(() => { setChosen(0); }, [picking?.query]);

  const put = (item: Item) => {
    const { node, at, caret } = picking!;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, Math.min(caret, node.length));
    range.deleteContents();
    const space = document.createTextNode(' ');
    range.insertNode(space);
    range.insertNode(chip(item, workspace));
    range.setStart(space, 1);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    setPicking(null);
    emit();
  };

  const open = !!picking && offers.length > 0;

  return (
    <div className="mention-wrap">
      <div ref={box} className={`mention${value ? '' : ' empty'}${className ? ` ${className}` : ''}`}
        contentEditable="plaintext-only" suppressContentEditableWarning
        role="textbox" aria-multiline="true" data-placeholder={placeholder}
        onInput={() => { emit(); seek(); }}
        onKeyUp={(e) => { if (e.key.startsWith('Arrow') && !open) seek(); }}
        onClick={seek}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setChosen((n) => (n + 1) % offers.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setChosen((n) => (n - 1 + offers.length) % offers.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); put(offers[chosen]); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicking(null); return; }
          }
          onKeyDown?.(e);
        }}
        onBlur={() => {
          // Losing the box to the list is not leaving it.
          setTimeout(() => {
            if (box.current && document.activeElement === box.current) return;
            setPicking(null);
            onBlur?.();
          }, 120);
        }} />
      {open && (
        <div className="atlist" role="listbox">
          {offers.map((item, n) => (
            <button key={item.id} className={`atrow${n === chosen ? ' on' : ''}`} role="option" aria-selected={n === chosen}
              onMouseDown={(e) => { e.preventDefault(); put(item); }}
              onMouseEnter={() => setChosen(n)}>
              <Icon name={workspace.schema.artifacts[item.artifact]?.icon ?? 'item'} size={14} />
              <span className="attitle">{item.title}</span>
              <span className="atkind">{workspace.schema.artifacts[item.artifact]?.name ?? item.artifact}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
