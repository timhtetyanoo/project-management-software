import { useRef, useState } from 'react';
import type { Item } from '../src/core/types.ts';
import { readScenario, STEP_KEYWORDS, writeScenario, type Scenario } from '../src/core/gherkin.ts';
import { Icon } from './icons.tsx';
import { RefText, useAtPicker } from './atpicker.tsx';
import { RichText } from './RichText.tsx';
import type { Prose } from './Story.tsx';

type Save = (patch: Record<string, unknown>) => void;
type Step = keyof Scenario;
const STEPS: Step[] = ['given', 'when', 'then'];
const HINT: Record<Step, string> = {
  given: 'the situation before — one step per line',
  when: 'what is done',
  then: 'what must follow',
};

/** An item's Gherkin scenario. Read, it is the scenario as Gherkin; edited, a
 *  box each for Given, When and Then, a step per line — a second line becomes
 *  an And. Written when a box is left. */
export function ScenarioField({ item, save, onEditing, prose }: {
  item: Item; save: Save; onEditing?: (editing: boolean) => void; prose: Prose;
}) {
  const stored = readScenario(item.description).scenario;
  const [editing, setEditingState] = useState(false);
  const setEditing = (on: boolean) => { setEditingState(on); onEditing?.(on); };
  const [text, setText] = useState<Record<Step, string>>(() => ({
    given: (stored?.given ?? []).join('\n'),
    when: (stored?.when ?? []).join('\n'),
    then: (stored?.then ?? []).join('\n'),
  }));

  const commit = () => {
    const { notes } = readScenario(item.description);
    const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
    const next = writeScenario(item.title, { given: lines(text.given), when: lines(text.when), then: lines(text.then) }, notes);
    if (next !== item.description.trim()) save({ description: next });
  };

  return (
    <div className="field">
      <label>Scenario</label>
      {editing ? (
        <>
          <div className="scenario-edit">
            {STEPS.map((step, n) => (
              <div className="scenario-step" key={step}>
                <span className="scenario-kw">{STEP_KEYWORDS[step]}</span>
                <StepBox value={text[step]} placeholder={HINT[step]} autoFocus={n === 0} prose={prose}
                  onChange={(next) => setText((prev) => ({ ...prev, [step]: next }))}
                  onLeave={commit} />
              </div>
            ))}
          </div>
          <button className="story-done" onClick={() => setEditing(false)}>Done</button>
        </>
      ) : (
        <button className={`story-text scenario-read${stored ? '' : ' empty'}`} onClick={() => setEditing(true)}>
          {stored ? (
            <span className="gherkin">
              {STEPS.flatMap((step) => stored[step].map((line, i) => (
                <span className="gherkin-line" key={`${step}${i}`}>
                  <span className="gherkin-kw">{i === 0 ? STEP_KEYWORDS[step] : 'And'}</span>{' '}
                  <RefText text={line} project={prose.project} onOpenItem={prose.onOpenItem} />
                </span>
              )))}
            </span>
          ) : <span>No scenario yet</span>}
          <span className="story-edit"><Icon name="rename" size={14} /></span>
        </button>
      )}
    </div>
  );
}

/** The notes kept after an item's scenario. */
export function NotesField({ item, save, prose }: { item: Item; save: Save; prose: Prose }) {
  return (
    <div className="field">
      <label>Notes</label>
      <RichText value={readScenario(item.description).notes}
        project={prose.project} onOpenItem={prose.onOpenItem}
        onSave={(notes) => {
          const { scenario } = readScenario(item.description);
          const next = writeScenario(item.title, scenario, notes);
          if (next !== item.description.trim()) save({ description: next });
        }} />
    </div>
  );
}

/** One keyword's steps, a line each, with the @ picker over them. */
function StepBox({ value, placeholder, autoFocus, prose, onChange, onLeave }: {
  value: string; placeholder?: string; autoFocus?: boolean; prose: Prose;
  onChange: (text: string) => void; onLeave: () => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const at = useAtPicker({ project: prose.project, area, value, setValue: onChange });
  return (
    <div className="withat">
      <textarea ref={area} value={value} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => { onChange(e.target.value); at.seek(e.target); }}
        onKeyDown={(e) => { at.onKeyDown(e); }}
        onBlur={() => setTimeout(() => {
          if (area.current && document.activeElement === area.current) return;
          at.forget();
          onLeave();
        }, 120)} />
      {at.list}
    </div>
  );
}
