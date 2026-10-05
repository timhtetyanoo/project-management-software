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

/** How a test is written: as prose, or as a Gherkin scenario.
 *
 *  Plenty of tests are an inspection or a survey with no Given and When worth
 *  writing, so a test holds both shapes and says which one is live. The switch
 *  changes only that: the other shape stays in the file, word for word, and is
 *  there again on the way back. Neither is ever rewritten into the other.
 *
 *  Which shape is live is the item's, not this component's — a page that
 *  reloads under an edit, or a second window, reads the same answer. */
export function ScenarioField({ item, save, onEditing, prose }: {
  item: Item; save: Save; onEditing?: (editing: boolean) => void; prose: Prose;
}) {
  const held = readScenario(item.description);
  const stored = held.scenario;
  const [editing, setEditingState] = useState(false);
  const setEditing = (on: boolean) => { setEditingState(on); onEditing?.(on); };
  const [text, setText] = useState<Record<Step, string>>(() => ({
    given: (stored?.given ?? []).join('\n'),
    when: (stored?.when ?? []).join('\n'),
    then: (stored?.then ?? []).join('\n'),
  }));

  // Nothing written down yet: a test that has a scenario is in that shape, and
  // anything else starts as text.
  const shape = String(item.attributes.shape ?? (stored ? 'gherkin' : 'text'));
  const gherkin = shape === 'gherkin';

  /** Only which shape is live changes; both bodies stay as they are. */
  const wear = (next: 'text' | 'gherkin') => {
    setEditing(false);
    if (next !== shape) save({ attributes: { shape: next } });
  };

  const switcher = (
    <span className="shape">
      <button aria-current={!gherkin || undefined} onClick={() => wear('text')}>Text</button>
      <button aria-current={gherkin || undefined} onClick={() => wear('gherkin')}>Gherkin</button>
    </span>
  );

  if (!gherkin) {
    return (
      <>
      <div className="field">
        <label>Description{switcher}</label>
        <RichText value={held.prose}
          workspace={prose.workspace} onOpenItem={prose.onOpenItem}
          onSave={(next) => {
            const now = readScenario(item.description);
            const body = writeScenario(item.title, now.scenario, next, now.notes);
            if (body !== item.description.trim()) save({ description: body });
          }} />
      </div>
      <NotesField item={item} save={save} prose={prose} />
      </>
    );
  }

  const commit = () => {
    const now = readScenario(item.description);
    const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
    const scenario = { given: lines(text.given), when: lines(text.when), then: lines(text.then) };
    const body = writeScenario(item.title, scenario, now.prose, now.notes);
    if (body !== item.description.trim()) save({ description: body });
  };

  return (
    <>
    <div className="field">
      <label>Description{switcher}</label>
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
                  <RefText text={line} workspace={prose.workspace} onOpenItem={prose.onOpenItem} />
                </span>
              )))}
            </span>
          ) : <span>No scenario yet</span>}
          <span className="story-edit"><Icon name="rename" size={14} /></span>
        </button>
      )}
    </div>
    <NotesField item={item} save={save} prose={prose} />
    </>
  );
}

/** The notes kept after an item's scenario. */
function NotesField({ item, save, prose }: { item: Item; save: Save; prose: Prose }) {
  return (
    <div className="field">
      <label>Notes</label>
      <RichText value={readScenario(item.description).notes}
        workspace={prose.workspace} onOpenItem={prose.onOpenItem}
        onSave={(notes) => {
          const held = readScenario(item.description);
          const next = writeScenario(item.title, held.scenario, held.prose, notes);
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
  const at = useAtPicker({ workspace: prose.workspace, area, value, setValue: onChange });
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
