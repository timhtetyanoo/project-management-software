import type { Item, TreeDef } from '../src/core/types.ts';
import { parentsIn } from '../src/core/tree.ts';
import { Icon } from './icons.tsx';

/** **Expand all** and **Collapse all**, over one reading of a breakdown.
 *
 *  One reading, not one breakdown: the list and the chart each fold their own
 *  way. What is folded answers "what do I want to see here", and *here* is the
 *  page in front of you — a branch worth collapsing on a chart that runs to
 *  next spring is often the branch you are reading row by row in the list.
 *  Folded in common, closing one closed the other, and the summary bar you
 *  collapsed it to see went with it.
 *
 *  The pair is the same wherever it sits. Only what it is dressed as changes
 *  with the bar it sits in. */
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
  return (
    <>
      <button className={look} onClick={() => setFolded([])} disabled={folded.size === 0}>
        <Icon name="down" size={14} /> Expand all
      </button>
      <button className={look} onClick={() => setFolded(parents)}
        disabled={parents.length === 0 || parents.every((id) => folded.has(id))}>
        <Icon name="right" size={14} /> Collapse all
      </button>
    </>
  );
}
