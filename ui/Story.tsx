import { useEffect, useRef, useState } from 'react';
import type { ArtifactDef, Item, Workspace } from '../src/core/types.ts';
import { setSection, splitSections, storyOf } from '../src/core/sections.ts';
import { readTradeoff, writeTradeoff } from '../src/core/tradeoff.ts';
import { readLog, readLogIntro, writeLog, type LogEntry } from '../src/core/log.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { TradeoffSummary } from './Tradeoff.tsx';
import { RefText, useAtPicker } from './atpicker.tsx';
import { RichText } from './RichText.tsx';

type Save = (patch: Record<string, unknown>) => void;

/** What every part of an item's page needs to name other items. */
export interface Prose {
  workspace: Workspace;
  onOpenItem: (id: string) => void;
}

/** One section's text, written when it is left. Always re-read from the item
 *  on the way out, so an edit elsewhere in the description is kept. A section
 *  that holds a trade-off analysis edits only its prose; the table is kept as
 *  it is. */
function SectionText({ item, artifactDef, index, save, rows, placeholder, autoFocus, prose }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save; rows: number;
  placeholder?: string; autoFocus?: boolean; prose: Prose;
}) {
  const section = artifactDef.sections![index];
  const read = (text: string) => (section.tradeoff ? readTradeoff(text).prose : text);
  const [text, setText] = useState(() => read(splitSections(item.description, artifactDef)[index]));
  const area = useRef<HTMLTextAreaElement>(null);
  const at = useAtPicker({ workspace: prose.workspace, area, value: text, setValue: setText });

  const commit = () => {
    const current = splitSections(item.description, artifactDef)[index];
    const held = readTradeoff(current);
    const next = section.tradeoff ? writeTradeoff(text, held.tradeoff, held.first) : text.trim();
    if (next !== current) save({ description: setSection(item.description, artifactDef, index, next) });
  };

  return (
    <div className="withat">
      <textarea ref={area} value={text} rows={rows} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => { setText(e.target.value); at.seek(e.target); }}
        onKeyDown={(e) => { at.onKeyDown(e); }}
        onBlur={() => setTimeout(() => {
          if (area.current && document.activeElement === area.current) return;
          at.forget();
          commit();
        }, 120)} />
      {at.list}
    </div>
  );
}

/** Sections edited together under one name, as a story — a decision's
 *  "In the … facing … we decided … and not … to achieve … accepting …".
 *
 *  Read, it is the sentence the sections make. Edited, it opens out into a box
 *  per section, two by two in reading order, each under the words that lead
 *  into it, so filling them in is writing the sentence. */
export function StoryPart({ item, artifactDef, part, save, onEditing, prose }: {
  item: Item; artifactDef: ArtifactDef; part: string; save: Save; prose: Prose;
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
                  placeholder={s.placeholder ?? s.title.toLowerCase()} autoFocus={n === 0} prose={prose} />
              </div>
            ))}
          </div>
          <button className="story-done" onClick={() => setEditing(false)}>Done</button>
        </>
      ) : (
        <button className={`story-text${sentence ? '' : ' empty'}`} onClick={() => setEditing(true)}>
          <span>
            {sentence
              ? <RefText text={sentence} workspace={prose.workspace} onOpenItem={prose.onOpenItem} />
              : `No ${part.toLowerCase()} yet`}
          </span>
          <span className="story-edit"><Icon name="rename" size={14} /></span>
        </button>
      )}
    </div>
  );
}

/** A section standing alone: a text field under its title, and, where the
 *  section can hold one, its trade-off analysis — added, or summed up and
 *  opened on a page of its own. */
export function SectionField({ item, artifactDef, index, save, onOpenTradeoff, prose }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save;
  onOpenTradeoff: () => void; prose: Prose;
}) {
  const section = artifactDef.sections![index];
  if (section.log) {
    return (
      <div className="field section-field">
        <label>{section.title}</label>
        <LogEditor item={item} artifactDef={artifactDef} index={index} save={save} prose={prose} />
      </div>
    );
  }
  const tradeoff = section.tradeoff
    ? readTradeoff(splitSections(item.description, artifactDef)[index]).tradeoff
    : null;
  return (
    <div className="field section-field">
      <label>{section.title}{section.description && <Info text={section.description} />}</label>
      <RichText value={readTradeoff(splitSections(item.description, artifactDef)[index]).prose}
        workspace={prose.workspace} onOpenItem={prose.onOpenItem} placeholder={section.placeholder}
        onSave={(text) => {
          const current = splitSections(item.description, artifactDef)[index];
          const held = readTradeoff(current);
          const next = writeTradeoff(text, held.tradeoff, held.first);
          if (next !== current) save({ description: setSection(item.description, artifactDef, index, next) });
        }} />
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
function LogEditor({ item, artifactDef, index, save, prose }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save; prose: Prose;
}) {
  const stored = readLog(splitSections(item.description, artifactDef)[index]);
  const storedJson = JSON.stringify(stored);
  const [rows, setRows] = useState<LogEntry[]>(stored);
  const [focusLast, setFocusLast] = useState(false);
  useEffect(() => { setRows(JSON.parse(storedJson)); }, [storedJson]);

  const commit = (next: LogEntry[]) => {
    const current = splitSections(item.description, artifactDef)[index];
    const text = writeLog(next, readLogIntro(current));
    if (text !== current) save({ description: setSection(item.description, artifactDef, index, text) });
  };
  return (
    <div className="log">
      {rows.map((e, i) => (
        <div className="log-row" key={i}>
          <input type="date" className="log-date" value={e.date}
            onChange={(ev) => { const next = rows.map((x, n) => (n === i ? { ...x, date: ev.target.value } : x)); setRows(next); commit(next); }} />
          {/* One line to the file, and read back with its references as
              links: Enter finishes the entry. */}
          <RichText value={e.text} workspace={prose.workspace} onOpenItem={prose.onOpenItem}
            placeholder="What happened" compact autoFocus={focusLast && i === rows.length - 1}
            onSave={(text) => {
              const next = rows.map((x, n) => (n === i ? { ...x, text: text.replace(/\n/g, ' ') } : x));
              setRows(next); commit(next);
            }} />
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
