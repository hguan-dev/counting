import { useEffect, useMemo, useRef, useState } from 'react';
import { Shoe } from '../models/Shoe';
import PlayingCard from '../components/PlayingCard';
import BankrollScore from '../components/BankrollScore';
import ShoeTray from '../components/ShoeTray';
import DealerShoe from '../components/DealerShoe';
import ChipRack from '../components/ChipRack';
import NumberField from '../components/NumberField';
import useTableSounds from '../hooks/useTableSounds';
import { BaccaratGuide, BaccaratSettings, BaccaratSimStats } from './BaccaratDrawers.jsx';
import {
  dealCoup,
  handTotal,
  MAIN_BETS,
  normalizeBaccaratRules,
  pointValue,
  settleWager,
  SIDE_BET_IDS,
  SIDE_BETS,
  WAGER_IDS,
} from './engine.js';
import { coupProbabilities, freshShoeCounts } from './exactEv.js';
import {
  edgeAt,
  formatCount,
  getSystem,
  getTrigger,
  kellyBet,
  normalizeRamp,
  normalizeSystemChoices,
  runningCount,
  trueCount,
  varianceAt,
} from './counts.js';
import { loadBaccaratState, saveBaccaratState } from './persistence.js';
import {
  coupOutlook,
  emptySimStats,
  normalizeSimStats,
  recordSimCoup,
  SIM_MAIN_MODES,
  SIM_STAKE,
  simWagers,
} from './simStats.js';
import './baccarat.css';

const STARTING_BANKROLL = 10000;
const MAIN_BET_MAX = 10000;
const DEAL_SPEEDS_MS = [300, 500, 800, 1100];
const DEFAULT_DEAL_MS = 800;
// Simulation mode: cards as fast as they can still be read.
const SIM_CARD_MS = 25;
const SIM_SETTLE_MS = 40;
const SIM_PAUSE_MS = 110;
const EMPTY_SEEN = () => Array(10).fill(0);
const EMPTY_BETS = () => Object.fromEntries(WAGER_IDS.map(id => [id, 0]));
const BET_NAMES = Object.fromEntries([...SIDE_BETS, ...MAIN_BETS].map(bet => [bet.id, bet.name]));

const chipColor = (amount) => {
  if (amount >= 1000) return '#f39c12';
  if (amount >= 500) return '#8e7cc3';
  if (amount >= 100) return '#1c1c1c';
  if (amount >= 25) return '#27ae60';
  if (amount >= 5) return '#c0392b';
  return '#e84393';
};

const money = (value) => {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
  });
};
const signedMoney = value => `${value >= 0 ? '+' : '−'}$${money(Math.abs(value))}`;
const percent = value => `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(2)}%`;

const buildShoe = rules => new Shoe(rules.decks, 1 - rules.cutCards / (rules.decks * 52));

// A fresh shoe opens the way a dealer opens it: the first card is turned
// over, and that many cards are burned face down.
const openShoe = (shoe) => {
  shoe.buildAndShuffle();
  const card = shoe.draw();
  const burned = pointValue(card) || 10;
  for (let i = 0; i < burned; i++) shoe.draw();
  const seen = EMPTY_SEEN();
  seen[pointValue(card)] = 1;
  return { burn: { burned, card }, seen };
};

