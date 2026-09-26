import { useRef, useState } from 'react';
import type { Item } from '../src/core/types.ts';
import { readScenario, readSteps, STEP_KEYWORDS, writeScenario, type Scenario } from '../src/core/gherkin.ts';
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
 *  Plenty of tests are an inspection or a survey and have no Given and When
 *  worth writing, so the field switches: **Text** is a description like any
 *  other, **Gherkin** is a box each for Given, When and Then, a step per line,
 *  with a second line becoming an And. Switching keeps what is written: steps
 *  fold down into lines of prose, and lines that read as steps come back as
 *  steps. Notes are their own part and a switch never touches them. */
export function ScenarioField({ item, save, onEditing, prose }: {
  item: Item; save: Save; onEditing?: (editing: boolean) => void; prose: Prose;
}) {
  const stored = readScenario(item.description).scenario;
  const [editing, setEditingState] = useState(false);
  const setEditing = (on: boolean) => { setEditingState(on); onEditing?.(on); };
  /** Gherkin while there is a scenario, and while one is being written. */
  const [writing, setWriting] = useState(false);
  const gherkin = !!stored || writing;
  /** Prose that was not a step when the switch was thrown, kept so it is
   *  written back rather than dropped. */
  const [leftover, setLeftover] = useState('');
  const [text, setText] = useState<Record<Step, string>>(() => ({
    given: (stored?.given ?? []).join('\n'),
    when: (stored?.when ?? []).join('\n'),
    then: (stored?.then ?? []).join('\n'),
  }));

  /** Into a scenario: lines of the description that read as steps become the
   *  boxes, and anything left of it stays where it is until it is edited. */
  const toGherkin = () => {
    const held = readScenario(item.description);
    const { scenario, rest } = readSteps(held.prose);
    setText({
      given: (scenario?.given ?? []).join('\n'),
      when: (scenario?.when ?? []).join('\n'),
      then: (scenario?.then ?? []).join('\n'),
    });
    setLeftover(rest);
    setWriting(true);
    setEditing(true);
    if (scenario) {
      const next = writeScenario(item.title, scenario, rest, held.notes);
      if (next !== item.description.trim()) save({ description: next });
    }
  };

  /** Back to prose: the steps become lines, and whatever was not a step goes
   *  back under them. The notes stay where they are. */
  const toText = () => {
    const held = readScenario(item.description);
    const lines = held.scenario
      ? STEPS.flatMap((step) => held.scenario![step].map((line, i) => `${i === 0 ? STEP_KEYWORDS[step] : 'And'} ${line}`))
      : [];
    const next = writeScenario(item.title, null, [lines.join('\n'), held.prose || leftover].filter(Boolean).join('\n\n'), held.notes);
    setWriting(false);
    setEditing(false);
    setLeftover('');
    setText({ given: '', when: '', then: '' });
    if (next !== item.description.trim()) save({ description: next });
  };

  const commit = () => {
    const held = readScenario(item.description);
    const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
    const scenario = { given: lines(text.given), when: lines(text.when), then: lines(text.then) };
    const next = writeScenario(item.title, scenario, held.prose || leftover, held.notes);
    if (next !== item.description.trim()) save({ description: next });
  };

  if (!gherkin) {
    return (
      <>
      <div className="field">
        <label>
          Description
          <span className="shape">
            <button aria-current="true">Text</button>
            <button onClick={toGherkin}>Gherkin</button>
          </span>
        </label>
        <RichText value={readScenario(item.description).prose}
          project={prose.project} onOpenItem={prose.onOpenItem}
          onSave={(next) => {
            const held = readScenario(item.description);
            const body = writeScenario(item.title, null, next, held.notes);
            if (body !== item.description.trim()) save({ description: body });
          }} />
      </div>
      <NotesField item={item} save={save} prose={prose} />
      </>
    );
  }

  return (
    <>
    <div className="field">
      <label>
        Description
        <span className="shape">
          <button onClick={toText}>Text</button>
          <button aria-current="true">Gherkin</button>
        </span>
      </label>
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
        project={prose.project} onOpenItem={prose.onOpenItem}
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
