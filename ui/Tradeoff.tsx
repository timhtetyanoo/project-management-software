import { useEffect, useRef, useState } from 'react';
import type { ArtifactDef, Item } from '../src/core/types.ts';
import { setSection, splitSections } from '../src/core/sections.ts';
import {
  readTradeoff, round, SCORES, totals, weightTotal, writeTradeoff, type Tradeoff,
} from '../src/core/tradeoff.ts';
import { Icon } from './icons.tsx';
import { Info } from './info.tsx';
import { Confirm } from './confirm.tsx';

type Save = (patch: Record<string, unknown>) => void;

/** Where an artifact's sections keep their trade-off analysis, if any. */
const tradeoffIndex = (def: ArtifactDef) => (def.sections ?? []).findIndex((s) => s.tradeoff);

/** The analysis stored on an item, if it has one. */
export function tradeoffOf(item: Item, def: ArtifactDef): Tradeoff | null {
  const i = tradeoffIndex(def);
  return i < 0 ? null : readTradeoff(splitSections(item.description, def)[i]).tradeoff;
}

/** A new analysis: two options and one criterion, to rename and add to. */
const STARTER: Tradeoff = {
  options: ['Option 1', 'Option 2'],
  criteria: [{ name: 'Criterion 1', weight: 1, scores: [null, null] }],
};

/** The best option's column, once anything is scored. */
function bestOf(t: Tradeoff): number {
  const sums = totals(t);
  const top = Math.max(...sums);
  return top > 0 ? sums.indexOf(top) : -1;
}

/** The result at a glance: each option's weighted score, the best one marked. */
export function TradeoffSummary({ tradeoff, onOpen }: { tradeoff: Tradeoff; onOpen: () => void }) {
  const sums = totals(tradeoff);
  const best = bestOf(tradeoff);
  return (
    <button className="to-summary" onClick={onOpen} title="Open the trade-off analysis">
      <span className="to-summary-head">
        Trade-off analysis
        <span className="hint">· {tradeoff.criteria.length} {tradeoff.criteria.length === 1 ? 'criterion' : 'criteria'}</span>
        <span className="rel-go"><Icon name="right" size={15} /></span>
      </span>
      {tradeoff.options.map((option, k) => (
        <span key={k} className={`to-bar-row${k === best ? ' best' : ''}`}>
          <span className="to-bar-name">{option}</span>
          <span className="to-bar"><span style={{ width: `${(sums[k] / 5) * 100}%` }} /></span>
          <span className="to-bar-num">{sums[k].toFixed(2)}</span>
        </span>
      ))}
    </button>
  );
}

/** Text that is only written when it is left, so a half-typed name or a
 *  weight caught at "0." is never saved. */
