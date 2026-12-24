import { Card } from '../models/Card';
import { computeActionEvs } from './actionEv';
import { getDeviations } from './deviations';
import { calculateTotal, getDetailedPlay } from './strategyEngine';

const VALUES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];

// A spot counts as difficult when the best play beats the runner-up by less
// than this many units of the original bet. Around 30% of dealt hands
// qualify: 16 v 10, A,7 v 2 and 12 v 3 do, 11 v 6 and hard 19 don't.
export const QUIZ_MAX_EV_GAP = 0.08;

const randomItem = (items, random) => items[Math.floor(random() * items.length)];
const randomCard = (random, value) => new Card(randomItem(SUITS, random), value ?? randomItem(VALUES, random));

export const getEvGap = ({ cards, dealerCard, rules, trueCount }) => {
  const isPair = cards[0].numericValue === cards[1].numericValue;
  const { evs } = computeActionEvs({
    canDouble: true,
    canSplit: isPair,
    canSurrender: rules?.lateSurrender !== false,
    dealerUpCard: dealerCard,
    decks: rules?.decks ?? 6,
    doubleAfterSplit: rules?.doubleAfterSplit !== false,
    hitsSoft17: rules?.dealerHitsSoft17 !== false,
    playerCards: cards,
    trueCount,
  });
  const values = Object.values(evs).filter(Number.isFinite).sort((a, b) => b - a);
  return values.length > 1 ? values[0] - values[1] : Infinity;
};

// Close calls, plus any spot where the count changes the play.
export const isDifficultSpot = ({ cards, dealerCard, evaluation, rules, trueCount }) => (
  evaluation.type !== 'Basic Strategy'
  || getEvGap({ cards, dealerCard, rules, trueCount }) < QUIZ_MAX_EV_GAP
);

const TEN_VALUES = ['10', 'J', 'Q', 'K'];
const rankCard = (rank, random) => randomCard(random, rank === '10' ? randomItem(TEN_VALUES, random) : rank);

// Two cards for a chart hand: "16" is a hard total that is not a pair, "A,7"
// a soft hand, "8,8" a pair.
export const cardsForHand = (hand, random = Math.random) => {
  if (hand.includes(',')) return hand.split(',').map(rank => rankCard(rank, random));
  const total = Number(hand);
  const firsts = [];
  for (let first = 2; first <= 10; first += 1) {
    const second = total - first;
    if (second >= 2 && second <= 10 && second !== first) firsts.push(first);
  }
  const first = randomItem(firsts, random);
  return [rankCard(String(first), random), rankCard(String(total - first), random)];
};

// A count on or next to an index, so each index is asked from both sides.
const countNear = ({ n, sign }, random) => {
  if (n === 0) return randomItem([-2, -1, 1, 2], random);
  const step = sign === '+' ? 1 : -1;
  // Stay inside the count range the EV figures can be worked out for.
  return Math.max(-12, Math.min(12, n + step * randomItem([-2, -1, -1, 0, 0, 1], random)));
};

// Basic plays that depend on the rules or are easy to get wrong: every
// surrender, the soft doubles, the pair splits that stop partway across, and
// the hard totals on the edge of a double or a stand.
const RULE_SPOTS = [
  ...['16', '15', '14', '8,8'].flatMap(hand => [9, 10, 11].map(dealer => [hand, dealer])),
  ['17', 11],
  ...['A,8', 'A,7', 'A,6', 'A,5', 'A,4', 'A,3', 'A,2'].flatMap(hand => [2, 3, 4, 5, 6].map(dealer => [hand, dealer])),
  ...[7, 8, 9, 10, 11].map(dealer => ['A,7', dealer]),
  ...[2, 6, 7, 8, 9, 10, 11].map(dealer => ['9,9', dealer]),
  ...[['7,7', 7], ['7,7', 8], ['6,6', 2], ['6,6', 6], ['6,6', 7]],
  ...['4,4', '3,3', '2,2'].flatMap(hand => [2, 3, 4, 5, 6, 7, 8].map(dealer => [hand, dealer])),
  ...[['13', 2], ['12', 2], ['12', 3], ['12', 4], ['16', 7], ['11', 10], ['11', 11]],
  ...[['10', 9], ['10', 10], ['10', 11], ['9', 2], ['9', 3], ['9', 7]],
];

const dealerRank = dealer => (dealer === 11 ? 'A' : String(dealer));

// How often each kind of question comes up.
export const QUIZ_MIX = { deviation: 0.55, rule: 0.25 };

const deviationScenario = (rules, random) => {
  // Soft 21 only arises from splitting tens, and reads as a blackjack here.
  const deviations = getDeviations(rules).filter(deviation => deviation.cell.hand !== 'A,10');
  // Indices past +6 or below −6 almost never come up at the table.
  const weights = deviations.map(deviation => (Math.abs(deviation.at.n) > 6 ? 0.3 : 1));
  let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const deviation = deviations.find((_, index) => { pick -= weights[index]; return pick < 0; }) ?? deviations[0];
  return {
    cards: cardsForHand(deviation.cell.hand, random),
    dealerCard: rankCard(dealerRank(deviation.cell.dealer), random),
    // These are the plays for a hand that cannot surrender, so the question
    // is asked as a hand made by splitting.
    surrenderAllowed: deviation.cell.surrender !== 'without',
    trueCount: countNear(deviation.at, random),
  };
};

const ruleScenario = (rules, random) => {
  const [hand, dealer] = randomItem(RULE_SPOTS, random);
  return {
    cards: cardsForHand(hand, random),
    dealerCard: rankCard(dealerRank(dealer), random),
    surrenderAllowed: true,
    trueCount: 0,
  };
};

const closeCallScenario = (rules, random) => {
  for (;;) {
    const trueCount = Math.floor(random() * 9) - 3;
    const dealerCard = randomCard(random);
    const roll = random();
    let cards;
    if (roll < 0.25) {
      const value = randomItem(VALUES, random);
      cards = [randomCard(random, value), randomCard(random, value)];
    } else if (roll < 0.5) {
      cards = [randomCard(random, 'A'), randomCard(random, randomItem(['2', '3', '4', '5', '6', '7', '8', '9'], random))];
    } else {
      cards = [randomCard(random), randomCard(random)];
    }
    if (calculateTotal(cards) === 21) continue;

    const evaluation = getDetailedPlay(cards, dealerCard, trueCount, { rules });
    const scenario = { cards, dealerCard, evaluation, surrenderAllowed: true, trueCount };
    if (isDifficultSpot({ ...scenario, rules })) return scenario;
  }
};

/**
 * One quiz question. Most are an index play asked at a count on or next to
 * its index, some are basic plays that hinge on the table rules, and the
 * rest are close calls from random hands.
 */
export const buildQuizScenario = (rules, random = Math.random) => {
  const roll = random();
  const kind = roll < QUIZ_MIX.deviation ? 'deviation' : roll < QUIZ_MIX.deviation + QUIZ_MIX.rule ? 'rule' : 'close';
  if (kind === 'close') return { ...closeCallScenario(rules, random), kind };
  const scenario = kind === 'deviation' ? deviationScenario(rules, random) : ruleScenario(rules, random);
  const evaluation = getDetailedPlay(scenario.cards, scenario.dealerCard, scenario.trueCount, {
    allowSurrender: scenario.surrenderAllowed,
    rules,
  });
  return { ...scenario, evaluation, kind };
};
