import type { Item, TreeDef } from '../src/core/types.ts';
import { parentsIn } from '../src/core/tree.ts';
import { Icon } from './icons.tsx';

/** One button over one reading of a breakdown: **Collapse all** while
 *  anything is open, **Expand all** once nothing is.
 *
 *  Two buttons said the same thing twice. Only one of them was ever the one
 *  you wanted, and in the middle — some branches open, some not — both sat
 *  there pressable, which is a choice nobody had to make. So it offers
 *  whichever is left to do, and flips when there is nothing left.
 *
 *  One reading, not one breakdown: the list and the chart each fold their own
 *  way. What you want out of sight in a list of rows is rarely what you want
 *  out of sight on a calendar — and shared, folding a branch in the list took
 *  it off the chart, where the summary bar was the whole point of folding it.
 *
 *  The button is the same wherever it sits. Only what it is dressed as
 *  changes with the bar it sits in. */
export function FoldAll({ items, tree, folded, setFolded, look }: {
  items: Item[];
  tree: TreeDef;
  /** What this reading has folded away. */
  folded: ReadonlySet<string>;
  setFolded: (ids: string[]) => void;
  /** The class the surrounding bar dresses its buttons in. */
  look: string;
}) {
  const parents = parentsIn(items, tree);
  const allShut = parents.length > 0 && parents.every((id) => folded.has(id));
  return (
    <button className={look} disabled={parents.length === 0}
      title={allShut ? 'Show everything that is folded away' : 'Fold away everything that holds others'}
      onClick={() => setFolded(allShut ? [] : parents)}>
      {/* The catch itself, showing the state the press would leave things in:
          these do to every catch at once what pressing one does to it. */}
      <span className={`fold${allShut ? ' open' : ''}`}><Icon name="right" size={13} /></span>
      {allShut ? 'Expand all' : 'Collapse all'}
    </button>
  );
}