export default function BaccaratTable({ renderGameSwitch = null }) {
  const [restored] = useState(loadBaccaratState);
  const [rules, setRules] = useState(() => normalizeBaccaratRules(restored?.rules));
  const shoeRef = useRef(null);
  const openingRef = useRef(null);
  if (!shoeRef.current) {
    shoeRef.current = buildShoe(rules);
    openingRef.current = openShoe(shoeRef.current);
  }

  const [seen, setSeen] = useState(() => openingRef.current.seen);
  const [burn, setBurn] = useState(() => openingRef.current.burn);
  const [bankroll, setBankroll] = useState(() => (
    Number.isFinite(restored?.bankroll) && restored.bankroll >= 0 ? restored.bankroll : STARTING_BANKROLL
  ));
  const [buyIns, setBuyIns] = useState(() => (Number.isFinite(restored?.buyIns) ? restored.buyIns : 0));
  const [bets, setBets] = useState(() => Object.fromEntries(WAGER_IDS.map(id => [id, Number(restored?.bets?.[id]) || 0])));
  const [selectedSpot, setSelectedSpot] = useState(() => (
    WAGER_IDS.includes(restored?.selectedSpot) ? restored.selectedSpot : 'coverAll'
  ));
  const [counting, setCounting] = useState(() => (
    Array.isArray(restored?.counting)
      ? restored.counting.filter(id => SIDE_BET_IDS.includes(id))
      : ['coverAll', 'fortune7']
  ));
  const [systemChoices, setSystemChoices] = useState(() => normalizeSystemChoices(restored?.systemChoices, rules.decks));
  const [ramp, setRamp] = useState(() => normalizeRamp(restored?.ramp));
  const [dealMs, setDealMs] = useState(() => (DEAL_SPEEDS_MS.includes(restored?.dealMs) ? restored.dealMs : DEFAULT_DEAL_MS));
  const [showExact, setShowExact] = useState(() => restored?.showExact !== false);
  const [stats, setStats] = useState(() => ({
    calls: 0, coups: 0, missed: 0, ...(restored?.stats || {}),
  }));

  const [gameState, setGameState] = useState('betting');
  const [round, setRound] = useState(null);
  const [shoeDone, setShoeDone] = useState(false);
  const [showCount, setShowCount] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showReload, setShowReload] = useState(false);
  const [reloadAmount, setReloadAmount] = useState(5000);
  const [notice, setNotice] = useState(null);
  const noticeTimerRef = useRef(null);
  const { playSound: playTableSound, setSoundEnabled, soundEnabled } = useTableSounds();
  const [simulating, setSimulating] = useState(false);
  const manualBetsRef = useRef(null);
  const [simStats, setSimStats] = useState(() => normalizeSimStats(restored?.simStats));
  const [showSimStats, setShowSimStats] = useState(false);
  const [simMain, setSimMain] = useState(() => (
    SIM_MAIN_MODES.some(mode => mode.id === restored?.simMain) ? restored.simMain : 'none'
  ));
  // The table stays quiet while the simulation runs.
  const playSound = (name) => { if (!simulating) playTableSound(name); };

  const shoe = shoeRef.current;
  const dealing = gameState === 'dealing';
  const unrevealed = round && dealing ? round.coup.sequence.length - round.shown : 0;
  const cardsInShoe = shoe.cards.length + unrevealed;
  const totalBet = WAGER_IDS.reduce((sum, id) => sum + (bets[id] || 0), 0);

  const showNotice = (text) => {
    window.clearTimeout(noticeTimerRef.current);
    setNotice({ key: Date.now(), text });
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3600);
  };
  useEffect(() => () => window.clearTimeout(noticeTimerRef.current), []);

  useEffect(() => {
    saveBaccaratState({
      bankroll: dealing && round ? bankroll + round.staked : bankroll,
      bets: manualBetsRef.current || bets, buyIns, counting, dealMs, ramp, rules, selectedSpot, showExact, simMain, simStats, stats, systemChoices,
    });
  }, [bankroll, bets, buyIns, counting, dealing, dealMs, ramp, round, rules, selectedSpot, showExact, simMain, simStats, stats, systemChoices]);

  // Every count in play, read off the cards turned over so far.
  const countViews = useMemo(() => SIDE_BETS.map((bet) => {
    const system = getSystem(bet.id, systemChoices[bet.id], rules.decks);
    const running = runningCount(system.tags, seen);
    const tc = trueCount(running, cardsInShoe);
    const trigger = getTrigger(system, rules);
    const edge = edgeAt(system, tc, rules);
    return {
      active: counting.includes(bet.id),
      bet,
      edge,
      playable: tc >= trigger,
      running,
      suggested: tc >= trigger ? kellyBet(edge, varianceAt(system, tc), ramp) : 0,
      system,
      tc,
      trigger,
    };
  }), [cardsInShoe, counting, ramp, rules, seen, systemChoices]);
  const activeCounts = countViews.filter(view => view.active);

  // What the exact composition of the shoe says about the next coup.
  const outlook = useMemo(() => {
    const fresh = freshShoeCounts(rules.decks);
    const probabilities = coupProbabilities(fresh.map((count, v) => Math.max(0, count - seen[v])));
    return probabilities ? coupOutlook(probabilities, rules) : null;
  }, [rules, seen]);
  const exactEvs = outlook?.evs ?? null;

  const spotMax = id => (SIDE_BET_IDS.includes(id) ? ramp.maxBet : MAIN_BET_MAX);

  const setBet = (id, amount) => {
    if (gameState !== 'betting' || simulating) return;
    const next = Math.max(0, Math.min(spotMax(id), Math.round(amount * 2) / 2));
    if (next > (bets[id] || 0) && totalBet - (bets[id] || 0) + next > bankroll) {
      showNotice(`Not enough in your bankroll for $${money(next)} on ${BET_NAMES[id]}.`);
      return;
    }
    if (next !== (bets[id] || 0)) playSound('chips');
    setBets(current => ({ ...current, [id]: next }));
  };

  const addChip = (denomination, id = selectedSpot) => {
    if (!WAGER_IDS.includes(id)) return;
    if ((bets[id] || 0) >= spotMax(id)) {
      showNotice(`${BET_NAMES[id]} is at the $${money(spotMax(id))} maximum.`);
      return;
    }
    setSelectedSpot(id);
    setBet(id, (bets[id] || 0) + denomination);
  };

  const clearBets = () => {
    if (gameState !== 'betting' || simulating || totalBet === 0) return;
    playSound('chips');
    setBets(EMPTY_BETS());
  };

  const startNewShoe = () => {
    const opening = openShoe(shoe);
    setSeen(opening.seen);
    setBurn(opening.burn);
    setShoeDone(false);
    setRound(null);
    playSound('deal');
    showNotice(`New shoe. Burn card ${opening.burn.card.value}${opening.burn.card.suit}, ${opening.burn.burned} burned face down.`);
  };

  // `autoBets` is the simulation's wager sheet. Without it the chips on the
  // felt are dealt and the bet calls are graded.
  const deal = (autoBets = null) => {
    if (gameState !== 'betting') return;
    if (shoeDone) {
      startNewShoe();
      return;
    }
    const wagers = autoBets || bets;
    const staked = WAGER_IDS.reduce((sum, id) => sum + (wagers[id] || 0), 0);
    if (staked > bankroll) {
      showNotice('Your wagers are more than your bankroll. Take some chips back or add funds.');
      return;
    }

    // Grade the call on every count in play: bet at or above the trigger,
    // sit out below it.
    const missed = autoBets ? [] : activeCounts.filter(view => ((bets[view.bet.id] || 0) > 0) !== view.playable);
    if (!autoBets && activeCounts.length > 0) {
      setStats(current => ({
        ...current,
        calls: current.calls + activeCounts.length,
        missed: current.missed + missed.length,
      }));
    }
    if (missed.length > 0) {
      showNotice(missed.map(view => (
        view.playable
          ? `${view.bet.name} was a bet at true ${formatCount(view.tc, 1)} (bet from ${formatCount(view.trigger, 1)}).`
          : `${view.bet.name} was not a bet at true ${formatCount(view.tc, 1)} (bet from ${formatCount(view.trigger, 1)}).`
      )).join(' '));
    }

    const lastCoup = shoe.cards.length <= rules.cutCards;
    const coup = dealCoup(() => shoe.draw());
    playSound('deal');
    setBankroll(current => current - staked);
    setRound({
      bets: { ...wagers }, coup, id: Date.now(), lastCoup, outlook: autoBets ? outlook : null, results: null, shown: 0, staked,
    });
    setGameState('dealing');
  };

  // Simulation: each counted side bet whenever its true count is at or past
  // the trigger, at a flat stake. The main bet is either left alone or put on
  // Banker for a random half of the coups.
  const stopSimulation = () => {
    setSimulating(false);
    if (manualBetsRef.current) setBets(manualBetsRef.current);
    manualBetsRef.current = null;
  };

  const toggleSimulation = () => {
    if (simulating) {
      stopSimulation();
      return;
    }
    manualBetsRef.current = bets;
    setSimulating(true);
  };

  const simStepRef = useRef(null);
  simStepRef.current = () => {
    if (shoeDone) {
      startNewShoe();
      return;
    }
    const autoBets = simWagers({
      mainMode: simMain,
      maxBet: ramp.maxBet,
      playable: activeCounts.filter(view => view.playable).map(view => view.bet.id),
    });
    const needed = WAGER_IDS.reduce((sum, id) => sum + autoBets[id], 0);
    if (needed > bankroll) {
      stopSimulation();
      showNotice(`Simulation stopped. The bankroll cannot cover the next $${money(needed)} in wagers.`);
      return;
    }
    setBets(autoBets);
    deal(autoBets);
  };

  useEffect(() => {
    if (!simulating || gameState !== 'betting') return undefined;
    const timer = window.setTimeout(() => simStepRef.current(), round ? SIM_PAUSE_MS : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulating, gameState, shoeDone, round?.id]);

  // Turn the cards over one at a time, then settle.
  useEffect(() => {
    if (gameState !== 'dealing' || !round) return undefined;
    const { sequence } = round.coup;
    if (round.shown < sequence.length) {
      const timer = window.setTimeout(() => {
        const value = pointValue(sequence[round.shown].card);
        playSound('card');
        setSeen(current => current.map((count, v) => (v === value ? count + 1 : count)));
        setRound(current => ({ ...current, shown: current.shown + 1 }));
      }, simulating ? SIM_CARD_MS : round.shown === 0 ? 120 : dealMs);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      const results = {};
      let returned = 0;
      let net = 0;
      WAGER_IDS.forEach((id) => {
        const stake = round.bets[id] || 0;
        if (!stake) return;
        const perUnit = settleWager(id, round.coup, rules);
        results[id] = stake * perUnit;
        returned += stake + stake * perUnit;
        net += stake * perUnit;
      });
      if (round.staked > 0) playSound(net > 0 ? 'win' : net < 0 ? 'loss' : 'chips');
      setBankroll(current => current + returned);
      setRound(current => ({ ...current, net, results }));
      setStats(current => ({ ...current, coups: current.coups + 1 }));
      if (round.outlook) setSimStats(current => recordSimCoup(current, round.bets, round.coup, round.outlook, rules));
      if (round.lastCoup) setShoeDone(true);
      setGameState('betting');
    }, simulating ? SIM_SETTLE_MS : Math.min(650, dealMs));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, round?.id, round?.shown]);

  const changeRules = (changes) => {
    if (gameState !== 'betting') return;
    const next = normalizeBaccaratRules({ ...rules, ...changes });
    setRules(next);
    if (next.decks !== rules.decks || next.cutCards !== rules.cutCards) {
      shoe.decks = next.decks;
      shoe.penetration = 1 - next.cutCards / (next.decks * 52);
      setSystemChoices(current => normalizeSystemChoices(current, next.decks));
      startNewShoe();
    }
  };

  const resetSession = () => {
    if (gameState !== 'betting') return;
    setBankroll(STARTING_BANKROLL);
    setBuyIns(0);
    setBets(EMPTY_BETS());
    setStats({ calls: 0, coups: 0, missed: 0 });
    setSimStats(emptySimStats());
    startNewShoe();
  };

  const addFunds = () => {
    const amount = Math.min(1000000, Math.max(1, Math.round(reloadAmount)));
    setBankroll(current => current + amount);
    setBuyIns(current => current + amount);
    setShowReload(false);
    playSound('chips');
  };

  const toggleCounting = id => setCounting(current => (
    current.includes(id) ? current.filter(item => item !== id) : SIDE_BET_IDS.filter(item => item === id || current.includes(item))
  ));

  const keyRef = useRef(null);
  keyRef.current = (event) => {
    if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
    if (event.metaKey || event.ctrlKey || event.altKey || showGuide || showSettings || showSimStats) return;
    const key = event.key.toLowerCase();
    if (key === 'c') setShowCount(current => !current);
    else if (key === 's') toggleSimulation();
    else if (key === ' ' || key === 'enter') {
      if (event.target instanceof HTMLElement && event.target.tagName === 'BUTTON') return;
      event.preventDefault();
      if (!simulating) deal();
    }
  };
  useEffect(() => {
    const onKeyDown = event => keyRef.current?.(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const shownCards = round ? round.coup.sequence.slice(0, round.shown) : [];
  const playerCards = shownCards.filter(entry => entry.side === 'player').map(entry => entry.card);
  const bankerCards = shownCards.filter(entry => entry.side === 'banker').map(entry => entry.card);
  const settled = Boolean(round?.results);
  const winner = settled ? round.coup.winner : null;
  const hits = settled
    ? SIDE_BETS.filter(bet => bet.id !== 'coverAll' && settleWager(bet.id, round.coup, rules) > 0).map(bet => bet.name)
    : [];
  const sessionPnl = bankroll + (dealing && round ? round.staked : 0) - STARTING_BANKROLL - buyIns;
  const accuracy = stats.calls > 0 ? Math.round(((stats.calls - stats.missed) / stats.calls) * 100) : null;
  const totalCards = rules.decks * 52;

  const renderSpot = (bet) => {
    const isSide = SIDE_BET_IDS.includes(bet.id);
    const stake = dealing || settled ? (round?.bets[bet.id] || 0) : 0;
    const amount = bets[bet.id] || 0;
    const result = settled ? round.results[bet.id] : undefined;
    const view = isSide ? countViews.find(item => item.bet.id === bet.id) : null;
    const outcome = result === undefined ? '' : result > 0 ? 'is-win' : result < 0 ? 'is-loss' : 'is-push';
    const hit = settled && settleWager(bet.id, round.coup, rules) > 0;
    return (
      <div
        key={bet.id}
        role="button"
        tabIndex={0}
        data-bet-target={WAGER_IDS.indexOf(bet.id)}
        className={`bac-spot is-${bet.id} ${selectedSpot === bet.id ? 'is-selected' : ''} ${outcome} ${hit ? 'is-hit' : ''} ${settled && !hit ? 'is-miss' : ''}`}
        aria-pressed={selectedSpot === bet.id}
        aria-label={`${bet.name}, pays ${bet.pays(rules)}${amount ? `, $${money(amount)} wagered` : ''}`}
        onClick={() => setSelectedSpot(bet.id)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setSelectedSpot(bet.id); }
        }}
      >
        <span className="bac-spot-copy">
          <span className="bac-spot-name">{bet.name}</span>
          {bet.rule && <span className="bac-spot-rule">{bet.rule}</span>}
          <span className="bac-spot-pays">Pays {bet.pays(rules)}</span>
        </span>
        <span className="bac-spot-stake">
          {showCount && view?.active && (
            <span className={`bac-spot-count ${view.playable ? 'is-go' : ''}`}>
              {view.playable ? 'Bet' : 'Wait'} {formatCount(view.tc, 1)}
            </span>
          )}
          {amount > 0 ? (
            <button
              type="button"
              className="bac-chip"
              style={{ '--chip-color': chipColor(amount) }}
              disabled={gameState !== 'betting' || simulating}
              aria-label={`Remove the $${money(amount)} wager on ${bet.name}`}
              title="Tap to take this wager back"
              onClick={(event) => { event.stopPropagation(); setBet(bet.id, 0); }}
            >
              ${money(amount)}
            </button>
          ) : (
            <span className="bac-chip is-empty" aria-hidden="true" />
          )}
          {result !== undefined && stake > 0 && (
            <span className="bac-spot-result">{result === 0 ? 'Push' : signedMoney(result)}</span>
          )}
        </span>
      </div>
    );
  };

  const betById = Object.fromEntries([...SIDE_BETS, ...MAIN_BETS].map(bet => [bet.id, bet]));
  const renderHand = (side, label, cards) => (
    <div className={`bac-side is-${side} ${winner === side ? 'is-winner' : ''}`}>
      <div className="bac-hand">
        <div className="bac-hand-label">
          <span>{label}</span>
          <strong>{cards.length ? handTotal(cards) : ''}</strong>
        </div>
        <div className="card-row bac-cards">
          {cards.length === 0
            ? <div className="bac-card-slot" aria-hidden="true" />
            : cards.map((card, index) => <PlayingCard key={`${round.id}-${index}`} card={card} compact animateDeal={!simulating} />)}
        </div>
      </div>
      {renderSpot(betById[side])}
    </div>
  );

  const dealLabel = shoeDone ? 'Shuffle up' : totalBet > 0 ? 'Deal' : 'Deal without a bet';

  return (
    <main
      className="app-shell is-baccarat"
      style={{
        position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', color: 'var(--bone)',
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxSizing: 'border-box',
        overflow: 'hidden', userSelect: 'none',
      }}
    >
      {showGuide && (
        <BaccaratGuide
          onClose={() => setShowGuide(false)}
          rules={rules}
          counting={counting}
          onToggleCounting={toggleCounting}
          systemChoices={systemChoices}
          onSystemChange={(betId, systemId) => setSystemChoices(current => ({ ...current, [betId]: systemId }))}
          ramp={ramp}
          onRampChange={changes => setRamp(current => normalizeRamp({ ...current, ...changes }))}
        />
      )}
      {showSimStats && (
        <BaccaratSimStats
          onClose={() => setShowSimStats(false)}
          simStats={simStats}
          simulating={simulating}
          onClear={() => setSimStats(emptySimStats())}
        />
      )}
      {showSettings && (
        <BaccaratSettings
          onClose={() => setShowSettings(false)}
          rules={rules}
          onRulesChange={changeRules}
          locked={gameState !== 'betting'}
          dealMs={dealMs}
          dealSpeeds={DEAL_SPEEDS_MS}
          onDealMsChange={setDealMs}
          showExact={showExact}
          onShowExactChange={setShowExact}
          soundEnabled={soundEnabled}
          onSoundChange={setSoundEnabled}
          stats={{ ...stats, accuracy, bankroll, buyIns, pnl: sessionPnl }}
          onResetSession={resetSession}
          gameSwitch={renderGameSwitch ? renderGameSwitch({ locked: dealing }) : null}
        />
      )}

      <div className="header-bar">
        <div className="brand-lockup">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}brand/count-lab-logo.png`} alt="" />
          <div className="brand-copy">
            <h1>Count Lab</h1>
            {renderGameSwitch
              ? renderGameSwitch({ locked: dealing })
              : <span className="eyebrow">5 Treasures Baccarat</span>}
          </div>
        </div>
        <BankrollScore
          value={bankroll}
          sessionPnl={sessionPnl}
          accuracyRate={accuracy}
          reloadOpen={showReload}
          onToggleReload={() => setShowReload(current => !current)}
          onToggleSession={() => setShowSettings(true)}
        />
        <div className="header-actions">
          <button
            className={`topbar-button ${showCount ? 'is-on' : ''}`}
            onClick={() => setShowCount(current => !current)}
            aria-pressed={showCount}
          >
            <svg className="header-action-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2.5 12S6 5.6 12 5.6 21.5 12 21.5 12 18 18.4 12 18.4 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="2.7" />
            </svg>
            <span>{showCount ? 'Hide counts' : 'Counts'}</span>
          </button>
          <button className="topbar-button is-featured" onClick={() => setShowGuide(true)}>
            Count guide
          </button>
          <button
            className="topbar-button header-icon-button"
            onClick={() => setShowSettings(true)}
            aria-haspopup="dialog"
            aria-label="Open settings"
            title="Settings"
          >
            <svg className="header-action-icon is-gear" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10.3 2.5h3.4l.5 2.6c.6.2 1.2.5 1.7 .9l2.5-.9 1.7 2.9-2 1.7c.1.6.1 1.2 0 1.8l2 1.7-1.7 2.9-2.5-.9c-.5.4-1.1.7-1.7.9l-.5 2.6h-3.4l-.5-2.6c-.6-.2-1.2-.5-1.7-.9l-2.5.9-1.7-2.9 2-1.7a6.6 6.6 0 0 1 0-1.8l-2-1.7 1.7-2.9 2.5.9c.5-.4 1.1-.7 1.7-.9l.5-2.6Z" />
              <circle cx="12" cy="12" r="2.6" />
            </svg>
            <span className="sr-only">Settings</span>
          </button>
        </div>
      </div>

      {showReload && <div className="popover-scrim" onClick={() => setShowReload(false)} aria-hidden="true" />}
      {showReload && (
        <section className="session-panel" aria-label="Bankroll reload">
          <div className="reload-panel">
            <div className="reload-copy">
              <span className="eyebrow">Buy in</span>
              <strong>Add practice funds</strong>
            </div>
            <div className="reload-presets" aria-label="Reload presets">
              {[1000, 5000, 25000].map(amount => (
                <button key={amount} className={reloadAmount === amount ? 'is-selected' : ''} onClick={() => setReloadAmount(amount)}>
                  +${amount.toLocaleString()}
                </button>
              ))}
            </div>
            <label className="reload-custom" htmlFor="bac-reload-amount">
              <span>Custom</span>
              <NumberField
                id="bac-reload-amount"
                aria-label="Custom reload amount"
                min="1"
                max="1000000"
                step="1000"
                value={reloadAmount}
                onCommit={setReloadAmount}
                clamp={amount => Math.min(1000000, Math.max(1, Math.round(amount)))}
              />
            </label>
            <button className="reload-confirm" onClick={addFunds}>Add funds</button>
          </div>
        </section>
      )}

      {showCount && (
        <div className="bac-count-panel" aria-live="polite">
          {activeCounts.length === 0 ? (
            <p>No counts in play. Pick the bets you are counting below.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Count</th>
                  <th scope="col">Running</th>
                  <th scope="col">True</th>
                  <th scope="col">Bet from</th>
                  <th scope="col" className="is-optional">Count edge</th>
                  {showExact && <th scope="col">Exact edge</th>}
                  <th scope="col">Kelly bet</th>
                </tr>
              </thead>
              <tbody>
                {activeCounts.map(view => (
                  <tr key={view.bet.id} className={view.playable ? 'is-go' : ''}>
                    <th scope="row">
                      {view.bet.name}
                      <small>{view.system.name}</small>
                    </th>
                    <td><strong>{formatCount(view.running)}</strong></td>
                    <td><strong>{formatCount(view.tc, 1)}</strong></td>
                    <td>{formatCount(view.trigger, 1)}</td>
                    <td className={`is-optional ${view.edge > 0 ? 'is-positive' : 'is-negative'}`}>{percent(view.edge)}</td>
                    {showExact && (
                      <td className={exactEvs && exactEvs[view.bet.id] > 0 ? 'is-positive' : 'is-negative'}>
                        {exactEvs ? percent(exactEvs[view.bet.id]) : '—'}
                      </td>
                    )}
                    <td>
                      {view.suggested > 0 ? (
                        <button
                          type="button"
                          className="bac-suggest"
                          disabled={gameState !== 'betting' || simulating}
                          onClick={() => setBet(view.bet.id, view.suggested)}
                          title="Place this wager"
                        >
                          ${money(view.suggested)}
                        </button>
                      ) : <span className="bac-sit-out">Sit out</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="bac-count-foot">
            <span>{(cardsInShoe / 52).toFixed(1)} decks in the shoe</span>
            {burn && <span>Burn {burn.card.value}{burn.card.suit} · {burn.burned} face down</span>}
          </div>
        </div>
      )}

      <div className={`game-board is-baccarat is-${gameState}`}>
        <ShoeTray dealtFraction={1 - cardsInShoe / totalCards} decks={rules.decks} />
        <DealerShoe
          remainingFraction={cardsInShoe / totalCards}
          cutFraction={rules.cutCards / totalCards}
          decksRemaining={cardsInShoe / 52}
        />
        <ChipRack
          amount={gameState === 'betting' ? Math.max(0, bankroll - totalBet) : bankroll}
          canBet={gameState === 'betting' && !shoeDone && !simulating}
          onDropChip={(denomination, index) => addChip(denomination, WAGER_IDS[index])}
          onTapChip={denomination => addChip(denomination)}
          denominations={[1000, 500, 100, 25, 5]}
        />

        <div className="bac-table">
          {renderHand('player', 'Player', playerCards)}
          <div className="bac-centre">
            <div className="bac-verdict" role="status" aria-live="polite">
              {settled ? (
                <>
                  <strong>
                    {winner === 'tie' ? 'Tie' : `${winner === 'player' ? 'Player' : 'Banker'} wins`}
                    {`, ${round.coup.playerTotal} to ${round.coup.bankerTotal}`}
                  </strong>
                  {hits.length > 0 && <em>{hits.join(' and ')}</em>}
                  {round.staked > 0 && <b className={round.net >= 0 ? 'is-positive' : 'is-negative'}>{signedMoney(round.net)}</b>}
                </>
              ) : (
                <span>{simulating ? 'Simulating' : dealing ? 'Dealing' : shoeDone ? 'The cut card is out' : 'Place your wagers'}</span>
              )}
            </div>
            <div className="bac-treasures">
              {['fortune7', 'golden8', 'heavenly9', 'blazing7'].map(id => renderSpot(betById[id]))}
              {renderSpot(betById.coverAll)}
            </div>
          </div>
          {renderHand('banker', 'Banker', bankerCards)}
        </div>
      </div>

      {notice && (
        <div key={notice.key} className="table-notice" role="status" aria-live="polite">
          {notice.text}
        </div>
      )}

      <div className="game-controls bac-controls" aria-label="Game controls">
        <fieldset className="bac-modes">
          <legend>Counting</legend>
          <div>
            {SIDE_BETS.map(bet => (
              <button
                key={bet.id}
                type="button"
                className={counting.includes(bet.id) ? 'is-selected' : ''}
                aria-pressed={counting.includes(bet.id)}
                onClick={() => toggleCounting(bet.id)}
              >
                {bet.name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="bac-sim-group">
        <button
          type="button"
          role="switch"
          aria-checked={simulating}
          className={`bac-sim ${simulating ? 'is-on' : ''}`}
          onClick={toggleSimulation}
          title={`Each counted side bet at its trigger, $${SIM_STAKE} flat, at full speed`}
        >
          <span className="bac-sim-track" aria-hidden="true"><i /></span>
          <span className="bac-sim-copy">
            <strong>Simulate</strong>
            <small>{simulating ? `${simStats.coups.toLocaleString()} coups` : `$${SIM_STAKE} flat`}</small>
          </span>
        </button>
        <div className="bac-sim-main" role="radiogroup" aria-label="Main bet in the simulation">
          {SIM_MAIN_MODES.map(mode => (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-checked={simMain === mode.id}
              className={simMain === mode.id ? 'is-selected' : ''}
              onClick={() => setSimMain(mode.id)}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="bac-sim-stats"
          onClick={() => setShowSimStats(true)}
          aria-haspopup="dialog"
          aria-label="Open the simulation results"
          title="Simulation results"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 20V11M12 20V4M19 20v-6" />
          </svg>
          <span>Results</span>
        </button>
        </div>
        <button type="button" className="bac-clear" onClick={clearBets} disabled={gameState !== 'betting' || simulating || totalBet === 0}>
          Clear
        </button>
        <button className="deal-button" onClick={() => (simulating ? toggleSimulation() : deal())} disabled={!simulating && gameState !== 'betting'}>
          <span>{simulating ? 'Stop' : dealLabel}</span>
          <small>{simulating ? 'Running' : shoeDone ? 'New shoe' : totalBet > 0 ? `$${money(totalBet)} total` : 'Just counting'}</small>
        </button>
      </div>
    </main>
  );
}
