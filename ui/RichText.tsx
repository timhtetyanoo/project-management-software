import { useLayoutEffect, useRef, useState } from 'react';
import type { Project } from '../src/core/types.ts';
import { RefText, useAtPicker } from './atpicker.tsx';

/** Prose that can name other items — `@stakeholder.skp` — written with an @
 *  picker and read as links.
 *
 *  Read, the references are buttons into the items they name. Clicking the
 *  text opens it for editing, where typing `@` offers the items to name;
 *  leaving it writes, and Escape gives up on the change. */
export function RichText({ value, project, onSave, onOpenItem, placeholder, compact, autoFocus }: {
  value: string;
  project: Project;
  onSave: (text: string) => void;
  onOpenItem: (id: string) => void;
  placeholder?: string;
  /** A line in a list rather than a field of its own. */
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const [editing, setEditing] = useState(!!autoFocus);
  const [text, setText] = useState(value);
  const area = useRef<HTMLTextAreaElement>(null);
  /** Set when Escape leaves the box, so the blur behind it writes nothing. */
  const dropped = useRef(false);
  const at = useAtPicker({ project, area, value: text, setValue: setText });

  const open = () => { setText(value); dropped.current = false; setEditing(true); };
  const close = () => { at.forget(); setEditing(false); };

  // Opening puts the caret after the text rather than before it.
  useLayoutEffect(() => {
    if (!editing || !area.current) return;
    const end = area.current.value.length;
    area.current.setSelectionRange(end, end);
  }, [editing]);

  if (!editing) {
    return (
      <div className={`richtext${compact ? ' compact' : ''}`} onClick={open} onFocus={open}
        role="textbox" tabIndex={0} title="Click to edit">
        {value.trim()
          ? <RefText text={value} project={project} onOpenItem={onOpenItem} />
          : <span className="richtext-empty">{placeholder ?? 'Nothing yet'}</span>}
      </div>
    );
  }

  return (
    <div className={`richtext-edit${compact ? ' compact' : ''}`}>
      <textarea ref={area} value={text} autoFocus placeholder={placeholder}
        rows={compact ? 1 : undefined}
        onChange={(e) => { setText(e.target.value); at.seek(e.target); }}
        onKeyDown={(e) => {
          if (at.onKeyDown(e)) return;
          if (e.key === 'Escape') { e.stopPropagation(); dropped.current = true; close(); }
          // One line to a log entry: Enter finishes it rather than growing it.
          if (e.key === 'Enter' && compact) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
        }}
        onBlur={() => {
          // Losing the box to the picker is not leaving the field.
          setTimeout(() => {
            if (area.current && document.activeElement === area.current) return;
            if (!dropped.current && text.trim() !== value.trim()) onSave(text);
            close();
          }, 120);
        }} />
      {at.list}
      {!compact && <div className="hint richtext-hint">Type @ to name another item</div>}
    </div>
  );
}
