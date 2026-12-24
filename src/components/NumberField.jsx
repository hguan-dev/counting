import { useEffect, useState } from 'react';
import { caretToEnd } from '../utils/caret';

/**
 * A number input that keeps whatever you are typing (including an empty box)
 * until you leave the field or press Enter, then commits a parsed number.
 * Invalid or empty drafts snap back to the last committed value. It is a text
 * field with a number keypad, because a number field cannot place its caret.
 */
export default function NumberField({ value, onCommit, clamp = null, ...rest }) {
  const [draft, setDraft] = useState(value === null || value === undefined ? '' : String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value === null || value === undefined ? '' : String(value));
  }, [value, focused]);

  const commit = () => {
    // Accept what a phone keypad or a paste gives: thousands commas, a comma
    // as the decimal point, stray spaces. Nothing but a plain decimal commits.
    let text = draft.trim().replace(/\s/g, '');
    if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
    else if (/^[+-]?\d*,\d+$/.test(text)) text = text.replace(',', '.');
    const parsed = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
    if (!Number.isFinite(parsed)) {
      setDraft(value === null || value === undefined ? '' : String(value));
      return;
    }
    const next = clamp ? clamp(parsed) : parsed;
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      inputMode="decimal"
      autoComplete="off"
      {...rest}
      type="text"
      value={draft}
      onChange={event => setDraft(event.target.value)}
      onFocus={(event) => { setFocused(true); caretToEnd(event.currentTarget); rest.onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); commit(); rest.onBlur?.(event); }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        rest.onKeyDown?.(event);
      }}
    />
  );
}
