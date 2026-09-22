import { useEffect } from 'react';
import type { AttributeDef } from '../src/core/types.ts';
import { Icon } from './icons.tsx';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What an enum's values mean, from the definitions' guide: one entry per
 *  value, with the parts it covers. Picking one sets the field. */
export function Guide({ def, current, onPick, onClose }: {
  def: AttributeDef; current?: string; onPick?: (value: string) => void; onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const guide = def.guide!;
  return (
    <>
      <div className="scrim over" onClick={onClose} />
      <div className="modal guide">
        <div className="head">
          <span className="kind">Guide</span>
          <span className="spacer" />
          <button className="iconbtn" title="Close" onClick={onClose}><Icon name="close" size={15} /></button>
        </div>
        <div className="modal-body">
          <h3 className="guide-title">{guide.title}</h3>
          {guide.intro && <p className="guide-intro">{guide.intro}</p>}
          {(def.values ?? []).map((value) => {
            const info = guide.values[value];
            return (
              <div key={value} className={`guide-entry${value === current ? ' on' : ''}`}>
                <div className="guide-entry-head">
                  <span className="guide-name">{cap(value)}</span>
                  {info?.formerly && <span className="guide-formerly">formerly {info.formerly}</span>}
                  <span className="spacer" />
                  {onPick && (
                    <button className="guide-pick" onClick={() => { onPick(value); onClose(); }}>
                      {value === current ? 'Chosen' : 'Choose'}
                    </button>
                  )}
                </div>
                {info?.description && <p className="guide-desc">{info.description}</p>}
                {info?.covers && info.covers.length > 0 && (
                  <div className="guide-covers">
                    {info.covers.map((c) => <span key={c} className="guide-chip">{c}</span>)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
