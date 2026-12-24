import { useEffect, useMemo, useState, useRef } from 'react';
import { Shoe } from './models/Shoe';
import { calculateTotal, getDetailedPlay } from './utils/strategyEngine';
import {
  applyEvenMoneyDecision,
  canSurrenderHand,
  canSplitHand,
  findNextPlayableHand,
  getEvenMoneyOffers,
  getInsuranceBets,
  getNaturalBlackjackSettlement,
  isNaturalBlackjack,
  splitHand,
  surrenderHand,
} from './utils/handRules';
import { GameLogger } from './utils/logger';
import CheatSheet from './components/CheatSheet';
import PopupModal from './components/PopupModal';
import GameControls from './components/GameControls';
import PlayingCard from './components/PlayingCard';
import SessionOverlay from './components/SessionOverlay';
import BankrollScore from './components/BankrollScore';
import SettingsDrawer from './components/SettingsDrawer';
import CountDrillModal from './components/CountDrillModal';
import ShoeTray from './components/ShoeTray';
import DealerShoe from './components/DealerShoe';
import ChipRack from './components/ChipRack';
import NumberField from './components/NumberField';
import useTableSounds from './hooks/useTableSounds';
import { getKeyboardCommand } from './utils/keyboardShortcuts';
import { BET_UNIT, clampWager, getTableLimits, isValidTableWager } from './utils/betSizing';
import { DEFAULT_RULES, findPreset, normalizeRules } from './utils/tableRules';
import { getSpreadBet, getSpreadSpots, normalizeBetSpread } from './utils/betSpread';
import { getCasinoSpread } from './utils/spreadPresets';
import {
  calculateRealizedPnl,
  getUnresolvedHandWager,
  STARTING_BANKROLL,
} from './utils/sessionAccounting';
import { loadSessionState, saveSessionState } from './utils/persistence';
import { loadSessionHistory, saveSessionHistory, summarizeSession } from './utils/sessionHistory';
import { computeChartEvs } from './utils/actionEv';
import { getAdvantageCurve } from './utils/advantageCurve';

const TABLE_PACE_MS = { slow: 6000, medium: 3500, fast: 2000, pro: 1200 };
const TABLE_PACES = ['manual', 'slow', 'medium', 'fast', 'pro'];
const DEAL_SPEEDS_MS = [400, 600, 800, 1000, 1200];
const DEFAULT_DEAL_MS = 800;
const AI_SEAT_COUNTS = [0, 2, 4];
const AI_SEAT_ROSTER = [
  { name: 'Lena', position: 'pre' },
  { name: 'Marcus', position: 'pre' },
  { name: 'Priya', position: 'post' },
  { name: 'Walt', position: 'post' },
];
const AI_BET_OPTIONS = [25, 25, 50, 50, 75, 100];

const getAiSeatsForCount = (count) => (
  count === 2
    ? [AI_SEAT_ROSTER[0], AI_SEAT_ROSTER[3]]
    : count === 4 ? AI_SEAT_ROSTER : []
);

const OUTCOME_LABEL = { loss: 'Loss', push: 'Push', surrender: 'Surrender', win: 'Win' };