function CellInput({ value, onCommit, className, placeholder, numeric }: {
  value: string; onCommit: (value: string) => void;
  className?: string; placeholder?: string; numeric?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  return (
    <input className={className} value={text} placeholder={placeholder}
      inputMode={numeric ? 'decimal' : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/** A decision's trade-off analysis: options as columns, criteria as rows,
 *  each criterion weighted and each option scored 1 to 5 against it. Every
 *  change is written straight to the item's trade-off section, after its prose, as a table. */
export function TradeoffDrawer({ item, artifactDef, save, onBack, onClose }: {
  item: Item; artifactDef: ArtifactDef; save: Save; onBack: () => void; onClose: () => void;
}) {
  const index = tradeoffIndex(artifactDef);
  const stored = tradeoffOf(item, artifactDef);
  const [draft, setDraft] = useState<Tradeoff>(stored ?? STARTER);
  const [removing, setRemoving] = useState(false);
  /** The latest draft, for commits that land before the re-render. */
  const latest = useRef(draft);

  // Follow the file when it changes from elsewhere — an undo, another editor.
  const storedJson = JSON.stringify(stored);
  useEffect(() => {
    if (stored && JSON.stringify(stored) !== JSON.stringify(latest.current)) {
      latest.current = stored; setDraft(stored);
    }
  }, [storedJson]); // eslint-disable-line react-hooks/exhaustive-deps

  const write = (next: Tradeoff | null) => {
    const current = splitSections(item.description, artifactDef)[index] ?? '';
    const text = writeTradeoff(readTradeoff(current).prose, next);
    if (text !== current) save({ description: setSection(item.description, artifactDef, index, text) });
  };
  const commit = (next: Tradeoff) => { latest.current = next; setDraft(next); write(next); };
  const change = (fn: (t: Tradeoff) => Tradeoff) => commit(fn(latest.current));

  const setCriterion = (r: number, patch: Partial<Tradeoff['criteria'][number]>) =>
    change((t) => ({ ...t, criteria: t.criteria.map((c, n) => (n === r ? { ...c, ...patch } : c)) }));

  const t = draft;
  const sums = totals(t);
  const best = bestOf(t);
  const weights = weightTotal(t);
  const weightsOk = Math.abs(weights - 1) <= 0.001;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer wide">
        <div className="head">
          <button className="iconbtn" title="Back to the decision" onClick={onBack}>
            <Icon name="left" size={15} />
          </button>
          <span className="num">{item.id}</span>
          <span className="sep" />
          <span className="kind">Trade-off analysis</span>
          <Info text="Weigh each criterion so the weights add up to 1, then score every option from 1 (poor) to 5 (good) on it. An option's total is its weighted score." />
          <span className="spacer" />
          <button className="iconbtn danger" title="Remove the trade-off analysis" disabled={!stored}
            onClick={() => setRemoving(true)}><Icon name="trash" size={15} /></button>
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>

        <div className="body">
          <div className="to-title">{item.title}</div>

          <div className="to-scroll">
            <table className="tradeoff">
              <thead>
                <tr>
                  <th className="to-crit">Criterion</th>
                  <th className="to-weight">Weight</th>
                  {t.options.map((option, k) => (
                    <th key={k} className={k === best ? 'best' : ''}>
                      <span className="to-option">
                        <CellInput value={option} placeholder="Option"
                          onCommit={(v) => change((x) => ({ ...x, options: x.options.map((o, n) => (n === k ? v.trim() || o : o)) }))} />
                        <button className="iconbtn" title="Remove this option" disabled={t.options.length <= 1}
                          onClick={() => change((x) => ({
                            options: x.options.filter((_, n) => n !== k),
                            criteria: x.criteria.map((c) => ({ ...c, scores: c.scores.filter((_, n) => n !== k) })),
                          }))}>
                          <Icon name="close" size={12} />
                        </button>
                      </span>
                    </th>
                  ))}
                  <th className="to-add">
                    <button className="iconbtn" title="Add an option"
                      onClick={() => change((x) => ({
                        options: [...x.options, `Option ${x.options.length + 1}`],
                        criteria: x.criteria.map((c) => ({ ...c, scores: [...c.scores, null] })),
                      }))}>
                      <Icon name="plus" size={14} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {t.criteria.map((c, r) => (
                  <tr key={r}>
                    <td className="to-crit">
                      <CellInput value={c.name} placeholder="Criterion"
                        onCommit={(v) => setCriterion(r, { name: v.trim() || c.name })} />
                    </td>
                    <td className="to-weight">
                      <CellInput value={String(c.weight)} numeric
                        onCommit={(v) => {
                          const w = Number(v.replace(',', '.'));
                          setCriterion(r, { weight: Number.isFinite(w) ? round(Math.min(1, Math.max(0, w))) : c.weight });
                        }} />
                    </td>
                    {c.scores.map((s, k) => (
                      <td key={k} className={k === best ? 'best' : ''}>
                        <select value={s ?? ''}
                          onChange={(e) => setCriterion(r, {
                            scores: c.scores.map((x, n) => (n === k ? (e.target.value ? Number(e.target.value) : null) : x)),
                          })}>
                          <option value="">—</option>
                          {SCORES.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </td>
                    ))}
                    <td className="to-add">
                      <button className="iconbtn" title="Remove this criterion" disabled={t.criteria.length <= 1}
                        onClick={() => change((x) => ({ ...x, criteria: x.criteria.filter((_, n) => n !== r) }))}>
                        <Icon name="close" size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="to-crit">
                    <button className="member-add"
                      onClick={() => change((x) => ({
                        ...x,
                        criteria: [...x.criteria, {
                          name: `Criterion ${x.criteria.length + 1}`, weight: 0, scores: x.options.map(() => null),
                        }],
                      }))}>
                      <Icon name="plus" size={13} /> Criterion
                    </button>
                  </td>
                  <td className={`to-weight to-sum${weightsOk ? '' : ' bad'}`}
                    title={weightsOk ? 'The weights add up to 1' : 'The weights should add up to 1'}>
                    {!weightsOk && <Icon name="warn" size={12} />}
                    {weights.toFixed(2)}
                  </td>
                  {sums.map((sum, k) => (
                    <td key={k} className={`to-total${k === best ? ' best' : ''}`}>{sum.toFixed(2)}</td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {!stored && <div className="hint to-note">Nothing is saved until you change something.</div>}
        </div>
      </div>

      {removing && (
        <Confirm verb="Remove"
          question={`Remove the trade-off analysis from ${item.id}? The rest of its rationale stays.`}
          onCancel={() => setRemoving(false)}
          onConfirm={() => { setRemoving(false); write(null); onBack(); }} />
      )}
    </>
  );
}
