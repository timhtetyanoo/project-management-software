import { useEffect, useState } from 'react';
import type { ArtifactDef, Item } from '../src/core/types.ts';
import { setSection, splitSections, storyOf } from '../src/core/sections.ts';
import { readTradeoff, writeTradeoff } from '../src/core/tradeoff.ts';
import { readLog, writeLog, type LogEntry } from '../src/core/log.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { TradeoffSummary } from './Tradeoff.tsx';

type Save = (patch: Record<string, unknown>) => void;

/** One section's text, written when it is left. Always re-read from the item
 *  on the way out, so an edit elsewhere in the description is kept. A section
 *  that holds a trade-off analysis edits only its prose; the table is kept as
 *  it is. */
function SectionText({ item, artifactDef, index, save, rows, placeholder, autoFocus }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save; rows: number;
  placeholder?: string; autoFocus?: boolean;
}) {
  const section = artifactDef.sections![index];
  const read = (text: string) => (section.tradeoff ? readTradeoff(text).prose : text);
  const [text, setText] = useState(() => read(splitSections(item.description, artifactDef)[index]));

  const commit = () => {
    const current = splitSections(item.description, artifactDef)[index];
    const next = section.tradeoff ? writeTradeoff(text, readTradeoff(current).tradeoff) : text.trim();
    if (next !== current) save({ description: setSection(item.description, artifactDef, index, next) });
  };

  return (
    <textarea value={text} rows={rows} placeholder={placeholder} autoFocus={autoFocus}
      onChange={(e) => setText(e.target.value)} onBlur={commit} />
  );
}

/** Sections edited together under one name, as a story — a decision's
 *  "In the … facing … we decided … and not … to achieve … accepting …".
 *
 *  Read, it is the sentence the sections make. Edited, it opens out into a box
 *  per section, two by two in reading order, each under the words that lead
 *  into it, so filling them in is writing the sentence. */
export function StoryPart({ item, artifactDef, part, save, onEditing }: {
  item: Item; artifactDef: ArtifactDef; part: string; save: Save;
  /** Told when it opens and closes, so the page can make room for it. */
  onEditing?: (editing: boolean) => void;
}) {
  const sections = (artifactDef.sections ?? []).map((s, i) => ({ s, i })).filter(({ s }) => s.part === part);
  const sentence = storyOf(item.description, artifactDef, part);
  const [editing, setEditingState] = useState(false);
  const setEditing = (on: boolean) => { setEditingState(on); onEditing?.(on); };

  return (
    <div className="field">
      <label>{part}</label>
      {editing ? (
        <>
          <div className="story-grid">
            {sections.map(({ s, i }, n) => (
              <div className="story-cell" key={s.title}>
                <span className="story-lead">{s.lead ?? s.title}</span>
                <SectionText item={item} artifactDef={artifactDef} index={i} save={save} rows={5}
                  placeholder={s.placeholder ?? s.title.toLowerCase()} autoFocus={n === 0} />
              </div>
            ))}
          </div>
          <button className="story-done" onClick={() => setEditing(false)}>Done</button>
        </>
      ) : (
        <button className={`story-text${sentence ? '' : ' empty'}`} onClick={() => setEditing(true)}>
          <span>{sentence || `No ${part.toLowerCase()} yet`}</span>
          <span className="story-edit"><Icon name="rename" size={14} /></span>
        </button>
      )}
    </div>
  );
}

/** A section standing alone: a text field under its title, and, where the
 *  section can hold one, its trade-off analysis — added, or summed up and
 *  opened on a page of its own. */
export function SectionField({ item, artifactDef, index, save, onOpenTradeoff }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save; onOpenTradeoff: () => void;
}) {
  const section = artifactDef.sections![index];
  if (section.log) {
    return (
      <div className="field section-field">
        <label>{section.title}</label>
        <LogEditor item={item} artifactDef={artifactDef} index={index} save={save} />
      </div>
    );
  }
  const tradeoff = section.tradeoff
    ? readTradeoff(splitSections(item.description, artifactDef)[index]).tradeoff
    : null;
  return (
    <div className="field section-field">
      <label>{section.title}{section.description && <Info text={section.description} />}</label>
      <SectionText item={item} artifactDef={artifactDef} index={index} save={save} rows={4}
        placeholder={section.placeholder} />
      {section.tradeoff && (tradeoff
        ? <TradeoffSummary tradeoff={tradeoff} onOpen={onOpenTradeoff} />
        : (
          <button className="member-add" onClick={onOpenTradeoff}>
            <Icon name="plus" size={13} /> Trade-off analysis
          </button>
        ))}
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** A log, one row per entry: its date, then what happened. Written when a
 *  field is left; an entry left without text is dropped. New entries go at the
 *  end, dated today. */
function LogEditor({ item, artifactDef, index, save }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save;
}) {
  const stored = readLog(splitSections(item.description, artifactDef)[index]);
  const storedJson = JSON.stringify(stored);
  const [rows, setRows] = useState<LogEntry[]>(stored);
  const [focusLast, setFocusLast] = useState(false);
  useEffect(() => { setRows(JSON.parse(storedJson)); }, [storedJson]);

  const commit = (next: LogEntry[]) => {
    const current = splitSections(item.description, artifactDef)[index];
    const text = writeLog(next);
    if (text !== current) save({ description: setSection(item.description, artifactDef, index, text) });
  };
  const set = (i: number, patch: Partial<LogEntry>) =>
    setRows((prev) => prev.map((e, n) => (n === i ? { ...e, ...patch } : e)));

  return (
    <div className="log">
      {rows.map((e, i) => (
        <div className="log-row" key={i}>
          <input type="date" className="log-date" value={e.date}
            onChange={(ev) => { const next = rows.map((x, n) => (n === i ? { ...x, date: ev.target.value } : x)); setRows(next); commit(next); }} />
          {/* Wraps rather than scrolls, but stays one line to the file: Enter
              finishes the entry. */}
          <textarea className="log-text" value={e.text} placeholder="What happened" rows={1}
            autoFocus={focusLast && i === rows.length - 1}
            onChange={(ev) => set(i, { text: ev.target.value.replace(/\n/g, ' ') })}
            onBlur={() => commit(rows)}
            onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); (ev.target as HTMLTextAreaElement).blur(); } }} />
          <button className="iconbtn" title="Remove this entry"
            onClick={() => { const next = rows.filter((_, n) => n !== i); setRows(next); commit(next); }}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
      <button className="member-add"
        onClick={() => { setFocusLast(true); setRows((prev) => [...prev, { date: today(), text: '' }]); }}>
        <Icon name="plus" size={13} /> Add entry
      </button>
    </div>
  );
}
