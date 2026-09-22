import { useState, type ReactNode } from 'react';
import type { ArtifactDef, Item, Project } from '../src/core/types.ts';
import { setSection, splitSections } from '../src/core/sections.ts';
import { readTradeoff } from '../src/core/tradeoff.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { TradeoffSummary } from './Tradeoff.tsx';

type Save = (patch: Record<string, unknown>) => void;

/** An item told as a story — a decision's "In the *context*, facing *concerns*,
 *  we decided *…* and not *…*, to achieve *…*, accepting *…*".
 *
 *  Each part is a card, laid out two by two in reading order, headed by the
 *  words that lead into it, so filling them in is writing the sentence. The
 *  sentence itself is read back above them as it takes shape. A text part is
 *  written when it is left; a link part is the item's trace link, edited in
 *  place; a trade-off part sits under the cards, open on a page of its own. */
export function Story({ item, project, artifactDef, save, renderLink, onOpenTradeoff }: {
  item: Item;
  project: Project;
  artifactDef: ArtifactDef;
  save: Save;
  /** The editor for one of the item's trace links. */
  renderLink: (key: string) => ReactNode;
  onOpenTradeoff: () => void;
}) {
  const sections = artifactDef.sections ?? [];
  const stored = splitSections(item.description, artifactDef);
  const [texts, setTexts] = useState(stored);

  const commit = (i: number) => {
    const current = splitSections(item.description, artifactDef)[i];
    if (texts[i].trim() !== current) save({ description: setSection(item.description, artifactDef, i, texts[i]) });
  };

  const parts = sections.map((s, i) => ({ s, i })).filter(({ s }) => s.kind !== 'tradeoff');
  const tradeoffs = sections.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'tradeoff');

  /** What a part says, for the sentence: its text, or the titles it links to. */
  const said = (i: number): string => {
    const s = sections[i];
    if (s.kind === 'link') {
      const titles = item.links.filter((l) => l.role === s.link)
        .map((l) => project.items.find((x) => x.id === l.to)?.title.toLowerCase() ?? l.to);
      return titles.length > 1 ? `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)},` : titles[0] ? `${titles[0]},` : '';
    }
    return texts[i].trim().replace(/\s+/g, ' ');
  };

  return (
    <div className="story">
      <p className="story-read" aria-label="The story so far">
        {parts.map(({ s, i }) => {
          const words = said(i);
          return (
            <span key={s.title}>
              {s.lead && <span className="story-lead">{s.lead} </span>}
              {words ? <span className="story-said">{words}</span> : <span className="story-gap">{s.title.toLowerCase()}</span>}
              {' '}
            </span>
          );
        })}
      </p>

      <div className="story-grid">
        {parts.map(({ s, i }) => (
          <div className="story-card" key={s.title}>
            <div className="story-card-lead">{s.lead ?? s.title}</div>
            <div className="story-box">
              <div className="story-box-title">
                {s.title}
                {s.description && <Info text={s.description} />}
                {s.kind === 'link' && s.link && project.schema.traceLinks[s.link]?.required
                  && !item.links.some((l) => l.role === s.link) && (
                  <span className="missing" title="Required, and empty"><Icon name="warn" size={12} /></span>
                )}
              </div>
              {s.kind === 'link' && s.link ? renderLink(s.link) : (
                <textarea value={texts[i]} placeholder={s.placeholder}
                  onChange={(e) => setTexts((prev) => prev.map((t, n) => (n === i ? e.target.value : t)))}
                  onBlur={() => commit(i)} />
              )}
            </div>
          </div>
        ))}
      </div>

      {tradeoffs.map(({ s, i }) => {
        const tradeoff = readTradeoff(stored[i]).tradeoff;
        return (
          <div className="story-extra" key={s.title}>
            {tradeoff ? <TradeoffSummary tradeoff={tradeoff} onOpen={onOpenTradeoff} /> : (
              <button className="member-add" onClick={onOpenTradeoff}>
                <Icon name="plus" size={13} /> {s.title}
                {s.description && <Info text={s.description} />}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
