import { useState } from 'react';
import type { ArtifactDef, Item } from '../src/core/types.ts';
import { setSection, splitSections } from '../src/core/sections.ts';
import { readTradeoff, writeTradeoff } from '../src/core/tradeoff.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { TradeoffSummary } from './Tradeoff.tsx';

type Save = (patch: Record<string, unknown>) => void;

/** One section's text, written when it is left. Always re-read from the item
 *  on the way out, so an edit elsewhere in the description is kept. A section
 *  that holds a trade-off analysis edits only its prose; the table is kept as
 *  it is. */
function SectionText({ item, artifactDef, index, save, rows, placeholder }: {
  item: Item; artifactDef: ArtifactDef; index: number; save: Save; rows: number; placeholder?: string;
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
    <textarea value={text} rows={rows} placeholder={placeholder}
      onChange={(e) => setText(e.target.value)} onBlur={commit} />
  );
}

/** Sections edited together under one name, as a story — a decision's
 *  "In the … facing … we decided … and not … to achieve … accepting …". Small
 *  boxes two by two in reading order, each under the words that lead into it,
 *  so filling them in is writing the sentence. */
export function StoryPart({ item, artifactDef, part, save }: {
  item: Item; artifactDef: ArtifactDef; part: string; save: Save;
}) {
  const sections = (artifactDef.sections ?? []).map((s, i) => ({ s, i })).filter(({ s }) => s.part === part);
  return (
    <div className="field">
      <label>{part}</label>
      <div className="story-grid">
        {sections.map(({ s, i }) => (
          <div className="story-cell" key={s.title}>
            <span className="story-lead">{s.lead ?? s.title}</span>
            <SectionText item={item} artifactDef={artifactDef} index={i} save={save} rows={2}
              placeholder={s.placeholder ?? s.title.toLowerCase()} />
          </div>
        ))}
      </div>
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
