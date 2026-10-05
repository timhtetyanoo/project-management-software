import { useRef, useState } from 'react';
import type { Workspace } from '../src/core/types.ts';
import { MentionBox, RefText } from './atpicker.tsx';

/** Prose that can name other items — `@stakeholder.skp` — written with an @
 *  picker and read as links.
 *
 *  Read, the references are buttons into the items they name. Clicking the
 *  text opens it for editing, where typing `@` offers the items to name and
 *  puts each in as a chip; leaving it writes, and Escape gives up on the
 *  change. */
export function RichText({ value, workspace, onSave, onOpenItem, placeholder, compact, autoFocus }: {
  value: string;
  workspace: Workspace;
  onSave: (text: string) => void;
  onOpenItem: (id: string) => void;
  placeholder?: string;
  /** A line in a list rather than a field of its own. */
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const [editing, setEditing] = useState(!!autoFocus);
  const [text, setText] = useState(value);
  /** Set when Escape leaves the box, so the blur behind it writes nothing. */
  const dropped = useRef(false);

  const open = () => { setText(value); dropped.current = false; setEditing(true); };

  if (!editing) {
    return (
      <div className={`richtext${compact ? ' compact' : ''}`}
        // A press on a reference belongs to the reference, never to the box.
        // Both guards matter: focus bubbles, so a reference taking it would
        // swap the box for the editor between the press and the release and
        // the reference would never be clicked; and a press that slides a
        // pixel off the reference fires no click on it at all, which would
        // otherwise open the editor instead of doing nothing.
        onClick={(e) => { if (!(e.target as HTMLElement).closest('.ref')) open(); }}
        onFocus={(e) => { if (e.target === e.currentTarget) open(); }}
        role="textbox" tabIndex={0} title="Click to edit">
        {value.trim() && <RefText text={value} workspace={workspace} onOpenItem={onOpenItem} />}
      </div>
    );
  }

  return (
    <div className={`richtext-edit${compact ? ' compact' : ''}`}>
      <MentionBox value={text} onChange={setText} workspace={workspace} placeholder={placeholder} autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); dropped.current = true; (e.target as HTMLElement).blur(); }
          // One line to a log entry: Enter finishes it rather than growing it.
          if (e.key === 'Enter' && compact) { e.preventDefault(); (e.target as HTMLElement).blur(); }
        }}
        onBlur={() => {
          if (!dropped.current && text.trim() !== value.trim()) onSave(text);
          setEditing(false);
        }} />
    </div>
  );
}