const formatMoney = amount => `$${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

// At this true count or lower the table is not worth a bet: leave or sit out.
const LEAVE_TRUE_COUNT = -3;
// How far the count a bet is sized for may sit from the exact true count.
const BET_COUNT_TOLERANCE = 0.6;

// Length of the shuffle animation in index.css (riffle, square, cut, to the shoe).
const SHUFFLE_MS = 3050;

const getChipColor = (denom) => {
  if (denom >= 1000) return '#f39c12';
  if (denom >= 500) return '#8e7cc3';
  if (denom >= 100) return '#1c1c1c';
  if (denom >= 25) return '#27ae60';
  if (denom >= 5) return '#c0392b';
  return '#e84393';
};

const isSoft17 = (cards) => {
  if (calculateTotal(cards) !== 17) return false;
  let hardSum = 0;
  let aces = 0;
  cards.forEach(c => {
    hardSum += (c.value === 'A' ? 1 : c.numericValue);
    if (c.value === 'A') aces++;
  });
  return hardSum === 7 && aces > 0;
};

const formatCards = cards => cards.map(card => `${card.value}${card.suit}`).join(' ');

export default function App({ renderGameSwitch = null }) {
  const shoeRef = useRef(null);
  if (!shoeRef.current) {
    const initialRules = normalizeRules(loadSessionState()?.rules ?? DEFAULT_RULES);
    shoeRef.current = new Shoe(initialRules.decks, initialRules.penetration);
  }
  const loggerRef = useRef(new GameLogger());
  const handleActionRef = useRef(null);
  const keyboardActionRef = useRef(null);
  
  const [restored] = useState(loadSessionState);
  const [history, setHistory] = useState(loadSessionHistory);
  const [viewedSession, setViewedSession] = useState(null);
  const strategyStatsRef = useRef({ decisions: 0, mistakes: 0 });
  const sessionStartedRef = useRef(null);
  const [rules, setRules] = useState(() => normalizeRules(restored?.rules));
  const limits = useMemo(() => getTableLimits(rules), [rules]);
  const startingWager = Math.max(BET_UNIT, limits.min);
  const [betSpread, setBetSpread] = useState(() => normalizeBetSpread(restored?.betSpread));
  const [bankroll, setBankroll] = useState(() => (
    Number.isFinite(restored?.bankroll) && restored.bankroll >= 0 ? restored.bankroll : STARTING_BANKROLL
  ));
  const [totalBuyIns, setTotalBuyIns] = useState(() => (
    Number.isFinite(restored?.totalBuyIns) && restored.totalBuyIns >= 0 ? restored.totalBuyIns : 0
  ));
  const [spotBets, setSpotBets] = useState(() => (
    Array.isArray(restored?.spotBets) && restored.spotBets.length >= 2
      ? restored.spotBets.slice(0, 2).map(bet => (Number.isFinite(bet) ? bet : 25))
      : [25, 25]
  ));
  const [numHands, setNumHands] = useState(() => (restored?.numHands === 2 ? 2 : 1));

  // Keep the wagers legal when the table minimum changes.
  useEffect(() => {
    setSpotBets(current => (
      current.every(bet => isValidTableWager(bet, limits)) ? current : current.map(bet => clampWager(bet, limits))
    ));
  }, [limits]);
  const [showReload, setShowReload] = useState(false);
  const [showSession, setShowSession] = useState(false);
  const [reloadAmount, setReloadAmount] = useState(() => (
    Number.isFinite(restored?.reloadAmount) && restored.reloadAmount > 0 ? restored.reloadAmount : 500
  ));

  const [gameState, setGameState] = useState('betting');
  const [playerSpots, setPlayerSpots] = useState([]);
  const [activeSpotIndex, setActiveSpotIndex] = useState(0);
  const [activeSubHandIndex, setActiveSubHandIndex] = useState(0);
  const [dealerHand, setDealerHand] = useState([]);
  const [showCount, setShowCount] = useState(false);
  const [showCheatSheet, setShowCheatSheet] = useState(false);
  const [sessionHands, setSessionHands] = useState(() => (
    Array.isArray(restored?.sessionHands) ? restored.sessionHands : []
  ));
  const [strategyDecisions, setStrategyDecisions] = useState(() => (
    Number.isFinite(restored?.strategyDecisions) ? restored.strategyDecisions : 0
  ));
  const [strategyMistakes, setStrategyMistakes] = useState(() => (
    Number.isFinite(restored?.strategyMistakes) ? restored.strategyMistakes : 0
  ));
  const [showSettings, setShowSettings] = useState(false);
  const [tablePace, setTablePace] = useState(() => (
    TABLE_PACES.includes(restored?.tablePace) ? restored.tablePace : 'manual'
  ));
  const [dealMs, setDealMs] = useState(() => (
    DEAL_SPEEDS_MS.includes(restored?.dealMs) ? restored.dealMs : DEFAULT_DEAL_MS
  ));
  const [cardInFlight, setCardInFlight] = useState(false);
  const [notice, setNotice] = useState(null);
  const noticeTimerRef = useRef(null);
  const [countDrillEnabled, setCountDrillEnabled] = useState(() => (
    typeof restored?.countDrillEnabled === 'boolean' ? restored.countDrillEnabled : true
  ));
  const [countDrillStats, setCountDrillStats] = useState(() => (
    Number.isFinite(restored?.countDrillStats?.attempts)
      ? { attempts: restored.countDrillStats.attempts, exact: restored.countDrillStats.exact || 0 }
      : { attempts: 0, exact: 0 }
  ));
  const [countDrill, setCountDrill] = useState(null);
  const [aiSeatCount, setAiSeatCount] = useState(() => (
    AI_SEAT_COUNTS.includes(restored?.aiSeatCount) ? restored.aiSeatCount : 0
  ));
  const [aiPlayers, setAiPlayers] = useState([]);
  const aiPlayersRef = useRef([]);
  const aiPreDoneRef = useRef(false);
  const aiPostDoneRef = useRef(false);
  const dealMsRef = useRef(DEFAULT_DEAL_MS);
  const cardInFlightRef = useRef(false);
  // Set once the current play decision is counted, so a hint, a warning,
  // "Go back" and the final play add up to one decision and at most one mistake.
  const decisionGradedRef = useRef(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hintedAction, setHintedAction] = useState(null);
  const [insuranceBets, setInsuranceBets] = useState([]);
  const [evenMoneyQueue, setEvenMoneyQueue] = useState([]);
  
  const [warnStrategy, setWarnStrategy] = useState(() => (
    typeof restored?.warnStrategy === 'boolean' ? restored.warnStrategy : true
  ));
  const [showStrategyPopups, setShowStrategyPopups] = useState(() => (
    typeof restored?.showStrategyPopups === 'boolean' ? restored.showStrategyPopups : true
  ));
  const [warnBetSizing, setWarnBetSizing] = useState(() => (
    typeof restored?.warnBetSizing === 'boolean' ? restored.warnBetSizing : false
  ));
  const [hideTotals, setHideTotals] = useState(() => restored?.hideTotals === true);
  const [showActionEvs, setShowActionEvs] = useState(() => (
    typeof restored?.showActionEvs === 'boolean' ? restored.showActionEvs : false
  ));
  const [pendingAction, setPendingAction] = useState(null);

  const { playSound, setSoundEnabled, soundEnabled } = useTableSounds();

  dealMsRef.current = dealMs;
  strategyStatsRef.current = { decisions: strategyDecisions, mistakes: strategyMistakes };

  const syncAiPlayers = (seats) => {
    aiPlayersRef.current = seats;
    setAiPlayers(seats);
  };

  const updateAiSeat = (index, changes) => {
    const seats = aiPlayersRef.current.map((seat, seatIndex) => (
      seatIndex === index ? { ...seat, ...changes } : seat
    ));
    syncAiPlayers(seats);
  };

  // Companions play plain basic strategy on one hand: no index plays, no
  // surrender, no splits, and a double only on their first two cards.
  const getAiDecision = (cards, dealerUpCard) => getDetailedPlay(cards, dealerUpCard, 0, {
    allowDouble: cards.length === 2,
    allowSplit: false,
    allowSurrender: false,
    ignoreDeviations: true,
    rules,
  }).action;

  const playAiSeats = async (position, dealerUpCard) => {
    const delayMs = dealMsRef.current;
    for (let index = 0; index < aiPlayersRef.current.length; index++) {
      if (aiPlayersRef.current[index].position !== position) continue;
      updateAiSeat(index, { status: 'acting' });
      let cards = aiPlayersRef.current[index].cards;
      for (;;) {
        await new Promise(r => setTimeout(r, delayMs));
        const action = getAiDecision(cards, dealerUpCard);
        if (action === 'stand') break;
        const card = shoeRef.current.draw();
        shoeRef.current.visibleRunningCount += card.countValue;
        playSound('card');
        cards = [...cards, card];
        updateAiSeat(index, { cards });
        if (calculateTotal(cards) > 21 || action === 'double') break;
      }
      updateAiSeat(index, { status: 'done' });
    }
  };

  const runPreSeatTurns = async (dealerUpCard) => {
    if (!aiPlayersRef.current.length || aiPreDoneRef.current) return;
    aiPreDoneRef.current = true;
    setGameState('aiPlaying');
    await playAiSeats('pre', dealerUpCard);
  };

  const resolveAiOutcomes = (dealerCards) => {
    if (!aiPlayersRef.current.length) return;
    const dealerTotal = calculateTotal(dealerCards);
    const dealerBlackjack = dealerTotal === 21 && dealerCards.length === 2;
    syncAiPlayers(aiPlayersRef.current.map((seat) => {
      const total = calculateTotal(seat.cards);
      let outcome;
      if (total > 21) outcome = 'loss';
      else if (dealerBlackjack) outcome = total === 21 && seat.cards.length === 2 ? 'push' : 'loss';
      else if (total === 21 && seat.cards.length === 2) outcome = 'win';
      else if (dealerTotal > 21 || total > dealerTotal) outcome = 'win';
      else if (total < dealerTotal) outcome = 'loss';
      else outcome = 'push';
      return { ...seat, outcome, status: 'done' };
    }));
  };

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  // Brief on-screen message for an action the table can't take.
  const showNotice = (text) => {
    window.clearTimeout(noticeTimerRef.current);
    setNotice({ key: Date.now(), text });
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3600);
  };

  useEffect(() => () => window.clearTimeout(noticeTimerRef.current), []);

  // A casino preset sets the table rules and brings the bankroll up to that
  // casino's trip bankroll, counted as a buy-in so the session P&L holds.
  const applyPreset = (preset) => {
    setRules(current => normalizeRules({ ...current, ...preset.rules }));
    const sheet = getCasinoSpread(preset.id, aiSeatCount > 0);
    if (sheet) setBetSpread(normalizeBetSpread(sheet.spread));
    // Casino conditions: the fastest deal, cards swept at a dealer's pace,
    // and no totals printed on the felt.
    setDealMs(DEAL_SPEEDS_MS[0]);
    setTablePace('pro');
    setHideTotals(true);
    const topUp = preset.bankroll - bankroll;
    if (topUp <= 0) return;
    setBankroll(preset.bankroll);
    setTotalBuyIns(current => current + topUp);
    playSound('chips');
    loggerRef.current.log('RELOAD', `${preset.label} trip bankroll: added $${topUp} to reach $${preset.bankroll}.`);
  };

  // Heads up and with company use different casino sheets. If the spread in
  // use is still the casino's own, follow the table as players come and go.
  const changeAiSeatCount = (count) => {
    setAiSeatCount(count);
    const preset = findPreset(rules);
    if (!preset) return;
    const current = getCasinoSpread(preset.id, aiSeatCount > 0);
    const next = getCasinoSpread(preset.id, count > 0);
    if (!current || !next) return;
    if (JSON.stringify(normalizeBetSpread(current.spread)) === JSON.stringify(betSpread)) {
      setBetSpread(normalizeBetSpread(next.spread));
    }
  };

  const addToBankroll = (amountOverride) => {
    const amount = Number(amountOverride ?? reloadAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const safeAmount = Math.min(amount, 100000);
    setBankroll(current => current + safeAmount);
    setTotalBuyIns(current => current + safeAmount);
    setReloadAmount(safeAmount);
    setShowReload(false);
    playSound('chips');
    loggerRef.current.log('RELOAD', `Added $${safeAmount} to bankroll.`);
  };

  const updateSpotBet = (spotIndex, amount) => {
    const nextAmount = Number(amount);
    setSpotBets(current => current.map((bet, index) => (
      index === spotIndex ? nextAmount : bet
    )));
  };

  // A bankroll that no longer covers the standing wagers pulls them down to
  // what it can cover, never below the table minimum.
  useEffect(() => {
    if (gameState !== 'betting' && gameState !== 'resolved') return;
    const active = spotBets.slice(0, numHands);
    if (active.reduce((sum, bet) => sum + bet, 0) <= bankroll) return;
    const each = Math.max(limits.min, Math.floor(bankroll / numHands / limits.step) * limits.step);
    setSpotBets(current => current.map(bet => Math.min(bet, each)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, bankroll, numHands]);

  // The spot a tapped chip goes to when two are open.
  const [betTarget, setBetTarget] = useState(0);
  // Wagers can be set while the last round is still on the felt.
  const canBetNow = gameState === 'betting' || gameState === 'resolved';

  const addChipToBet = (denomination, spotIndex = 0) => {
    if (!canBetNow) return;
    if (spotIndex < 0 || spotIndex >= numHands) return;
    const otherWagers = spotBets.slice(0, numHands).reduce((sum, bet, index) => sum + (index === spotIndex ? 0 : bet), 0);
    const currentBet = spotBets[spotIndex] || 0;
    const nextBet = Math.min(limits.max, currentBet + denomination);
    if (otherWagers + nextBet > bankroll) {
      showNotice(`Not enough in your bankroll for a $${nextBet.toLocaleString()} wager.`);
      return;
    }
    playSound('chips');
    updateSpotBet(spotIndex, nextBet);
  };

  const removeChipFromBet = (denomination, spotIndex = 0) => {
    if (!canBetNow) return;
    const currentBet = spotBets[spotIndex] || 0;
    const nextBet = Math.max(limits.min, Math.round((currentBet - denomination) * 2) / 2);
    if (nextBet === currentBet) return;
    playSound('chips');
    updateSpotBet(spotIndex, nextBet);
  };

  const updateSpotCount = (count) => {
    const safeCount = count === 2 ? 2 : 1;
    setNumHands(safeCount);
    setSpotBets(current => (
      safeCount === 2 && current.length < 2 ? [current[0] || startingWager, current[0] || startingWager] : current
    ));
  };

  const logRoundResults = (finalDealerHand, spots, finalInsuranceBets = []) => {
    const dealerTotal = calculateTotal(finalDealerHand);
    const dealerBlackjack = dealerTotal === 21 && finalDealerHand.length === 2;
    const settledHands = [];
    const closingTrueCount = shoeRef.current.trueCount;
    spots.forEach((spot, spotIndex) => {
      spot.subHands.forEach((hand, handIndex) => {
        let returnAmount = 0;
        if (hand.outcome === 'push') returnAmount = hand.bet;
        if (hand.outcome === 'surrender') returnAmount = hand.bet / 2;
        if (hand.outcome === 'win') {
          returnAmount = isNaturalBlackjack(hand) && !hand.evenMoneyAccepted
            ? hand.bet * (1 + rules.blackjackPayout)
            : hand.bet * 2;
        }
        const insuranceBet = handIndex === spot.subHands.length - 1
          ? finalInsuranceBets[spotIndex] || 0
          : 0;
        const insuranceReturn = insuranceBet > 0 && dealerBlackjack ? insuranceBet * 3 : 0;
        const handNet = returnAmount - hand.bet + insuranceReturn - insuranceBet;
        settledHands.push({
          bet: hand.bet,
          dealerCards: formatCards(finalDealerHand),
          dealerTotal,
          net: handNet,
          outcome: hand.outcome,
          playerCards: formatCards(hand.cards),
          playerTotal: calculateTotal(hand.cards),
          trueCount: closingTrueCount,
        });
        loggerRef.current.log(
          'ROUND_RESULT',
          `Spot ${spotIndex + 1}, hand ${handIndex + 1}: ${hand.outcome}; player ${calculateTotal(hand.cards)}, dealer ${dealerTotal}.`,
          {
            dealerCards: formatCards(finalDealerHand),
            dealerTotal,
            decksRemaining: shoeRef.current.decksRemaining.toFixed(2),
            hand: handIndex + 1,
            insurance: finalInsuranceBets[spotIndex] || 0,
            net: returnAmount - hand.bet,
            outcome: hand.outcome,
            playerCards: formatCards(hand.cards),
            playerTotal: calculateTotal(hand.cards),
            returnAmount,
            runningCount: shoeRef.current.visibleRunningCount,
            spot: spotIndex + 1,
            trueCount: shoeRef.current.trueCount,
            wager: hand.bet,
          },
        );
      });
      const insuranceBet = finalInsuranceBets[spotIndex] || 0;
      if (insuranceBet > 0) {
        const insuranceReturn = dealerBlackjack ? insuranceBet * 3 : 0;
        loggerRef.current.log(
          'INSURANCE_RESULT',
          `Spot ${spotIndex + 1} insurance ${dealerBlackjack ? 'won' : 'lost'}.`,
          {
            dealerCards: formatCards(finalDealerHand),
            dealerTotal,
            insurance: insuranceBet,
            net: insuranceReturn - insuranceBet,
            outcome: dealerBlackjack ? 'win' : 'loss',
            returnAmount: insuranceReturn,
            spot: spotIndex + 1,
          },
        );
      }
    });
    const { decisions, mistakes } = strategyStatsRef.current;
    setSessionHands(current => {
      let cumulativePnl = current.at(-1)?.cumulativePnl || 0;
      const nextHands = settledHands.map((hand, index) => {
        cumulativePnl += hand.net;
        return {
          ...hand,
          cumulativePnl,
          decisions,
          handNumber: current.length + index + 1,
          mistakes,
          at: Date.now(),
        };
      });
      return [...current, ...nextHands];
    });
  };

  // Cards a full round could use, so a short shoe never runs dry mid-hand.
  const shoeIsDone = () => shoeRef.current.needsShuffle((aiSeatCount + numHands + 1) * 5);
  // One bet-sizing grade per round, however many times Deal is pressed.
  const betGradedRef = useRef(false);

  const shuffleShoe = async () => {
    setGameState('shuffling');
    loggerRef.current.log('SHUFFLE', 'Shoe penetration limit reached, reshuffling shoe.');
    await new Promise(r => setTimeout(r, SHUFFLE_MS));
    shoeRef.current.buildAndShuffle();
  };

  // The cut card is out: shuffle as soon as the round is cleared, with the
  // count check first when it is on, instead of waiting for the next deal.
  const autoShuffleRef = useRef(false);
  useEffect(() => {
    if (gameState !== 'betting' || autoShuffleRef.current || !shoeIsDone()) return;
    autoShuffleRef.current = true;
    if (countDrillEnabled) {
      setCountDrill({
        actual: shoeRef.current.visibleRunningCount,
        bets: null,
        decksRemaining: shoeRef.current.decksRemaining,
        trueCount: shoeRef.current.trueCount,
      });
      setGameState('countDrill');
      return;
    }
    shuffleShoe().then(() => {
      autoShuffleRef.current = false;
      setGameState('betting');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  const deal = async (betsOverride = null, {
    skipBetWarning = false, skipCountDrill = false, skipLeaveWarning = false, sitOut = false,
  } = {}) => {
    // Sitting out: the table plays the round with no spot of yours on it.
    const handCount = sitOut ? 0 : numHands;
    const activeBets = Array.isArray(betsOverride)
      ? betsOverride.slice(0, handCount)
      : spotBets.slice(0, handCount);
    const totalWager = activeBets.reduce((sum, bet) => sum + bet, 0);
    if (activeBets.some(bet => !isValidTableWager(bet, limits))) {
      showNotice(`Each spot needs a wager from $${limits.min} to $${limits.max.toLocaleString()} in $${limits.step} steps.`);
      return;
    }
    if (bankroll < totalWager) {
      showNotice(`Not enough to deal: the wagers total $${totalWager.toLocaleString()} and your bankroll is $${bankroll.toLocaleString()}.`);
      return;
    }

    if (shoeRef.current.configure(rules.decks, rules.penetration)) {
      loggerRef.current.log('SHUFFLE', `Table rules changed: new ${rules.decks}-deck shoe.`);
    }

    const sizingTrueCount = shoeIsDone() ? 0 : shoeRef.current.trueCount;
    const recommendedWager = Math.max(BET_UNIT, limits.min, getSpreadBet(betSpread, sizingTrueCount));
    // The spot count is graded only when the spread says where to play two.
    const recommendedSpots = Number.isInteger(betSpread.twoFrom) ? getSpreadSpots(betSpread, sizingTrueCount) : numHands;
    // A bet sized for a whole count within 0.6 of the exact one is fine, so
    // true 2.4 bet as +3 or true 1.6 bet as +1 is not a mistake.
    const exactTrueCount = shoeIsDone()
      ? 0
      : shoeRef.current.visibleRunningCount / Math.max(0.25, shoeRef.current.decksRemaining);
    const matchesSpreadAt = (trueCount) => {
      const wager = Math.max(BET_UNIT, limits.min, getSpreadBet(betSpread, trueCount));
      const spots = Number.isInteger(betSpread.twoFrom) ? getSpreadSpots(betSpread, trueCount) : numHands;
      return spots === numHands && activeBets.every(bet => bet === wager);
    };
    const hasSizingMistake = ![Math.floor(exactTrueCount), Math.ceil(exactTrueCount)]
      .filter(count => Math.abs(count - exactTrueCount) <= BET_COUNT_TOLERANCE + 1e-9)
      .some(matchesSpreadAt);
    const sheetSitsOut = getSpreadBet(betSpread, sizingTrueCount) <= 0;
    const gradeBet = (mistake) => {
      if (betGradedRef.current) return;
      betGradedRef.current = true;
      setStrategyDecisions(current => current + 1);
      if (mistake) setStrategyMistakes(current => current + 1);
    };

    // Betting into a shoe this cold costs more than the walk to a new table.
    const stayingInBadShoe = !sitOut && !shoeIsDone() && shoeRef.current.trueCount <= LEAVE_TRUE_COUNT;
    if (stayingInBadShoe && !skipLeaveWarning) {
      if (warnBetSizing) gradeBet(true);
      if (showStrategyPopups) {
        setPendingAction({
          bets: activeBets,
          canSitOut: aiSeatCount > 0,
          category: 'Table',
          intended: 'deal',
          optimal: 'Switch tables',
          revealHint: true,
          rule: `The true count is ${shoeRef.current.trueCount}. At ${LEAVE_TRUE_COUNT} or lower every hand is played at a clear disadvantage, so leave for a fresh shoe${aiSeatCount > 0 ? ' or sit out until the count recovers' : ''}.`,
          type: 'leaveTable',
        });
        return;
      }
    }

    if (warnBetSizing && !skipBetWarning && !sitOut) {
      gradeBet(hasSizingMistake);
      if (hasSizingMistake && showStrategyPopups) {
        setPendingAction({
          bets: activeBets,
          category: 'Bet sizing',
          intended: 'deal',
          optimal: `$${recommendedWager} on ${recommendedSpots === 2 ? 'each of two spots' : 'one spot'}`,
          recommendedWager,
          recommendedSpots,
          revealHint: true,
          rule: sheetSitsOut
            ? `At true count ${sizingTrueCount}, your bet spread sits out. If you stay in, bet the table minimum of $${recommendedWager} on one spot.`
            : `At true count ${sizingTrueCount >= 0 ? '+' : ''}${sizingTrueCount}, your bet spread calls for $${recommendedWager} on ${recommendedSpots === 2 ? 'each of two spots' : 'one spot'}. Edit the spread in the Study Guide → Bet spread.`,
          type: 'betSizing',
        });
        return;
      }
    }

    if (shoeIsDone()) {
      if (countDrillEnabled && !skipCountDrill) {
        setCountDrill({
          actual: shoeRef.current.visibleRunningCount,
          bets: activeBets,
          decksRemaining: shoeRef.current.decksRemaining,
          trueCount: shoeRef.current.trueCount,
        });
        setGameState('countDrill');
        return;
      }
      await shuffleShoe();
    }

    betGradedRef.current = false;
    setBankroll(b => b - totalWager);
    playSound('deal');
    setInsuranceBets(new Array(handCount).fill(0));
    setEvenMoneyQueue([]);
    setHintedAction(null);
    decisionGradedRef.current = false;
    aiPreDoneRef.current = false;
    aiPostDoneRef.current = false;

    const d1 = shoeRef.current.draw();
    shoeRef.current.visibleRunningCount += d1.countValue;

    const aiSeats = getAiSeatsForCount(aiSeatCount).map((seat) => {
      const c1 = shoeRef.current.draw();
      const c2 = shoeRef.current.draw();
      shoeRef.current.visibleRunningCount += c1.countValue + c2.countValue;
      return {
        ...seat,
        bet: Math.max(limits.min, AI_BET_OPTIONS[Math.floor(Math.random() * AI_BET_OPTIONS.length)]),
        cards: [c1, c2],
        outcome: null,
        status: 'waiting',
      };
    });
    syncAiPlayers(aiSeats);

    const spots = [];
    for (let i = 0; i < handCount; i++) {
      const c1 = shoeRef.current.draw();
      const c2 = shoeRef.current.draw();
      shoeRef.current.visibleRunningCount += c1.countValue + c2.countValue;

      spots.push({
        subHands: [{
          cards: [c1, c2],
          bet: activeBets[i],
          status: 'playing',
          outcome: null,
          isSplitAce: false,
          isSplitHand: false,
          doubleCardFaceDown: false,
          doubleCardPeeling: false,
        }]
      });
    }
    const d2 = shoeRef.current.draw();
    setDealerHand([d1, d2]);
    loggerRef.current.log(
      'DEAL',
      sitOut ? 'Sat out the round.' : `Opened ${handCount} ${handCount === 1 ? 'spot' : 'spots'} for $${totalWager}.`,
      {
        bankroll: bankroll - totalWager,
        dealerCards: `${formatCards([d1])} [hole]`,
        decksRemaining: shoeRef.current.decksRemaining.toFixed(2),
        playerCards: spots.map(spot => formatCards(spot.subHands[0].cards)).join(' | '),
        runningCount: shoeRef.current.visibleRunningCount,
        trueCount: shoeRef.current.trueCount,
        wager: totalWager,
      },
    );

    // Let the dealer pitch the cards around the table before any decisions.
    setPlayerSpots(spots);
    setGameState('dealing');
    const seatsInDeal = aiSeats.length + handCount + 1;
    await new Promise(r => setTimeout(r, seatsInDeal * 2 * dealMs + 260));

    const d1Val = d1.value;
    const isDealerTenOrFace = d1.numericValue === 10;
    const isDealerAce = d1Val === 'A';
    const dealerTotal = calculateTotal([d1, d2]);
    const dealerHasBJ = dealerTotal === 21;

    const evenMoneyOffers = getEvenMoneyOffers(spots);

    if (isDealerAce && spots.length > 0) {
      setPlayerSpots(spots);
      if (evenMoneyOffers.length > 0) {
        setEvenMoneyQueue(evenMoneyOffers);
        setGameState('evenMoney');
        return;
      }
      setGameState('insurance');
      return;
    }

    if ((isDealerTenOrFace || isDealerAce) && dealerHasBJ) {
      shoeRef.current.visibleRunningCount += d2.countValue;
      spots.forEach(s => s.subHands.forEach(h => h.outcome = 'loss'));
      setPlayerSpots(spots);
      setGameState('dealerRevealing');
      await new Promise(r => setTimeout(r, 800));

      let netReturn = 0;
      spots.forEach((spot) => {
        spot.subHands.forEach((hand) => {
          const isBJ = isNaturalBlackjack(hand);
          if (isBJ) {
            hand.outcome = 'push';
            netReturn += hand.bet;
          }
        });
      });

      resolveAiOutcomes([d1, d2]);
      setBankroll(b => b + netReturn);
      setGameState('resolved');
      logRoundResults([d1, d2], spots);
      playSound(netReturn > 0 ? 'chips' : spots.length === 0 ? 'card' : 'loss');
      return;
    }

    let payoutReturn = 0;
    spots.forEach((spot, sIdx) => {
      const h = spot.subHands[0];
      const isBJ = isNaturalBlackjack(h);

      if (isBJ) {
        h.outcome = 'win';
        payoutReturn += h.bet + (h.bet * rules.blackjackPayout);
        loggerRef.current.log('BLACKJACK', `Spot ${sIdx+1} natural Blackjack for +$${h.bet * rules.blackjackPayout}`);
        h.status = 'stood';
      }
    });

    setPlayerSpots(spots);
    setActiveSpotIndex(0);
    setActiveSubHandIndex(0);

    // Nothing left for you to decide (every spot a natural, or sitting out):
    // the table and the dealer still play, and the hole card is turned.
    const allResolved = spots.every(spot => spot.subHands[0].status === 'stood');
    if (allResolved) {
      await runPreSeatTurns(d1);
      playDealerAndResolve([d1, d2], spots, [], payoutReturn, totalWager);
    } else {
      await runPreSeatTurns(d1);
      findFirstActiveHand(
        spots,
        0,
        0,
        payoutReturn,
        totalWager,
      );
    }
  };

  const sitOutRound = () => {
    if (!canBetNow || aiSeatCount === 0) return;
    deal([], { sitOut: true });
  };

  // A new table starts you on a fresh shoe with nothing counted.
  const switchTables = () => {
    if (!canBetNow) return;
    setGameState('betting');
    shoeRef.current.configure(rules.decks, rules.penetration);
    shoeRef.current.buildAndShuffle();
    betGradedRef.current = false;
    setPlayerSpots([]);
    setDealerHand([]);
    syncAiPlayers([]);
    playSound('chips');
    loggerRef.current.log('TABLE', 'Switched tables: fresh shoe.');
    showNotice('New table. Fresh shoe, and the count starts at zero.');
  };

  const findFirstActiveHand = (spots, sIdx, hIdx, runningReturn, totalWager) => {
    let found = false;
    for (let s = sIdx; s < spots.length; s++) {
      for (let h = (s === sIdx ? hIdx : 0); h < spots[s].subHands.length; h++) {
        if (spots[s].subHands[h].status === 'playing') {
          setActiveSpotIndex(s);
          setActiveSubHandIndex(h);
          setGameState('playing');
          if (runningReturn > 0) setBankroll(b => b + runningReturn);
          found = true;
          return;
        }
      }
    }
    if (!found) playDealerAndResolve(dealerHand, spots, insuranceBets, runningReturn, totalWager);
  };

  const executeEvenMoney = async (accept) => {
    const [currentOffer, ...remainingOffers] = evenMoneyQueue;
    if (!currentOffer) return;

    const spots = applyEvenMoneyDecision(playerSpots, currentOffer, accept);
    setPlayerSpots(spots);
    setEvenMoneyQueue(remainingOffers);
    loggerRef.current.log(
      'EVEN_MONEY',
      `Spot ${currentOffer.spotIndex + 1} ${accept ? 'accepted' : 'declined'} even money.`,
    );

    if (remainingOffers.length > 0) {
      return;
    }

    const hasInsuranceEligibleHand = spots.some(spot => (
      spot.subHands.some(hand => !isNaturalBlackjack(hand))
    ));
    if (hasInsuranceEligibleHand) {
      setGameState('insurance');
      return;
    }

    await executeInsurance(false, spots);
  };

  const executeInsurance = async (buy, spotsOverride = playerSpots) => {
    const nextInsuranceBets = getInsuranceBets(spotsOverride, buy);
    const insTotalCost = nextInsuranceBets.reduce((sum, bet) => sum + bet, 0);
    if (buy && bankroll < insTotalCost) {
      showNotice(`Not enough for $${insTotalCost.toLocaleString()} of insurance.`);
      return;
    }
    if (buy) setBankroll(b => b - insTotalCost);
    setInsuranceBets(nextInsuranceBets);
    loggerRef.current.log(
      buy ? 'INSURANCE' : 'INSURANCE_DECLINED',
      buy ? `Purchased $${insTotalCost} of insurance.` : 'Insurance declined.',
      {
        insurance: insTotalCost,
        wager: spotsOverride.reduce(
          (sum, spot) => sum + (spot.subHands[0]?.bet || 0),
          0,
        ),
      },
    );

    const totalWager = spotsOverride.reduce(
      (sum, spot) => sum + (spot.subHands[0]?.bet || 0),
      insTotalCost,
    );
    const dealerHasBJ = calculateTotal(dealerHand) === 21;

    if (dealerHasBJ) {
      shoeRef.current.visibleRunningCount += dealerHand[1].countValue;
      setGameState('dealerRevealing');
      await new Promise(r => setTimeout(r, 800));

      let netReturn = buy ? insTotalCost * 3 : 0;
      const spots = spotsOverride.map(spot => ({
        ...spot,
        subHands: spot.subHands.map(hand => ({ ...hand })),
      }));
      spots.forEach((spot) => {
        spot.subHands.forEach((hand) => {
          hand.outcome = 'loss';
          const settlement = getNaturalBlackjackSettlement(hand, true, rules.blackjackPayout);
          if (settlement) {
            hand.outcome = settlement.outcome;
            hand.status = 'stood';
            netReturn += settlement.returnAmount;
          }
        });
      });
      setPlayerSpots(spots);
      resolveAiOutcomes(dealerHand);
      setBankroll(b => b + netReturn);
      setGameState('resolved');
      logRoundResults(dealerHand, spots, nextInsuranceBets);
      playSound(netReturn > 0 ? 'chips' : 'loss');
    } else {
      const spots = JSON.parse(JSON.stringify(spotsOverride));
      let winnings = 0;
      spots.forEach((spot) => {
        spot.subHands.forEach(h => {
          const settlement = getNaturalBlackjackSettlement(h, false, rules.blackjackPayout);
          if (settlement) {
            h.outcome = settlement.outcome;
            winnings += settlement.returnAmount;
            h.status = 'stood';
          }
        });
      });
      setPlayerSpots(spots);
      await runPreSeatTurns(dealerHand[0]);
      const next = findNextPlayableHand(spots, 0, 0, true);
      if (next) {
        if (winnings > 0) setBankroll(b => b + winnings);
        setActiveSpotIndex(next.spotIndex);
        setActiveSubHandIndex(next.handIndex);
        setGameState('playing');
      } else {
        playDealerAndResolve(dealerHand, spots, nextInsuranceBets, winnings, totalWager);
      }
    }
  };

  const getCurrentActiveHand = () => playerSpots[activeSpotIndex]?.subHands[activeSubHandIndex] || null;

  const executeHit = () => {
    let spots = JSON.parse(JSON.stringify(playerSpots));
    let hand = spots[activeSpotIndex].subHands[activeSubHandIndex];
    const drawnCard = shoeRef.current.draw();
    playSound('card');
    shoeRef.current.visibleRunningCount += drawnCard.countValue;
    hand.cards.push(drawnCard);
    const total = calculateTotal(hand.cards);
    loggerRef.current.log(
      'HIT',
      `Spot ${activeSpotIndex + 1}, hand ${activeSubHandIndex + 1} drew ${formatCards([drawnCard])} for ${total}.`,
      {
        decksRemaining: shoeRef.current.decksRemaining.toFixed(2),
        hand: activeSubHandIndex + 1,
        playerCards: formatCards(hand.cards),
        playerTotal: total,
        runningCount: shoeRef.current.visibleRunningCount,
        spot: activeSpotIndex + 1,
        trueCount: shoeRef.current.trueCount,
        wager: hand.bet,
      },
    );
    
    if (total > 21) {
      hand.status = 'bust';
      hand.outcome = 'loss';
      advancePointer(spots);
    } else if (total === 21 || hand.isSplitAce) {
      hand.status = 'stood';
      advancePointer(spots);
    } else {
      setPlayerSpots(spots);
    }
  };

  const executeStand = () => {
    let spots = JSON.parse(JSON.stringify(playerSpots));
    const hand = spots[activeSpotIndex].subHands[activeSubHandIndex];
    hand.status = 'stood';
    playSound('stand');
    loggerRef.current.log(
      'STAND',
      `Spot ${activeSpotIndex + 1}, hand ${activeSubHandIndex + 1} stood on ${calculateTotal(hand.cards)}.`,
      {
        hand: activeSubHandIndex + 1,
        playerCards: formatCards(hand.cards),
        playerTotal: calculateTotal(hand.cards),
        spot: activeSpotIndex + 1,
        wager: hand.bet,
      },
    );
    advancePointer(spots);
  };

  const executeSurrender = () => {
    const spots = JSON.parse(JSON.stringify(playerSpots));
    const current = spots[activeSpotIndex]?.subHands[activeSubHandIndex];
    if (!rules.lateSurrender) {
      showNotice('This table does not offer surrender.');
      return;
    }
    if (!canSurrenderHand(current)) {
      showNotice('Surrender is only allowed on your first two cards.');
      return;
    }

    const settlement = surrenderHand(current);
    spots[activeSpotIndex].subHands[activeSubHandIndex] = settlement.hand;
    setBankroll(currentBankroll => currentBankroll + settlement.returnAmount);
    playSound('stand');
    loggerRef.current.log(
      'SURRENDER',
      `Spot ${activeSpotIndex + 1}, hand ${activeSubHandIndex + 1} surrendered for a $${settlement.returnAmount} return.`,
      {
        hand: activeSubHandIndex + 1,
        net: -settlement.returnAmount,
        outcome: 'surrender',
        playerCards: formatCards(current.cards),
        playerTotal: calculateTotal(current.cards),
        returnAmount: settlement.returnAmount,
        spot: activeSpotIndex + 1,
        wager: current.bet,
      },
    );
    advancePointer(spots);
  };

  const executeDouble = (faceDown = false) => {
    let spots = JSON.parse(JSON.stringify(playerSpots));
    let hand = spots[activeSpotIndex].subHands[activeSubHandIndex];
    if (!canDoubleHand(hand) || bankroll < hand.bet) {
      return;
    }

    setBankroll(b => b - hand.bet);
    hand.isDoubled = true;
    hand.bet *= 2;
    const drawnCard = shoeRef.current.draw();
    playSound('card');
    if (!faceDown) shoeRef.current.visibleRunningCount += drawnCard.countValue;
    hand.cards.push(drawnCard);
    hand.doubleCardFaceDown = faceDown;
    hand.doubleCardPeeling = false;
    const total = calculateTotal(hand.cards);
    
    if (total > 21) {
      hand.status = 'bust';
      hand.outcome = 'loss';
    } else {
      hand.status = 'stood';
    }
    loggerRef.current.log(
      faceDown ? 'DOUBLE_FACE_DOWN' : 'DOUBLE',
      faceDown
        ? `Spot ${activeSpotIndex + 1}, hand ${activeSubHandIndex + 1} doubled; card held face down.`
        : `Spot ${activeSpotIndex + 1}, hand ${activeSubHandIndex + 1} doubled and drew ${formatCards([drawnCard])} for ${total}.`,
      {
        hand: activeSubHandIndex + 1,
        playerCards: faceDown ? `${formatCards(hand.cards.slice(0, -1))} [face down]` : formatCards(hand.cards),
        playerTotal: faceDown ? '' : total,
        spot: activeSpotIndex + 1,
        wager: hand.bet,
      },
    );
    advancePointer(spots);
  };

  const executeSplit = () => {
    let spots = JSON.parse(JSON.stringify(playerSpots));
    let spot = spots[activeSpotIndex];
    let hand = spot.subHands[activeSubHandIndex];
    if (spot.subHands.length >= 4 || !canSplitHand(hand)) return;
    if (bankroll < hand.bet) {
      return;
    }

    setBankroll(b => b - hand.bet);
    const drawnCards = [];
    const splitHands = splitHand(hand, () => {
      const card = shoeRef.current.draw();
      drawnCards.push(card);
      return card;
    });
    shoeRef.current.visibleRunningCount += drawnCards.reduce((sum, card) => sum + card.countValue, 0);
    playSound('deal');

    spot.subHands.splice(activeSubHandIndex, 1, ...splitHands);
    setPlayerSpots(spots);
    loggerRef.current.log(
      'SPLIT',
      `Spot ${activeSpotIndex + 1} split into ${spot.subHands.length} hands.`,
      {
        playerCards: spot.subHands.map(split => formatCards(split.cards)).join(' | '),
        spot: activeSpotIndex + 1,
        wager: hand.bet,
      },
    );

    advancePointer(spots, true);
  };

  const advancePointer = (spots, includeCurrent = false) => {
    setPlayerSpots(spots);
    const next = findNextPlayableHand(
      spots,
      activeSpotIndex,
      activeSubHandIndex,
      includeCurrent,
    );

    if (next) {
      setActiveSpotIndex(next.spotIndex);
      setActiveSubHandIndex(next.handIndex);
      setGameState('playing');
      return;
    }

    const totalWager = playerSpots.reduce((acc, s) => acc + s.subHands.reduce((a, h) => a + (h.isDoubled ? h.bet / 2 : h.bet), 0), 0) + insuranceBets.reduce((a, b) => a + b, 0);
    playDealerAndResolve(dealerHand, spots, insuranceBets, 0, totalWager);
  };

  const playDealerAndResolve = async (dInitialHand, spots, insBets, presetWinnings, totalWager) => {
    if (aiPlayersRef.current.length && !aiPostDoneRef.current) {
      aiPostDoneRef.current = true;
      setGameState('aiPlaying');
      await playAiSeats('post', dInitialHand[0]);
    }
    setGameState('dealerRevealing');
    shoeRef.current.visibleRunningCount += dInitialHand[1].countValue;

    let dHand = [...dInitialHand];
    await new Promise(r => setTimeout(r, 650));

    const dealerHasBlackjack = calculateTotal(dHand) === 21 && dHand.length === 2;
    const needsDealerDraw = spots.some(spot => spot.subHands.some(hand => (
      hand.doubleCardFaceDown
      || (hand.status === 'stood' && !isNaturalBlackjack(hand))
    ))) || aiPlayersRef.current.some(seat => (
      calculateTotal(seat.cards) <= 21 && !(seat.cards.length === 2 && calculateTotal(seat.cards) === 21)
    ));

    if (needsDealerDraw && !dealerHasBlackjack) {
      while (calculateTotal(dHand) < 17 || (rules.dealerHitsSoft17 && isSoft17(dHand))) {
        await new Promise(r => setTimeout(r, dealMs));
        const drawnCard = shoeRef.current.draw();
        playSound('card');
        shoeRef.current.visibleRunningCount += drawnCard.countValue;
        dHand.push(drawnCard);
        setDealerHand([...dHand]);
      }
    }

    let revealedSpots = spots;
    const faceDownDoubles = spots.flatMap((spot, spotIndex) => (
      spot.subHands.flatMap((hand, handIndex) => (
        hand.doubleCardFaceDown ? [{ hand, handIndex, spotIndex }] : []
      ))
    ));
    if (faceDownDoubles.length > 0) {
      revealedSpots = spots.map(spot => ({
        ...spot,
        subHands: spot.subHands.map(hand => ({
          ...hand,
          doubleCardFaceDown: false,
          doubleCardPeeling: Boolean(hand.doubleCardFaceDown),
        })),
      }));
      faceDownDoubles.forEach(({ hand }) => {
        const doubleCard = hand.cards[hand.cards.length - 1];
        shoeRef.current.visibleRunningCount += doubleCard.countValue;
      });
      setPlayerSpots(revealedSpots);
      playSound('card');
      await new Promise(r => setTimeout(r, 950));
    }

    resolveRound(dHand, revealedSpots, insBets, presetWinnings, totalWager);
  };

  const resolveRound = (dHand, spots, insBets, presetWinnings) => {
    let totalReturn = presetWinnings;
    const dTotal = calculateTotal(dHand);
    const dBlackjack = dTotal === 21 && dHand.length === 2;

    insBets.forEach((insBet) => {
      if (dBlackjack && insBet > 0) totalReturn += insBet * 3;
    });

    spots.forEach((spot) => {
      spot.subHands.forEach((hand) => {
        const pTotal = calculateTotal(hand.cards);
        const isNaturalBJ = isNaturalBlackjack(hand);
        if (hand.status === 'surrendered') {
          hand.outcome = 'surrender';
          return;
        }
        if (isNaturalBJ) {
          hand.outcome = 'win';
          return;
        }

        if (hand.status === 'bust') {
          hand.outcome = 'loss';
        } else {
          if (dBlackjack) {
            hand.outcome = 'loss';
          } else if (dTotal > 21 || pTotal > dTotal) {
            hand.outcome = 'win';
            totalReturn += hand.bet * 2; 
          } else if (pTotal < dTotal) {
            hand.outcome = 'loss';
          } else {
            hand.outcome = 'push';
            totalReturn += hand.bet;
          }
        }
      });
    });

    resolveAiOutcomes(dHand);
    logRoundResults(dHand, spots, insBets);
    setBankroll(b => b + totalReturn);
    setGameState('resolved');
    const outcomes = spots.flatMap(spot => spot.subHands.map(hand => hand.outcome));
    playSound(outcomes.includes('win') ? 'win' : outcomes.length > 0 && outcomes.every(outcome => outcome === 'loss') ? 'loss' : 'chips');
  };

  // Hits, doubles and splits wait one deal interval for the card to arrive,
  // with actions locked so a second press can't draw again.
  const afterCardDelay = async (execute) => {
    cardInFlightRef.current = true;
    setCardInFlight(true);
    await new Promise(r => setTimeout(r, dealMs));
    cardInFlightRef.current = false;
    setCardInFlight(false);
    execute();
  };

  const executeRequestedAction = (actionType) => {
    const needsMatchingBet = ['double', 'doubleFaceDown', 'split'].includes(actionType);
    const handBet = getCurrentActiveHand()?.bet || 0;
    if (needsMatchingBet && bankroll < handBet) {
      showNotice(`Not enough to ${actionType === 'split' ? 'split' : 'double'}: you need $${handBet.toLocaleString()} more.`);
      return undefined;
    }
    decisionGradedRef.current = false;
    if (actionType === 'hit') return afterCardDelay(executeHit);
    if (actionType === 'stand') return executeStand();
    if (actionType === 'double') return afterCardDelay(() => executeDouble(false));
    if (actionType === 'doubleFaceDown') return afterCardDelay(() => executeDouble(true));
    if (actionType === 'split') return afterCardDelay(executeSplit);
    if (actionType === 'surrender') return executeSurrender();
    return undefined;
  };

  // The best play among the ones this hand can actually make: no double on
  // three cards or on a split hand without double after split, and no split
  // once the spot is at four hands.
  const evaluateHand = hand => getDetailedPlay(
    hand.cards,
    dealerHand[0],
    shoeRef.current.trueCount,
    {
      allowDouble: canDoubleHand(hand) && bankroll >= hand.bet,
      allowSplit: (playerSpots[activeSpotIndex]?.subHands.length ?? 1) < 4 && canSplitHand(hand) && bankroll >= hand.bet,
      allowSurrender: canSurrenderNow(hand),
      rules,
      runningCount: shoeRef.current.visibleRunningCount,
    },
  );

  const handleAction = (actionType) => {
    // The strategy check doesn't block shortcut keys, so ignore plays while it is open.
    if (cardInFlightRef.current || pendingAction) return;
    setHintedAction(null);
    const curHand = getCurrentActiveHand();
    if (!curHand || !dealerHand[0]) return executeRequestedAction(actionType);

    // Every decision is graded for accuracy; the guard only decides whether
    // a mistake interrupts you.
    const evaluation = evaluateHand(curHand);
    const optimal = evaluation.action;
    const strategyAction = actionType === 'doubleFaceDown' ? 'double' : actionType;
    const isMistake = strategyAction !== optimal;

    if (!decisionGradedRef.current) {
      setStrategyDecisions(current => current + 1);
      if (isMistake) setStrategyMistakes(current => current + 1);
      decisionGradedRef.current = true;
    }
    if (isMistake && warnStrategy && showStrategyPopups) {
      setPendingAction({
        intended: actionType,
        optimal,
        type: 'play',
        category: evaluation.type,
        revealHint: false,
        rule: evaluation.rule,
      });
    } else {
      executeRequestedAction(actionType);
    }
  };

  handleActionRef.current = handleAction;

  const resolvePendingAction = (proceed) => {
    const action = pendingAction;
    setPendingAction(null);
    setHintedAction(null);
    if (action.type === 'leaveTable') {
      if (proceed === 'sitOut') sitOutRound();
      else if (proceed) deal(action.bets, { skipLeaveWarning: true });
      else switchTables();
      return;
    }
    if (action.type === 'betSizing') {
      if (proceed) {
        deal(action.bets, { skipBetWarning: true, skipLeaveWarning: true });
      } else {
        setNumHands(action.recommendedSpots === 2 ? 2 : 1);
        setSpotBets([action.recommendedWager, action.recommendedWager]);
      }
      return;
    }
    if (proceed) {
      executeRequestedAction(action.intended);
    } else {
      executeRequestedAction(action.optimal);
    }
  };

  const dismissPendingAction = () => {
    setPendingAction(null);
    setHintedAction(null);
  };

  const requestHint = () => {
    if (pendingAction?.type === 'play') {
      setHintedAction(pendingAction.optimal);
      setPendingAction(current => current ? { ...current, revealHint: true } : current);
      return;
    }

    const hand = getCurrentActiveHand();
    if (cardInFlightRef.current || gameState !== 'playing' || !hand || !dealerHand[0] || hintedAction) {
      return;
    }
    setHintedAction(evaluateHand(hand).action);
    if (decisionGradedRef.current) return;
    setStrategyDecisions(current => current + 1);
    setStrategyMistakes(current => current + 1);
    decisionGradedRef.current = true;
  };

  const canDoubleHand = hand => (
    Boolean(hand) && hand.cards.length === 2 && (rules.doubleAfterSplit || !hand.isSplitHand)
  );
  const canSurrenderNow = hand => Boolean(rules.lateSurrender) && canSurrenderHand(hand);

  const canSplitCurrent = () => {
    const currentSpot = playerSpots[activeSpotIndex];
    return currentSpot?.subHands.length < 4 && canSplitHand(getCurrentActiveHand());
  };

  // The cut card came out during the round: clear the felt after a beat so
  // the shuffle runs on its own, whatever the table pace.
  useEffect(() => {
    if (gameState !== 'resolved' || !shoeIsDone()) return undefined;
    const timer = window.setTimeout(() => setGameState('betting'), 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  // Table pace: sweep the cards automatically after payouts, like a live dealer.
  useEffect(() => {
    if (gameState !== 'resolved' || tablePace === 'manual') return undefined;
    const timer = window.setTimeout(() => setGameState('betting'), TABLE_PACE_MS[tablePace]);
    return () => window.clearTimeout(timer);
  }, [gameState, tablePace]);

  const resolveCountDrill = (guess) => {
    const drill = countDrill;
    setCountDrill(null);
    if (!drill) return;
    if (guess !== null && Number.isFinite(guess)) {
      const difference = Math.abs(guess - drill.actual);
      setCountDrillStats(current => ({
        attempts: current.attempts + 1,
        exact: current.exact + (difference === 0 ? 1 : 0),
      }));
      loggerRef.current.log(
        'COUNT_DRILL',
        `Shuffle count check: called ${guess}, actual ${drill.actual} (off by ${difference}).`,
        { difference, guess, runningCount: drill.actual, trueCount: drill.trueCount },
      );
    }
    if (drill.bets) {
      deal(drill.bets, { skipBetWarning: true, skipCountDrill: true });
      return;
    }
    shuffleShoe().then(() => {
      autoShuffleRef.current = false;
      setGameState('betting');
    });
  };

  useEffect(() => {
    saveSessionHistory(history);
  }, [history]);

  useEffect(() => {
    if (!sessionStartedRef.current) {
      sessionStartedRef.current = restored?.sessionStartedAt || sessionHands[0]?.at || Date.now();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetSession = () => {
    if (!['betting', 'resolved'].includes(gameState)) return;
    if (sessionHands.length > 0 || strategyDecisions > 0) {
      const record = summarizeSession({
        buyIns: totalBuyIns,
        countDrillStats,
        decisions: strategyDecisions,
        endedAt: Date.now(),
        hands: sessionHands,
        mistakes: strategyMistakes,
        rules,
        startedAt: sessionStartedRef.current || sessionHands[0]?.at || Date.now(),
      });
      setHistory(current => [...current, record].slice(-40));
    }
    sessionStartedRef.current = Date.now();
    // At a casino preset the session starts on that casino's trip bankroll.
    const tripBankroll = findPreset(rules)?.bankroll ?? STARTING_BANKROLL;
    setBankroll(tripBankroll);
    setTotalBuyIns(tripBankroll - STARTING_BANKROLL);
    setSessionHands([]);
    setStrategyDecisions(0);
    setStrategyMistakes(0);
    setCountDrillStats({ attempts: 0, exact: 0 });
    setPlayerSpots([]);
    setDealerHand([]);
    syncAiPlayers([]);
    shoeRef.current.buildAndShuffle();
    loggerRef.current = new GameLogger();
    setGameState('betting');
    setShowSettings(false);
  };

  // Pre-compute the rules' advantage curve in idle time so the bet-spread lab
  // and bet-sizing guard open instantly.
  useEffect(() => {
    let cancelled = false;
    const warm = () => { if (!cancelled) getAdvantageCurve(rules); };
    const handle = typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(warm, { timeout: 4000 })
      : window.setTimeout(warm, 1200);
    return () => {
      cancelled = true;
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [rules]);

  // Persist the session so a refresh keeps the bankroll, history, and settings.
  // Mid-round wagers are folded back into the saved bankroll since hands
  // themselves are not restored.
  useEffect(() => {
    saveSessionState({
      aiSeatCount,
      bankroll: bankroll + getUnresolvedHandWager(playerSpots),
      betSpread,
      rules,
      countDrillEnabled,
      countDrillStats,
      numHands,
      reloadAmount,
      sessionHands,
      showStrategyPopups,
      spotBets,
      strategyDecisions,
      strategyMistakes,
      tablePace,
      dealMs,
      sessionStartedAt: sessionStartedRef.current,
      showActionEvs,
      hideTotals,
      totalBuyIns,
      warnBetSizing,
      warnStrategy,
    });
  }, [
    aiSeatCount, bankroll, betSpread, countDrillEnabled, countDrillStats, numHands, playerSpots,
    reloadAmount, rules, sessionHands, showActionEvs, hideTotals, showStrategyPopups, spotBets,
    strategyDecisions, strategyMistakes, tablePace, dealMs, totalBuyIns, warnBetSizing, warnStrategy,
  ]);

  const toggleFullscreen = async (enabled = !isFullscreen) => {
    try {
      if (enabled && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!enabled && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      showNotice('Your browser blocked fullscreen.');
    }
  };

  keyboardActionRef.current = (event) => {
    if (
      event.defaultPrevented
      || event.repeat
      || event.altKey
      || event.ctrlKey
      || event.metaKey
      || event.target instanceof HTMLInputElement
      || event.target instanceof HTMLSelectElement
      || event.target instanceof HTMLTextAreaElement
      || event.target?.isContentEditable
    ) return;

    const command = getKeyboardCommand(event.key, gameState);
    if (!command) return;
    event.preventDefault();

    // A play key must never act on the hand hidden behind a drawer or dialog.
    const overlayOpen = showCheatSheet || showSettings || showSession || viewedSession || showReload || countDrill;
    if (command.type === 'countToggle') {
      setShowCount(current => !current);
    } else if (command.type === 'fullscreen') {
      toggleFullscreen();
    } else if (overlayOpen) {
      return;
    } else if (command.type === 'action') {
      if (command.action === 'double' && !canDoubleHand(getCurrentActiveHand())) return;
      if (command.action === 'split' && !canSplitCurrent()) return;
      if (command.action === 'surrender' && !canSurrenderNow(getCurrentActiveHand())) return;
      handleAction(command.action);
    } else if (command.type === 'insurance') {
      executeInsurance(command.buy);
    } else if (command.type === 'evenMoney') {
      executeEvenMoney(command.accept);
    }
  };

  useEffect(() => {
    const handleKeyDown = event => keyboardActionRef.current?.(event);
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const renderChipStack = (amount, outcome, small = false, onChipClick = null, showAmount = true) => {
    let remaining = Math.round(amount * 2) / 2;
    const chips = [];
    [1000, 500, 100, 25, 5, 2.5].forEach(d => {
      while (remaining >= d - 1e-9) { chips.push(d); remaining -= d; }
    });

    let glowClass = '';
    if (outcome === 'win') glowClass = 'chip-glow-green';
    else if (outcome === 'loss') glowClass = 'chip-glow-red';

    const chipSize = small ? 26 : 36;
    const chipLift = small ? 4 : 5;
    const stackHeight = chipSize + Math.max(0, chips.length - 1) * chipLift;

    return (
      <div className={`chip-stack-container ${glowClass}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', transition: 'all 0.4s ease' }}>
        <div style={{ position: 'relative', width: `${chipSize}px`, height: `${stackHeight}px` }}>
          {chips.map((c, idx) => (
            <div
              className={`chip-token ${onChipClick ? 'is-removable' : ''}`}
              key={idx}
              role={onChipClick ? 'button' : undefined}
              tabIndex={onChipClick ? 0 : undefined}
              aria-label={onChipClick ? `Remove $${c} chip from bet` : undefined}
              onClick={onChipClick ? () => onChipClick(c) : undefined}
              onKeyDown={onChipClick ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChipClick(c); } } : undefined}
              style={{
                position: 'absolute', left: 0, bottom: `${idx * chipLift}px`,
                width: `${chipSize}px`, height: `${chipSize}px`, borderRadius: '50%', background: getChipColor(c),
                border: '2px dashed #fff', boxShadow: '0 3px 5px rgba(0,0,0,0.45), inset 0 -2px 3px rgba(0,0,0,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: small ? '0.56rem' : '0.7rem', fontWeight: 'bold', color: '#fff',
                textShadow: '0 1px 1px rgba(0,0,0,0.6)',
                zIndex: idx, animationDelay: `${idx * 35}ms`, cursor: onChipClick ? 'pointer' : 'default',
              }}
            >${c >= 1000 ? `${c / 1000}K` : c}</div>
          ))}
        </div>
        {showAmount && <div style={{ fontSize: small ? '0.62rem' : '0.8rem', fontWeight: '600', color: '#f1c40f' }}>{formatMoney(amount)}</div>}
      </div>
    );
  };

  // Casino deal order: first base (Lena) → ... → you → ... → dealer, twice.
  const dealOrder = [
    ...aiPlayers.filter(seat => seat.position === 'pre').map(seat => `seat:${seat.name}`),
    ...playerSpots.map((_, spotIndex) => `spot:${spotIndex}`),
    ...aiPlayers.filter(seat => seat.position === 'post').map(seat => `seat:${seat.name}`),
    'dealer',
  ];
  const getDealDelay = (seatKey, cardIndex) => {
    if (cardIndex > 1) return 0;
    const seatIndex = Math.max(0, dealOrder.indexOf(seatKey));
    return (cardIndex * dealOrder.length + seatIndex) * dealMs;
  };

  const renderAiSeat = (seat) => {
    const total = calculateTotal(seat.cards);
    return (
      <div
        key={seat.name}
        className={`ai-seat ${seat.status === 'acting' ? 'is-acting' : ''} ${seat.outcome ? `is-${seat.outcome}` : ''}`}
      >
        <span className="ai-name">{seat.name}</span>
        <div className="ai-cards" style={{ '--card-count': seat.cards.length }}>
          {seat.cards.map((card, cardIndex) => (
            <PlayingCard key={cardIndex} card={card} compact delay={getDealDelay(`seat:${seat.name}`, cardIndex)} />
          ))}
        </div>
        <span className={`ai-total ${total > 21 ? 'is-bust' : ''}`}>
          {total > 21 ? 'Bust' : total}
          {seat.outcome && <b>{seat.outcome}</b>}
        </span>
        <div className="bet-circle is-small">{renderChipStack(seat.bet, seat.outcome, true)}</div>
      </div>
    );
  };

  const renderIdleSeat = (seat) => (
    <div key={seat.name} className="ai-seat is-idle">
      <span className="ai-name">{seat.name}</span>
      <div className="bet-circle is-small is-empty" />
    </div>
  );

  const rackProps = {
    amount: canBetNow
      ? Math.max(0, bankroll - spotBets.slice(0, numHands).reduce((sum, bet) => sum + bet, 0))
      : bankroll,
    canBet: canBetNow,
    chips: limits.chips,
    onDropChip: addChipToBet,
    onTapChip: denomination => addChipToBet(denomination, Math.min(betTarget, numHands - 1)),
  };
  const playerHandCount = playerSpots.reduce((sum, spot) => sum + spot.subHands.length, 0);
  const activeHandForEv = gameState === 'playing' ? getCurrentActiveHand() : null;
  const actionEvs = showActionEvs && activeHandForEv && dealerHand[0]
    ? computeChartEvs({
      canDouble: canDoubleHand(activeHandForEv),
      canSplit: canSplitCurrent(),
      canSurrender: canSurrenderNow(activeHandForEv),
      dealerUpCard: dealerHand[0],
      doubleAfterSplit: rules.doubleAfterSplit,
      hitsSoft17: rules.dealerHitsSoft17,
      playerCards: activeHandForEv.cards,
      trueCount: shoeRef.current.visibleRunningCount / Math.max(0.25, shoeRef.current.decksRemaining),
    }, evaluateHand(activeHandForEv).action)
    : null;

  const accuracyRate = strategyDecisions > 0
    ? Math.round(((strategyDecisions - strategyMistakes) / strategyDecisions) * 100)
    : 0;
  const hasOpenRound = ['playing', 'insurance', 'evenMoney', 'dealerRevealing', 'aiPlaying', 'dealing'].includes(gameState);
  const unresolvedHandWager = hasOpenRound ? getUnresolvedHandWager(playerSpots) : 0;
  const insuranceStillAtRisk = gameState === 'insurance'
    || (
      gameState === 'dealerRevealing'
      && dealerHand.length === 2
      && calculateTotal(dealerHand) === 21
    );
  const unresolvedInsuranceWager = insuranceStillAtRisk
    ? insuranceBets.reduce((sum, bet) => sum + bet, 0)
    : 0;
  const sessionPnl = calculateRealizedPnl({
    bankroll,
    buyIns: totalBuyIns,
    unresolvedWager: unresolvedHandWager + unresolvedInsuranceWager,
  });

  return (
    <main className="app-shell" style={{
      position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', 
      color: 'var(--bone)',
      display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.4rem 2.25rem 1.5rem', boxSizing: 'border-box',
      overflow: 'hidden', userSelect: 'none'
    }}>
      
      <style>{`
        @keyframes chipGreenGlow {
          0% { transform: translateY(12px) scale(0.92); opacity: 0.35; }
          52% { transform: translateY(-7px) scale(1.08); box-shadow: 0 0 28px rgba(46, 204, 113, 0.7); }
          76% { transform: translateY(2px) scale(0.99); }
          100% { transform: translateY(0) scale(1); box-shadow: 0 0 12px rgba(46, 204, 113, 0.32); opacity: 1; }
        }
        @keyframes chipRedGlow {
          0% { transform: translateX(0) rotate(0); opacity: 1; }
          35% { transform: translateX(-5px) rotate(-3deg); box-shadow: 0 0 20px rgba(231, 76, 60, 0.55); }
          100% { transform: translateX(20px) rotate(5deg); opacity: 0.46; }
        }
        @keyframes cardRevealSlow {
          0% { transform: rotateY(90deg) scale(0.9); opacity: 0; }
          100% { transform: rotateY(0deg) scale(1); opacity: 1; }
        }
        .card-reveal { animation: cardRevealSlow 0.7s cubic-bezier(0.25, 1, 0.5, 1) forwards; }
        .chip-glow-green { animation: chipGreenGlow 760ms cubic-bezier(0.2, 0.85, 0.3, 1) both; background: rgba(46, 204, 113, 0.12); }
        .chip-glow-red { animation: chipRedGlow 680ms ease-in both; background: rgba(231, 76, 60, 0.12); }
        .chip-token { animation: chipSettle 420ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @keyframes chipSettle {
          from { margin-top: -18px; opacity: 0; filter: brightness(1.35); }
          to { margin-top: 0; opacity: 1; filter: brightness(1); }
        }
      `}</style>

      {showCheatSheet && (
        <CheatSheet
          onClose={() => setShowCheatSheet(false)}
          rules={rules}
          betSpread={betSpread}
          onBetSpreadChange={setBetSpread}
          bankroll={bankroll}
          aiSeatCount={aiSeatCount}
        />
      )}

      {showSettings && (
        <SettingsDrawer
          onClose={() => setShowSettings(false)}
          warnStrategy={warnStrategy}
          onWarnStrategyChange={setWarnStrategy}
          warnBetSizing={warnBetSizing}
          onWarnBetSizingChange={setWarnBetSizing}
          showActionEvs={showActionEvs}
          hideTotals={hideTotals}
          onHideTotalsChange={setHideTotals}
          resetBankroll={findPreset(rules)?.bankroll ?? STARTING_BANKROLL}
          onShowActionEvsChange={setShowActionEvs}
          showStrategyPopups={showStrategyPopups}
          onStrategyPopupsChange={setShowStrategyPopups}
          soundEnabled={soundEnabled}
          onSoundChange={setSoundEnabled}
          onExportLog={() => loggerRef.current.downloadCSV()}
          tablePace={tablePace}
          onTablePaceChange={setTablePace}
          dealMs={dealMs}
          dealSpeeds={DEAL_SPEEDS_MS}
          onDealMsChange={setDealMs}
          countDrillEnabled={countDrillEnabled}
          onCountDrillChange={setCountDrillEnabled}
          drillStats={countDrillStats}
          aiSeatCount={aiSeatCount}
          onAiSeatCountChange={changeAiSeatCount}
          rules={rules}
          onRulesChange={changes => setRules(current => normalizeRules({ ...current, ...changes }))}
          onPresetSelect={applyPreset}
          rulesLocked={!['betting', 'resolved'].includes(gameState)}
          sessionStatus={{
            accuracyRate,
            bankroll,
            buyIns: totalBuyIns,
            hands: sessionHands.length,
            pnl: sessionPnl,
          }}
          onResetSession={resetSession}
          history={history}
          onViewSession={(session) => { setShowSettings(false); setViewedSession(session); }}
          onViewLiveSession={() => { setShowSettings(false); setShowSession(true); }}
          gameSwitch={renderGameSwitch ? renderGameSwitch({ locked: hasOpenRound }) : null}
        />
      )}

      {countDrill && (
        <CountDrillModal
          actualCount={countDrill.actual}
          trueCount={countDrill.trueCount}
          decksRemaining={countDrill.decksRemaining}
          onResolve={resolveCountDrill}
        />
      )}

      <PopupModal
        isOpen={!!pendingAction}
        title={pendingAction?.type === 'betSizing'
          ? 'Bet sizing check'
          : pendingAction?.type === 'leaveTable' ? 'Time to leave this shoe' : 'Are you sure?'}
        correctLabel={pendingAction?.type === 'leaveTable' ? 'Switch tables' : undefined}
        extraAction={pendingAction?.type === 'leaveTable' && pendingAction.canSitOut
          ? { label: 'Sit out', onClick: () => resolvePendingAction('sitOut') }
          : null}
        category={pendingAction?.category}
        optimalAction={pendingAction?.optimal}
        rule={pendingAction?.rule}
        revealHint={pendingAction?.revealHint}
        onBack={dismissPendingAction}
        onCorrect={() => resolvePendingAction(false)}
        onHint={requestHint}
        onProceed={() => resolvePendingAction(true)}
      />


      {/* HEADER BAR */}
      <div className="header-bar">
        <div className="brand-lockup">
          <img
            className="brand-mark"
            src={`${import.meta.env.BASE_URL}brand/count-lab-logo.png`}
            alt=""
          />
          <div className="brand-copy">
            <h1>Count Lab</h1>
            {renderGameSwitch
              ? renderGameSwitch({ locked: hasOpenRound })
              : <span className="eyebrow">Blackjack training</span>}
          </div>
        </div>
        <BankrollScore
          value={bankroll}
          sessionPnl={sessionPnl}
          accuracyRate={accuracyRate}
          reloadOpen={showReload}
          onToggleReload={() => setShowReload(current => !current)}
          sessionOpen={showSession}
          onToggleSession={() => setShowSession(current => !current)}
        />
        <div className="header-actions">
          <button
            className={`topbar-button ${showCount ? 'is-on' : ''}`}
            onClick={() => setShowCount(!showCount)}
            aria-pressed={showCount}
          >
            <svg className="header-action-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2.5 12S6 5.6 12 5.6 21.5 12 21.5 12 18 18.4 12 18.4 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="2.7" />
            </svg>
            <span>{showCount ? 'Hide count' : 'Count'}</span>
          </button>
          <button className="topbar-button is-featured" onClick={() => setShowCheatSheet(true)}>
            Study guide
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

      {showReload && (
        <div className="popover-scrim" onClick={() => setShowReload(false)} aria-hidden="true" />
      )}
      {showReload && (
        <section className="session-panel" aria-label="Bankroll reload">
          <div className="reload-panel">
            <div className="reload-copy">
              <span className="eyebrow">Buy in</span>
              <strong>Add practice funds</strong>
            </div>
            <div className="reload-presets" aria-label="Reload presets">
              {[100, 500, 1000].map(amount => (
                <button key={amount} className={reloadAmount === amount ? 'is-selected' : ''} onClick={() => setReloadAmount(amount)}>
                  +${amount}
                </button>
              ))}
            </div>
            <label className="reload-custom" htmlFor="reload-amount">
              <span>Custom</span>
              <NumberField
                id="reload-amount"
                aria-label="Custom reload amount"
                min="1"
                max="100000"
                step="100"
                value={reloadAmount}
                onCommit={setReloadAmount}
                clamp={amount => Math.min(100000, Math.max(1, Math.round(amount)))}
              />
            </label>
            <button className="reload-confirm" onClick={() => addToBankroll()}>Add funds</button>
          </div>
        </section>
      )}

      {(showSession || viewedSession) && (
        <SessionOverlay
          live={!viewedSession}
          session={viewedSession || summarizeSession({
            buyIns: totalBuyIns,
            countDrillStats,
            decisions: strategyDecisions,
            hands: sessionHands,
            mistakes: strategyMistakes,
            rules,
            startedAt: sessionStartedRef.current,
          })}
          onClose={() => { setShowSession(false); setViewedSession(null); }}
        />
      )}

      {showCount && (
        <div className="count-panel" aria-live="polite">
          <div><span>Running count</span><strong>{shoeRef.current.visibleRunningCount > 0 ? '+' : ''}{shoeRef.current.visibleRunningCount}</strong></div>
          <div><span>True count</span><strong>{shoeRef.current.trueCount > 0 ? '+' : ''}{shoeRef.current.trueCount}</strong></div>
          <div><span>Decks left</span><strong>{shoeRef.current.decksRemaining.toFixed(1)}</strong></div>
        </div>
      )}

      {/* GAME BOARD TABLE */}
      <div className={`game-board is-${gameState} ${hideTotals ? 'hide-totals' : ''}`}>
        <ShoeTray
          dealtFraction={1 - shoeRef.current.cards.length / shoeRef.current.totalCards}
          decks={shoeRef.current.decks}
        />
        <DealerShoe
          remainingFraction={shoeRef.current.cards.length / shoeRef.current.totalCards}
          cutReached={shoeIsDone() && gameState !== 'shuffling'}
        />
        <ChipRack {...rackProps} />
        <svg className="table-rule-arc" viewBox="0 0 900 170" aria-hidden="true">
          <defs>
            <path id="table-rule-path" d="M 55 150 Q 450 -90 845 150" />
          </defs>
          <use href="#table-rule-path" className="table-rule-line" />
          <text className="table-rule-copy table-rule-copy-left" dy="-13">
            <textPath href="#table-rule-path" startOffset="19%" textAnchor="middle">INSURANCE PAYS 2 TO 1</textPath>
          </text>
          <text className="table-rule-copy table-rule-copy-center" dy="-23">
            <textPath href="#table-rule-path" startOffset="50%" textAnchor="middle">BLACKJACK PAYS {rules.blackjackPayout === 1.2 ? '6 TO 5' : '3 TO 2'}</textPath>
          </text>
          <text className="table-rule-copy table-rule-copy-right" dy="-13">
            <textPath href="#table-rule-path" startOffset="81%" textAnchor="middle">{rules.dealerHitsSoft17 ? 'DEALER MUST HIT SOFT 17' : 'DEALER STANDS ON ALL 17S'}</textPath>
          </text>
        </svg>
        {gameState === 'shuffling' ? (
          <>
            <div className="hand-zone dealer-zone shuffle-layout-spacer" aria-hidden="true">
              <div className="zone-label"><span>Dealer</span><strong>—</strong></div>
              <div className="card-row dealer-cards">
                <div className="shoe-placeholder"><span>♠</span><small>Shoe ready</small></div>
              </div>
            </div>
            <div className="hand-zone player-zone shuffle-layout-spacer" aria-hidden="true">
              <div className="zone-label"><span>Your hands</span><strong>—</strong></div>
              <div className="player-spots" style={{ display: 'flex', gap: '3rem', justifyContent: 'center', minHeight: '130px' }}>
                <div className="betting-prompt">
                  <span>PLACE YOUR WAGER</span>
                  <small>Choose separate wagers and the number of spots below</small>
                </div>
              </div>
            </div>
            <div className="shuffle-state" role="status" aria-live="polite">
              <div className="shuffle-table" aria-hidden="true">
                <div className="shuffle-deck">
                  <b className="shuffle-pile is-left" />
                  <b className="shuffle-pile is-right" />
                  {Array.from({ length: 22 }, (_, cardIndex) => (
                    <i
                      key={cardIndex}
                      className={cardIndex % 2 === 0 ? 'is-left' : 'is-right'}
                      style={{ '--shuffle-index': cardIndex }}
                    />
                  ))}
                  <b className="shuffle-pack" />
                  <em className="shuffle-cut" />
                </div>
              </div>
              <div className="shuffle-copy">
                <strong>Reshuffling shoe</strong>
                <span>Riffle, square and cut</span>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* DEALER AREA */}
            <div className="hand-zone dealer-zone">
              <div className={`zone-label is-total ${dealerHand.length === 0 ? 'is-empty' : ''}`} aria-label="Dealer total">
                <strong>
                  {['playing', 'insurance', 'evenMoney', 'aiPlaying', 'dealing'].includes(gameState)
                    ? dealerHand.length ? calculateTotal([dealerHand[0]]) : '—'
                    : dealerHand.length > 0 ? calculateTotal(dealerHand) : '—'}
                </strong>
              </div>
              <div className="card-row dealer-cards" style={{ '--card-count': dealerHand.length }}>
                {gameState === 'betting' ? (
                  <div className="shoe-placeholder">
                    <span>♠</span>
                    <small>Shoe ready</small>
                  </div>
                ) : (
                  dealerHand.map((card, i) => {
                    const hidden = ['playing', 'insurance', 'evenMoney', 'aiPlaying', 'dealing'].includes(gameState) && i === 1;
                    return <PlayingCard key={i} card={card} hidden={hidden} delay={getDealDelay('dealer', i)} />;
                  })
                )}
              </div>
            </div>

            {/* PLAYER SPOTS */}
            <div className="hand-zone player-zone">
              <div className="player-spots">
                {gameState === 'betting' ? (
                  <div className={`table-seats is-betting has-${aiSeatCount}-ai`}>
                    {getAiSeatsForCount(aiSeatCount).filter(seat => seat.position === 'post').reverse().map(renderIdleSeat)}
                    {Array.from({ length: numHands }, (_, spotIndex) => (
                      <div className="user-seat" key={spotIndex}>
                        <div
                          className={`bet-circle is-live ${numHands > 1 && Math.min(betTarget, numHands - 1) === spotIndex ? 'is-target' : ''}`}
                          data-bet-target={spotIndex}
                          onPointerDown={() => setBetTarget(spotIndex)}
                        >
                          {spotBets[spotIndex] > 0
                            ? renderChipStack(spotBets[spotIndex], null, false, denomination => removeChipFromBet(denomination, spotIndex))
                            : <span className="bet-circle-hint">BET</span>}
                        </div>
                        {numHands > 1 && <span className="ai-name is-you">Spot {spotIndex + 1}</span>}
                      </div>
                    ))}
                    {getAiSeatsForCount(aiSeatCount).filter(seat => seat.position === 'pre').reverse().map(renderIdleSeat)}
                  </div>
                ) : (
                  <div className={`table-seats has-${aiPlayers.length}-ai ${playerHandCount >= 3 ? 'is-compact' : ''} ${playerHandCount > 4 ? 'is-stacked' : ''}`}>
                    {aiPlayers.filter(seat => seat.position === 'post').reverse().map(renderAiSeat)}
                    <div className="player-spot-row">
                    {playerSpots.length === 0 && (
                      <div className="sitting-out">
                        <strong>Sitting out</strong>
                        <small>Keep the count while the table plays</small>
                      </div>
                    )}
                    {playerSpots.map((spot, sIdx) => (
                      <div key={sIdx} className="spot-group">
                        {spot.subHands.map((hand, hIdx) => {
                          const isActive = sIdx === activeSpotIndex && hIdx === activeSubHandIndex && gameState === 'playing';
                          const isNaturalBJ = isNaturalBlackjack(hand);
                          return (
                            <div key={hIdx} className={`player-hand ${isActive ? 'is-active' : ''} ${hand.outcome ? `is-${hand.outcome}` : ''}`}>
                              <div className="hand-meta">
                                <span>
                                  {spot.subHands.length > 1
                                    ? `${playerSpots.length > 1 ? `Spot ${sIdx + 1} · ` : ''}Hand ${hIdx + 1}`
                                    : playerSpots.length > 1 ? `Spot ${sIdx + 1}` : ''}
                                </span>
                                {hand.outcome && <b className={`is-${hand.outcome}`}>{OUTCOME_LABEL[hand.outcome] || hand.outcome}</b>}
                              </div>
                              <div className="hand-cards" style={{ '--card-count': hand.cards.length }}>
                                  {hand.cards.map((card, cIdx) => {
                                    const isDoubleCard = hand.isDoubled && cIdx === hand.cards.length - 1;
                                    return (
                                      <PlayingCard
                                        key={cIdx}
                                        card={card}
                                        compact
                                        delay={hand.isSplitHand ? cIdx * 90 : getDealDelay(`spot:${sIdx}`, cIdx)}
                                        hidden={isDoubleCard && hand.doubleCardFaceDown}
                                        peel={isDoubleCard && hand.doubleCardPeeling}
                                      />
                                    );
                                  })}
                              </div>
                              <div className={`hand-total ${isNaturalBJ ? 'is-natural' : ''}`}>
                                <span>
                                  {isNaturalBJ
                                    ? 'Blackjack'
                                    : hand.doubleCardFaceDown ? 'Double card down' : 'Total'}
                                </span>
                                <strong>{hand.doubleCardFaceDown ? '—' : isNaturalBJ && hideTotals ? '' : calculateTotal(hand.cards)}</strong>
                                </div>
                              <div className={`bet-circle ${hand.isDoubled ? 'is-doubled' : ''}`}>
                                {hand.isDoubled ? (
                                  <div className="double-stacks">
                                    <div>
                                      {renderChipStack(hand.bet / 2, hand.outcome, false, null, false)}
                                      {renderChipStack(hand.bet / 2, hand.outcome, false, null, false)}
                                    </div>
                                    <small>{formatMoney(hand.bet)}</small>
                                  </div>
                                ) : renderChipStack(
                                  hand.outcome === 'surrender' ? hand.bet / 2 : hand.bet,
                                  hand.outcome,
                                )}
                              </div>
                              <div className="hand-bet">
                                {formatMoney(hand.outcome === 'surrender' ? hand.bet / 2 : hand.bet)}
                                {hand.isDoubled && <b>2×</b>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                    </div>
                    {aiPlayers.filter(seat => seat.position === 'pre').reverse().map(renderAiSeat)}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {notice && (
        <div key={notice.key} className="table-notice" role="status" aria-live="polite">
          {notice.text}
        </div>
      )}

      {/* EVEN MONEY CONTROL OVERLAY OR CONTROLS */}
      {evenMoneyQueue.length > 0 ? (
        <div className="decision-bar">
          <div className="decision-copy">
            <span className="decision-kicker">Spot {evenMoneyQueue[0].spotIndex + 1} · Blackjack</span>
            <strong>Take guaranteed even money?</strong>
            <small>Dealer shows an Ace. This choice applies only to this hand.</small>
          </div>
          <button className="decision-button is-gold" onClick={() => executeEvenMoney(true)}>Take 1:1</button>
          <button className="decision-button" onClick={() => executeEvenMoney(false)}>Play it out</button>
        </div>
      ) : (
        <GameControls
          gameState={gameState}
          cardInFlight={cardInFlight}
          spotBets={spotBets}
          setSpotBet={updateSpotBet}
          numHands={numHands}
          setNumHands={updateSpotCount}
          limits={limits}
          onDeal={deal}
          onHit={() => handleAction('hit')}
          onStand={() => handleAction('stand')}
          onDouble={() => handleAction('double')}
          onSplit={() => handleAction('split')}
          onSurrender={() => handleAction('surrender')}
          canDouble={canDoubleHand(getCurrentActiveHand())}
          canSplit={canSplitCurrent()}
          canSurrender={canSurrenderNow(getCurrentActiveHand())}
          canResplit={(playerSpots[activeSpotIndex]?.subHands.length || 0) > 1}
          hintedAction={hintedAction}
          onHint={requestHint}
          onInsurance={executeInsurance}
          onTargetSpot={setBetTarget}
          rack={<ChipRack {...rackProps} docked />}
          surrenderOffered={Boolean(rules.lateSurrender)}
          onSitOut={aiSeatCount > 0 ? sitOutRound : null}
          onSwitchTables={switchTables}
          actionEvs={actionEvs}
          activeBet={activeHandForEv?.bet || 0}
        />
      )}
    </main>
  );
}
