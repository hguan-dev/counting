import { useEffect, useState } from 'react';
import NumberField from '../components/NumberField';
import {
  BLAZING_TWO_CARD_CHOICES,
  CUT_CARD_CHOICES,
  DECK_CHOICES,
  MAIN_BETS,
  SIDE_BETS,
} from './engine.js';
import {
  formatCount,
  getBetProfile,
  getRecommendedSystemId,
  getSystem,
  getSystems,
  getTrigger,
  KELLY_FRACTIONS,
  rampRows,
  RANK_SHORT,
} from './counts.js';
import { luckSigma, simTotals } from './simStats.js';

const WAGER_NAMES = Object.fromEntries([...SIDE_BETS, ...MAIN_BETS].map(bet => [bet.id, bet.name]));
const WAGER_ORDER = [...SIDE_BETS, ...MAIN_BETS].map(bet => bet.id);
const wholeDollars = (value) => {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '−' : rounded > 0 ? '+' : ''}$${Math.abs(rounded).toLocaleString('en-US')}`;
};
const edgePercent = value => `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(2)}%`;
const sigma = value => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}σ`;
const tone = value => (value > 0 ? 'is-positive' : value < 0 ? 'is-negative' : '');

// How the simulation's wagers came out against what the shoe said they were
// worth when they were placed.
export function BaccaratSimStats({ onClose, simStats, simulating, onClear }) {
  useEscape(onClose);
  const lines = WAGER_ORDER.filter(id => simStats.bets[id]).map(id => ({ id, ...simStats.bets[id] }));
  const total = simTotals(simStats);
  const luck = luckSigma(total);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="study-drawer settings-drawer bac-drawer bac-guide" role="dialog" aria-modal="true" aria-label="Simulation results">
        <div className="study-header">
          <h2>Simulation results</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close simulation results">✕</button>
        </div>
        <div className="settings-content">
          {lines.length === 0 ? (
            <section>
              <p className="settings-note">
                {simStats.coups > 0
                  ? `${simStats.coups.toLocaleString()} coups simulated and no count has reached its trigger yet.`
                  : 'Nothing simulated yet. Switch Simulate on and the results build up here.'}
              </p>
            </section>
          ) : (
            <>
              <section>
                <h3>{simulating ? 'Running' : 'So far'}</h3>
                <div className="profile-stats is-session">
                  <div><span>Coups</span><strong>{simStats.coups.toLocaleString()}</strong></div>
                  <div><span>Staked</span><strong>${Math.round(total.staked).toLocaleString()}</strong></div>
                  <div><span>Realized</span><strong className={tone(total.pnl)}>{wholeDollars(total.pnl)}</strong></div>
                  <div><span>Expected</span><strong className={tone(total.ev)}>{wholeDollars(total.ev)}</strong></div>
                  <div><span>Against expected</span><strong className={tone(total.pnl - total.ev)}>{wholeDollars(total.pnl - total.ev)}</strong></div>
                  <div><span>Luck</span><strong className={tone(luck)}>{sigma(luck)}</strong></div>
                </div>
              </section>
              <section>
                <h3>Hits</h3>
                <table className="bac-ramp bac-sim-table">
                  <thead>
                    <tr>
                      <th scope="col">Bet</th>
                      <th scope="col">Bets</th>
                      <th scope="col">Hits</th>
                      <th scope="col">Expected hits</th>
                      <th scope="col">Hit rate</th>
                      <th scope="col">Expected rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(line => (
                      <tr key={line.id}>
                        <th scope="row">{WAGER_NAMES[line.id]}</th>
                        <td>{line.bets.toLocaleString()}</td>
                        <td className={tone(line.hits - line.expectedHits)}>{line.hits.toLocaleString()}</td>
                        <td>{line.expectedHits.toFixed(1)}</td>
                        <td>{((line.hits / line.bets) * 100).toFixed(1)}%</td>
                        <td>{((line.expectedHits / line.bets) * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section>
                <h3>Profit and loss</h3>
                <table className="bac-ramp bac-sim-table">
                  <thead>
                    <tr>
                      <th scope="col">Bet</th>
                      <th scope="col">Realized</th>
                      <th scope="col">Expected</th>
                      <th scope="col">Edge</th>
                      <th scope="col">Expected edge</th>
                      <th scope="col">Luck</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...lines, { id: 'total', ...total }].map(line => (
                      <tr key={line.id} className={line.id === 'total' ? 'is-total' : ''}>
                        <th scope="row">{line.id === 'total' ? 'Total' : WAGER_NAMES[line.id]}</th>
                        <td className={tone(line.pnl)}>{wholeDollars(line.pnl)}</td>
                        <td className={tone(line.ev)}>{wholeDollars(line.ev)}</td>
                        <td className={tone(line.pnl)}>{edgePercent(line.pnl / line.staked)}</td>
                        <td className={tone(line.ev)}>{edgePercent(line.ev / line.staked)}</td>
                        <td className={tone(luckSigma(line))}>{sigma(luckSigma(line))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="settings-note">
                  Expected is the exact edge of the shoe at the moment of each bet, times the stake. Luck is how far the
                  result sits from that in standard deviations, and anything inside two is ordinary. The total treats
                  the bets as independent, though Cover All wins together with the bets it covers.
                </p>
                <button className="settings-export is-danger" onClick={onClear} disabled={simulating}>
                  Clear results
                </button>
              </section>
            </>
          )}
        </div>
        <div className="drawer-done-bar">
          <button className="drawer-done" onClick={onClose}>Done</button>
        </div>
      </aside>
    </>
  );
}

const useEscape = (onClose) => {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
};

function Toggle({ label, description, checked, onChange }) {
  return (
    <label className="setting-row">
      <span className="setting-copy">
        <strong>{label}</strong>
        <span>{description}</span>
      </span>
      <span className={`switch ${checked ? 'is-on' : ''}`}>
        <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
        <i aria-hidden="true" />
      </span>
    </label>
  );
}

function Choice({ label, options, value, onChange, disabled = false, className = 'is-pair' }) {
  return (
    <div className="rule-field">
      <span className="pace-label">{label}</span>
      <div className={`pace-options ${className}`} role="radiogroup" aria-label={label}>
        {options.map(([optionValue, title, detail]) => (
          <button
            key={String(optionValue)}
            type="button"
            role="radio"
            aria-checked={value === optionValue}
            className={value === optionValue ? 'is-selected' : ''}
            disabled={disabled}
            onClick={() => onChange(optionValue)}
          >
            {title}
            {detail && <small>{detail}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

const formatSigned = value => `${value >= 0 ? '+' : '−'}$${Math.abs(Math.round(value)).toLocaleString()}`;

export function BaccaratSettings({
  onClose,
  rules,
  onRulesChange,
  locked,
  dealMs,
  dealSpeeds,
  onDealMsChange,
  showExact,
  onShowExactChange,
  soundEnabled,
  onSoundChange,
  stats,
  onResetSession,
  gameSwitch = null,
}) {
  useEscape(onClose);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="study-drawer settings-drawer bac-drawer" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="study-header">
          <h2>Settings</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close settings">✕</button>
        </div>
        <div className="settings-content">
          {gameSwitch && (
            <section className="settings-game">
              <h3>Game</h3>
              {gameSwitch}
            </section>
          )}
          <section>
            <h3>Session</h3>
            <div className="profile-stats is-session">
              <div><span>Bankroll</span><strong>${Math.round(stats.bankroll).toLocaleString()}</strong></div>
              <div><span>P&amp;L</span><strong className={stats.pnl >= 0 ? 'is-positive' : 'is-negative'}>{formatSigned(stats.pnl)}</strong></div>
              <div><span>Coups</span><strong>{stats.coups}</strong></div>
              <div><span>Bet calls</span><strong>{stats.accuracy === null ? '—' : `${stats.accuracy}%`}</strong></div>
              <div><span>Buy-ins</span><strong>${Math.round(stats.buyIns).toLocaleString()}</strong></div>
              <div><span>Calls missed</span><strong>{stats.missed}</strong></div>
            </div>
            {!confirmReset ? (
              <button className="settings-export is-danger" onClick={() => setConfirmReset(true)} disabled={locked}>
                Reset session
              </button>
            ) : (
              <div className="reset-confirm">
                <span>Bankroll back to $10,000, stats cleared, fresh shoe.</span>
                <div>
                  <button className="settings-export is-danger" onClick={() => { setConfirmReset(false); onResetSession(); }}>
                    Reset
                  </button>
                  <button className="settings-export" onClick={() => setConfirmReset(false)}>Keep playing</button>
                </div>
              </div>
            )}
          </section>

          <section>
            <h3>Table rules</h3>
            <Choice
              label="Decks"
              className="is-pair is-decks"
              options={DECK_CHOICES.map(decks => [decks, `${decks} decks`])}
              value={rules.decks}
              onChange={decks => onRulesChange({ decks })}
              disabled={locked}
            />
            <Choice
              label="Cut card, cards from the end"
              className="is-seats"
              options={CUT_CARD_CHOICES.map(cut => [cut, String(cut), cut === 14 ? 'Standard' : cut === 26 ? 'Half deck' : 'One deck'])}
              value={rules.cutCards}
              onChange={cutCards => onRulesChange({ cutCards })}
              disabled={locked}
            />
            <Choice
              label="Banker wins"
              options={[[false, '5% commission', 'Pays 0.95 to 1'], [true, 'Commission free', '3-card 7 pushes']]}
              value={rules.commissionFree}
              onChange={commissionFree => onRulesChange({ commissionFree })}
              disabled={locked}
            />
            <Choice
              label="Blazing 7s, two-card 7s"
              options={BLAZING_TWO_CARD_CHOICES.map(pays => [pays, `${pays} to 1`, pays === 50 ? '7.78% house edge' : '16.75% house edge'])}
              value={rules.blazingTwoCardPays}
              onChange={blazingTwoCardPays => onRulesChange({ blazingTwoCardPays })}
              disabled={locked}
            />
            <p className="settings-note">
              Changing decks or the cut card starts a new shoe. Side bet maximum and the Kelly bankroll are in the count guide.
            </p>
          </section>

          <section>
            <h3>Training</h3>
            <Choice
              label="Deal speed, per card"
              className="is-seats bac-speed"
              options={dealSpeeds.map(value => [value, `${(value / 1000).toFixed(1)}s`])}
              value={dealMs}
              onChange={onDealMsChange}
            />
            <Toggle
              label="Exact edge beside the count"
              description="Shows the true edge worked out from every unseen card, next to what the count says."
              checked={showExact}
              onChange={onShowExactChange}
            />
            <Toggle
              label="Table sounds"
              description="Card, chip and payout sounds."
              checked={soundEnabled}
              onChange={onSoundChange}
            />
          </section>
        </div>
        <div className="drawer-done-bar">
          <button className="drawer-done" onClick={onClose}>Done</button>
        </div>
      </aside>
    </>
  );
}

const level = tags => Math.max(...tags.map(Math.abs));

export function BaccaratGuide({
  onClose,
  rules,
  counting,
  onToggleCounting,
  systemChoices,
  onSystemChange,
  ramp,
  onRampChange,
}) {
  useEscape(onClose);
  const [openBet, setOpenBet] = useState(() => counting[0] ?? 'coverAll');

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="study-drawer settings-drawer bac-drawer bac-guide" role="dialog" aria-modal="true" aria-label="Count guide">
        <div className="study-header">
          <h2>Count guide</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close count guide">✕</button>
        </div>
        <div className="settings-content">
          <section>
            <p className="settings-note is-lead">
              Every card turned over adds its tag to the running count. Divide by the decks left in the shoe for the
              true count, and bet the side wager only at or above its trigger. A positive tag means the bet improves
              when that card is gone.
            </p>
          </section>

          <section>
            <h3>Bet sizing</h3>
            <div className="bac-ramp-fields">
              <label>
                <span>Bankroll</span>
                <span className="control-input has-prefix">
                  <b>$</b>
                  <NumberField
                    aria-label="Kelly bankroll"
                    min="1000"
                    max="10000000"
                    step="5000"
                    value={ramp.bankroll}
                    onCommit={bankroll => onRampChange({ bankroll })}
                    clamp={amount => Math.min(10000000, Math.max(1000, Math.round(amount)))}
                  />
                </span>
              </label>
              <label>
                <span>Side bet max</span>
                <span className="control-input has-prefix">
                  <b>$</b>
                  <NumberField
                    aria-label="Side bet maximum"
                    min="5"
                    max="10000"
                    step="25"
                    value={ramp.maxBet}
                    onCommit={maxBet => onRampChange({ maxBet })}
                    clamp={amount => Math.min(10000, Math.max(5, Math.round(amount)))}
                  />
                </span>
              </label>
            </div>
            <Choice
              label="Kelly fraction"
              className="is-seats bac-speed"
              options={KELLY_FRACTIONS.map(fraction => [fraction, fraction === 1 ? 'Full' : `${fraction * 100}%`])}
              value={ramp.fraction}
              onChange={fraction => onRampChange({ fraction })}
            />
            <Choice
              label="Round bets to"
              className="is-seats"
              options={[[5, '$5'], [25, '$25'], [100, '$100']]}
              value={ramp.step}
              onChange={step => onRampChange({ step })}
            />
          </section>

          {SIDE_BETS.map((bet) => {
            const profile = getBetProfile(bet.id, rules.decks);
            const systems = getSystems(bet.id, rules.decks);
            const system = getSystem(bet.id, systemChoices[bet.id], rules.decks);
            const recommended = getRecommendedSystemId(bet.id, rules.decks);
            const trigger = getTrigger(system, rules);
            const isOpen = openBet === bet.id;
            const isCounted = counting.includes(bet.id);
            const alternate = bet.id === 'blazing7' && rules.blazingTwoCardPays === 40;
            const value = alternate ? system.value40 : system.value;
            const allRows = rampRows(system, rules, ramp).filter(row => row.from >= trigger - 2);
            // Once the ramp reaches the table maximum, the rest is one row.
            const capIndex = allRows.findIndex((row, index) => row.bet >= ramp.maxBet && allRows.slice(index).every(later => later.bet >= ramp.maxBet));
            const rows = capIndex >= 0 && capIndex < allRows.length - 1
              ? [...allRows.slice(0, capIndex), (() => {
                const tail = allRows.slice(capIndex);
                const share = tail.reduce((sum, row) => sum + row.share, 0);
                return {
                  ...tail[0],
                  edge: tail.reduce((sum, row) => sum + row.edge * row.share, 0) / share,
                  isLast: true,
                  share,
                };
              })()]
              : allRows;
            return (
              <section key={bet.id} className={`bac-guide-bet ${isOpen ? 'is-open' : ''}`}>
                <div className="bac-guide-head">
                  <button type="button" className="bac-guide-title" aria-expanded={isOpen} onClick={() => setOpenBet(isOpen ? null : bet.id)}>
                    <h3>{bet.name}</h3>
                    <span>{bet.rule}. Pays {bet.pays(rules)}.</span>
                  </button>
                  <button
                    type="button"
                    className={`bac-guide-toggle ${isCounted ? 'is-selected' : ''}`}
                    aria-pressed={isCounted}
                    onClick={() => onToggleCounting(bet.id)}
                  >
                    {isCounted ? 'Counting' : 'Count it'}
                  </button>
                </div>

                <div className="bac-tags" role="img" aria-label={`${system.name} tags`}>
                  {RANK_SHORT.map((rank, v) => (
                    <span key={rank} className={system.tags[v] > 0 ? 'is-plus' : system.tags[v] < 0 ? 'is-minus' : ''}>
                      <em>{rank === 'T' ? '10-K' : rank}</em>
                      <b>{system.tags[v] ? formatCount(system.tags[v]) : '0'}</b>
                    </span>
                  ))}
                </div>
                <p className="bac-guide-line">
                  Bet at true <strong>{formatCount(trigger, 1)}</strong> or higher
                  {' · '}earns <strong>{value.toFixed(2)}</strong> units per 100 coups flat betting
                  {!alternate && <> · {Math.round((system.value / profile.perfectValue) * 100)}% of perfect play</>}
                </p>

                {isOpen && (
                  <>
                    <div className="bac-systems" role="radiogroup" aria-label={`${bet.name} count`}>
                      {systems.map(option => (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={option.id === system.id}
                          className={option.id === system.id ? 'is-selected' : ''}
                          onClick={() => onSystemChange(bet.id, option.id)}
                        >
                          <span>
                            {option.name}
                            {option.id === recommended && <i>Recommended</i>}
                          </span>
                          <small>
                            Level {level(option.tags)} · {(alternate ? option.value40 : option.value).toFixed(2)} u/100
                            {!alternate && ` · ${Math.round((option.value / profile.perfectValue) * 100)}%`}
                          </small>
                        </button>
                      ))}
                    </div>
                    <table className="bac-ramp">
                      <thead>
                        <tr>
                          <th scope="col">True count</th>
                          <th scope="col">Edge</th>
                          <th scope="col">Share of coups</th>
                          <th scope="col">Bet</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(row => (
                          <tr key={row.from} className={row.bet > 0 ? 'is-go' : ''}>
                            <th scope="row">
                              {row.isLast ? `${formatCount(row.from, 1)} and up` : `${formatCount(row.from, 1)} to ${formatCount(row.from + 0.5, 1)}`}
                            </th>
                            <td className={row.edge > 0 ? 'is-positive' : 'is-negative'}>
                              {row.edge >= 0 ? '+' : '−'}{Math.abs(row.edge * 100).toFixed(2)}%
                            </td>
                            <td>{(row.share * 100).toFixed(2)}%</td>
                            <td><strong>{row.bet > 0 ? `$${row.bet.toLocaleString()}` : '—'}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </section>
            );
          })}

          <section>
            <p className="settings-note">
              Edges are measured by playing {rules.decks}-deck shoes to a cut card 14 from the end and working out the
              exact expectation before every coup. Bets use {ramp.fraction === 1 ? 'full' : `${ramp.fraction * 100}%`} Kelly
              on each wager alone. Cover All and the bets it covers win together, so stake less on each when you play
              several at once.
            </p>
          </section>
        </div>
        <div className="drawer-done-bar">
          <button className="drawer-done" onClick={onClose}>Done</button>
        </div>
      </aside>
    </>
  );
}
