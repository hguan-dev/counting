import NumberField from './NumberField';

export default function GameControls({
  gameState,
  cardInFlight = false,
  spotBets,
  setSpotBet,
  numHands,
  setNumHands,
  limits = { max: 10000, min: 5, step: 2.5 },
  onDeal,
  onHit,
  onStand,
  onDouble,
  onSplit,
  onSurrender,
  canDouble,
  canSplit,
  canSurrender,
  canResplit,
  hintedAction,
  onHint,
  onInsurance,
  onSitOut = null,
  onSwitchTables = null,
  onTargetSpot = null,
  rack = null,
  surrenderOffered = true,
  actionEvs = null,
  activeBet = 0,
}) {
  const dollars = amount => `$${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  const evFor = action => (actionEvs?.evs?.[action] === undefined ? null : actionEvs.evs[action]);
  const bestEv = actionEvs?.best ? actionEvs.evs[actionEvs.best] : null;
  const money = value => `${value < 0 ? '−' : '+'}$${Math.abs(value * activeBet).toFixed(activeBet * Math.abs(value) < 10 ? 2 : 0)}`;
  const isBest = action => actionEvs?.best === action;
  const actionSub = (action) => {
    const value = evFor(action);
    const hinted = hintedAction === action;
    if (value === null && !hinted) return null;
    if (value === null) return <small className="action-sub">Recommended</small>;
    return (
      <small className={`action-sub ${isBest(action) ? 'is-best' : ''}`}>
        {activeBet > 0 ? money(value) : `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(1)}%`}
        {isBest(action) ? ' ✓' : ''}
      </small>
    );
  };
  const evCaption = () => {
    if (!actionEvs || bestEv === null) return null;
    const bestName = { double: 'Doubling', hit: 'Hitting', split: 'Splitting', stand: 'Standing', surrender: 'Surrendering' }[actionEvs.best] || actionEvs.best;
    if (actionEvs.chartShift !== undefined) {
      return `${bestName} is the chart play. This is close to the index, so the figures sit at the chart's break-even.`;
    }
    if (bestEv < 0) {
      return `Every option loses on average here. ${bestName} loses least: ${(bestEv * 100).toFixed(1)}% of your bet.`;
    }
    return `${bestName} is the favorite here: about ${(bestEv * 100).toFixed(1)}% of your bet on average.`;
  };
  return (
    <div className={`game-controls is-${gameState}`} aria-label="Game controls">
      {(gameState === 'betting' || gameState === 'resolved') && (
        <div className={`betting-controls has-${numHands}-spots`}>
          {rack}
          <fieldset className="control-field spot-selector">
            <legend>Player spots</legend>
            <div className="spot-options">
              {[1, 2].map(count => (
                <button
                  key={count}
                  type="button"
                  className={numHands === count ? 'is-selected' : ''}
                  aria-pressed={numHands === count}
                  onClick={() => setNumHands(count)}
                >
                  {count} {count === 1 ? 'spot' : 'spots'}
                </button>
              ))}
            </div>
          </fieldset>
          {Array.from({ length: numHands }, (_, spotIndex) => (
            <label className="control-field" htmlFor={`wager-${spotIndex + 1}`} key={spotIndex}>
              <span>Spot {spotIndex + 1} wager</span>
              <span className="control-input has-prefix">
                <b>$</b>
                <NumberField
                  id={`wager-${spotIndex + 1}`}
                  aria-label={`Spot ${spotIndex + 1} wager amount`}
                  value={spotBets[spotIndex]}
                  onCommit={amount => setSpotBet(spotIndex, amount)}
                  onFocus={() => onTargetSpot?.(spotIndex)}
                  clamp={amount => Math.min(limits.max, Math.max(limits.min, Math.round(amount / limits.step) * limits.step))}
                  step={Math.max(5, limits.step)}
                  min={limits.min}
                  max={limits.max}
                />
              </span>
            </label>
          ))}
          <button className="deal-button" onClick={onDeal}>
            <span>Deal cards</span>
            <small>{dollars(spotBets.slice(0, numHands).reduce((sum, bet) => sum + bet, 0))} total</small>
          </button>
          {(onSitOut || onSwitchTables) && (
            <div className="table-moves">
              {onSitOut && (
                <button type="button" onClick={onSitOut}>
                  Sit out
                </button>
              )}
              {onSwitchTables && (
                <button type="button" onClick={onSwitchTables}>
                  Switch tables
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {gameState === 'insurance' && (
        <div className="insurance-controls">
          <div className="decision-copy">
            <span className="decision-kicker">Dealer shows an Ace</span>
            <strong>Insure eligible hands?</strong>
            <small>Costs half each eligible spot’s wager. Pays 2:1 only if the dealer has blackjack.</small>
          </div>
          <button className="decision-button is-gold" onClick={() => onInsurance(true)}>Buy insurance</button>
          <button className="decision-button" onClick={() => onInsurance(false)}>No insurance</button>
        </div>
      )}

      {gameState === 'playing' && actionEvs && (
        <div className="ev-caption" aria-live="polite">
          <div className="ev-caption-row">
            <span>Expected result at this count{activeBet ? ` on your ${dollars(activeBet)}` : ''}</span>
            <b>Dealer busts {Math.round(actionEvs.dealerBust * 100)}%</b>
          </div>
          <p>{evCaption()}</p>
          {evFor('split') !== null && (
            <p className="ev-footnote">Split EV assumes you play both hands well afterwards (resplitting only when it pays). Some published tables assume automatic resplits, which drags 10,10 and 5,5 splits far lower.</p>
          )}
        </div>
      )}

      {gameState === 'playing' && (
        <div className={`action-cluster ${actionEvs ? 'has-evs' : ''}`}>
          <button
            className={`action-button is-hit ${hintedAction === 'hit' ? 'is-hinted' : ''} ${isBest('hit') ? 'is-best-ev' : ''}`}
            disabled={cardInFlight}
            onClick={onHit}
          >
            <span>Hit</span>
            <kbd className="action-key" aria-hidden="true">H</kbd>
            {actionSub('hit')}
          </button>
          <button
            className={`action-button is-stand ${hintedAction === 'stand' ? 'is-hinted' : ''} ${isBest('stand') ? 'is-best-ev' : ''}`}
            disabled={cardInFlight}
            onClick={onStand}
          >
            <span>Stand</span>
            <kbd className="action-key" aria-hidden="true">S</kbd>
            {actionSub('stand')}
          </button>
          {(
            <button
              className={`action-button is-double ${hintedAction === 'double' ? 'is-hinted' : ''} ${isBest('double') ? 'is-best-ev' : ''}`}
              disabled={cardInFlight || !canDouble}
              onClick={onDouble}
            >
              <span>Double</span>
            <kbd className="action-key" aria-hidden="true">D</kbd>
              {actionSub('double')}
            </button>
          )}
          {(
            <button
              className={`action-button is-split ${hintedAction === 'split' ? 'is-hinted' : ''} ${isBest('split') ? 'is-best-ev' : ''}`}
              disabled={cardInFlight || !canSplit}
              onClick={onSplit}
            >
              <span>{canResplit ? 'Resplit' : 'Split'}</span>
            <kbd className="action-key" aria-hidden="true">P</kbd>
              {actionSub('split')}
            </button>
          )}
          {surrenderOffered && (
            <button
              className={`action-button is-surrender ${hintedAction === 'surrender' ? 'is-hinted' : ''} ${isBest('surrender') ? 'is-best-ev' : ''}`}
              disabled={cardInFlight || !canSurrender}
              onClick={onSurrender}
            >
              <span>Surrender</span>
            <kbd className="action-key" aria-hidden="true">R</kbd>
              {actionSub('surrender')}
            </button>
          )}
          <button
            className="action-button is-hint"
            disabled={cardInFlight}
            onClick={onHint}
            aria-label="Show strategy hint"
            title="Show strategy hint"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 18h6M10 22h4M8.3 14.7A6 6 0 1 1 15.7 14.7C14.6 15.5 14 16.3 14 18h-4c0-1.7-.6-2.5-1.7-3.3Z" />
              <path d="M12 2V0M4.9 4.9 3.5 3.5M19.1 4.9l1.4-1.4M2 12H0M24 12h-2" />
            </svg>
            <span className="sr-only">Hint</span>
          </button>
        </div>
      )}

      {(gameState === 'dealerRevealing' || gameState === 'shuffling' || gameState === 'aiPlaying' || gameState === 'dealing') && (
        <button className="next-round-button" disabled>
          {gameState === 'shuffling'
            ? 'Shuffling shoe…'
            : gameState === 'aiPlaying' ? 'Table in action…' : gameState === 'dealing' ? 'Dealing…' : 'Dealer revealing…'}
        </button>
      )}
    </div>
  );
}
