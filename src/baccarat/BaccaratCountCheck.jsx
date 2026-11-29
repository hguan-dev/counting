import { useState } from 'react';
import { formatCount } from './counts.js';

// Asks for the running count of every count in play, then shows the truth.
export default function BaccaratCountCheck({ counts, reason, onResolve }) {
  const [guesses, setGuesses] = useState(() => counts.map(() => ''));
  const [submitted, setSubmitted] = useState(false);

  const parsed = guesses.map(guess => (guess !== '' && Number.isFinite(Number(guess)) ? Number(guess) : null));
  const ready = parsed.every(value => value !== null);
  const exact = parsed.filter((value, index) => value === counts[index].running).length;
  const setGuess = (index, value) => setGuesses(current => current.map((guess, i) => (i === index ? value : guess)));

  const submit = (event) => {
    event.preventDefault();
    if (ready) setSubmitted(true);
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Count check">
      <div className="modal-card count-drill-card bac-check-card">
        <span className="modal-kicker">{reason === 'shuffle' ? 'End of shoe · Count check' : 'Count check'}</span>
        <h2>
          {!submitted
            ? `What ${counts.length > 1 ? 'are your running counts' : 'is your running count'}?`
            : exact === counts.length ? 'Dead on.' : `${exact} of ${counts.length} right`}
        </h2>
        {!submitted ? (
          <form onSubmit={submit}>
            <div className="bac-check-list">
              {counts.map((count, index) => (
                <label key={count.betId} className="bac-check-row">
                  <span>
                    <strong>{count.name}</strong>
                    <small>{count.systemName}</small>
                  </span>
                  <span className="count-drill-input">
                    <button type="button" aria-label={`Decrease ${count.name} guess`} onClick={() => setGuess(index, String((parsed[index] ?? 0) - 1))}>−</button>
                    <input
                      autoFocus={index === 0}
                      aria-label={`${count.name} running count`}
                      type="number"
                      inputMode="numeric"
                      step="1"
                      placeholder="0"
                      value={guesses[index]}
                      onChange={event => setGuess(index, event.target.value)}
                    />
                    <button type="button" aria-label={`Increase ${count.name} guess`} onClick={() => setGuess(index, String((parsed[index] ?? 0) + 1))}>+</button>
                  </span>
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button type="submit" className="modal-primary" disabled={!ready}>Check my count</button>
              <button type="button" className="modal-ghost" onClick={() => onResolve(null)}>Skip</button>
            </div>
          </form>
        ) : (
          <>
            <div className="bac-check-list">
              {counts.map((count, index) => (
                <div key={count.betId} className={`bac-check-row is-result ${parsed[index] === count.running ? 'is-correct' : 'is-missed'}`}>
                  <span>
                    <strong>{count.name}</strong>
                    <small>True {formatCount(count.trueCount, 1)}</small>
                  </span>
                  <span className="bac-check-answer">
                    <em>You {formatCount(parsed[index])}</em>
                    <b>{formatCount(count.running)}</b>
                  </span>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button className="modal-primary" autoFocus onClick={() => onResolve({ attempts: counts.length, exact })}>
                {reason === 'shuffle' ? 'Shuffle up' : 'Back to the table'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
