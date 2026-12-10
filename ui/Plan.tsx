import { valuesOf, type ArtifactDef, type Item, type PlanDef, type PlanRow, type Workspace } from '../src/core/types.ts';
import { planValues } from '../src/core/plan.ts';
import { useEffect, useState } from 'react';
import { Icon } from './icons.tsx';

/** Text that is only written when it is left. A plan is written whole on
 *  every change, so writing on every key would rewrite the file once a
 *  letter, and the writes would trip over one another. */
function CellText({ value, placeholder, onCommit }: {
  value: string; placeholder?: string; onCommit: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  return (
    <input value={text} placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/** A plan: a line per thing to be done, rather than per thing that exists.
 *  The columns are the schema's — who, what, how, how often for a
 *  communication plan — and so is what each one may hold.
 *
 *  A row has no identity: two lines may say the same thing, and there is
 *  nothing to tell them apart by. So every change writes the whole table,
 *  which is also what makes undo of it free. */
export function PlanView({ type, plan, rows, items, workspace, onOpen, onWrite }: {
  type: ArtifactDef;
  plan: PlanDef;
  rows: PlanRow[];
  /** The artifact's items, for the columns that name one. */
  items: Item[];
  workspace: Workspace;
  onOpen: (id: string) => void;
  onWrite: (rows: PlanRow[]) => void;
}) {
  const put = (at: number, key: string, value: string) =>
    onWrite(rows.map((row, n) => (n === at ? { ...row, [key]: value } : row)));

  /** A new line starts from the item it is with: its preferred channel is
   *  what you would use unless this particular conversation wants another.
   *  Where the party is reached several ways, the first — a line of a plan is
   *  one conversation, held one way. */
  const add = () => {
    const first = items[0];
    const row: PlanRow = {};
    for (const column of plan.columns) {
      if (column.type === 'item' && first) row[column.key] = first.id;
      if (column.type === 'enum' && column.follows && first) {
        const [held] = valuesOf(first.attributes[column.follows]);
        if (held) row[column.key] = held;
      }
    }
    onWrite([...rows, row]);
  };

  /** Changing who a line is with brings its preferred channel along, unless
   *  this line has already been given one of its own. */
  const putWith = (at: number, value: string) => {
    const item = items.find((i) => i.id === value);
    onWrite(rows.map((row, n) => {
      if (n !== at) return row;
      const next = { ...row, [plan.columns.find((c) => c.type === 'item')!.key]: value };
      for (const column of plan.columns) {
        if (column.type !== 'enum' || !column.follows || next[column.key]) continue;
        const [held] = valuesOf(item?.attributes[column.follows]);
        if (held) next[column.key] = held;
      }
      return next;
    }));
  };

  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <div className="planview">
      {rows.length > 0 && (
        <div className="plan-scroll">
        <table className="plan">
          <thead>
            <tr>
              {plan.columns.map((c) => <th key={c.key} className={`plan-${c.type}`}>{c.name}</th>)}
              <th className="plan-drop" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => (
              <tr key={at}>
                {plan.columns.map((column) => (
                  <td key={column.key} className={`plan-${column.type}`}>
                    {column.type === 'item' ? (
                      <span className="plan-with">
                        <select value={row[column.key] ?? ''} onChange={(e) => putWith(at, e.target.value)}>
                          <option value="">—</option>
                          {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
                        </select>
                        {row[column.key] && items.some((i) => i.id === row[column.key]) && (
                          <button className="iconbtn" title={`Open ${row[column.key]}`}
                            onClick={() => onOpen(row[column.key])}>
                            <Icon name="right" size={14} />
                          </button>
                        )}
                      </span>
                    ) : column.type === 'enum' ? (
                      <select value={row[column.key] ?? ''} onChange={(e) => put(at, column.key, e.target.value)}>
                        <option value="">—</option>
                        {planValues(type, column).map((v) => <option key={v} value={v}>{cap(v)}</option>)}
                      </select>
                    ) : (
                      <CellText value={row[column.key] ?? ''} placeholder={column.name.toLowerCase()}
                        onCommit={(text) => put(at, column.key, text)} />
                    )}
                  </td>
                ))}
                <td className="plan-drop">
                  <button className="iconbtn" title="Remove this line"
                    onClick={() => onWrite(rows.filter((_, n) => n !== at))}>
                    <Icon name="close" size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {items.length === 0 ? (
        <div className="emptystate">Nobody to plan anything with yet.</div>
      ) : (
        <button className="member-add" onClick={add}>
          <Icon name="plus" size={13} /> Line
        </button>
      )}
      {workspace.diagnostics.some((d) => d.message.startsWith(`${plan.title}:`)) && (
        <p className="hint plan-note">Something in the plan names nothing — see Checks below.</p>
      )}
    </div>
  );
}
