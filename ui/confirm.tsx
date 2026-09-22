import { useEffect } from 'react';

/** Asking before something irreversible. The page draws it rather than calling
 *  `confirm()`, which is not available in every browser this runs in — and when
 *  it is missing it returns false rather than failing, so every delete behind
 *  one silently did nothing. */
export function Confirm({ verb, question, onCancel, onConfirm }: {
  verb: string; question: string; onCancel: () => void; onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onCancel(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  return (
    <>
      <div className="scrim over" onClick={onCancel} />
      <div className="modal confirm">
        <div className="modal-body">{question}</div>
        <div className="modal-foot">
          <span className="modal-hint" />
          <button onClick={onCancel}>Cancel</button>
          <button className="primary bad" autoFocus onClick={onConfirm}>{verb}</button>
        </div>
      </div>
    </>
  );
}
