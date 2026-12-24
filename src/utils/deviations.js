import { cellAt, gameOf, getStrategyTables, indexApplies, indexCode, indexPhrase } from './strategyTables';

const DEALERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const HARD_TOTALS = [17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7];
const SOFT_TOTALS = [21, 20, 19, 18, 17, 16, 15, 14, 13];
const PAIR_VALUES = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const SURRENDER_HANDS = ['17', '16', '15', '14', '8,8'];

const LETTER = { double: 'D', hit: 'H', split: 'P', stand: 'S', surrender: 'R' };
const VERB = { double: 'Double', hit: 'Hit', split: 'Split', stand: 'Stand', surrender: 'Surrender' };

const surrenderOf = rules => !rules || rules.lateSurrender !== false;
const dasOf = rules => (rules ? Boolean(rules.doubleAfterSplit) : true);
const dealerName = dealer => (dealer === 11 ? 'Ace' : String(dealer));
export const pairHand = value => (value === 11 ? 'A,A' : `${value},${value}`);
export const softHand = total => `A,${total - 11}`;

// What a hand does once an index tells it not to surrender or not to split:
// it plays its hard total at that same count.
const hardPlayAt = (tables, total, dealer, index) => {
  if (total >= 18) return 'stand';
  const cell = cellAt(tables.hard, total, dealer);
  if (!cell) return 'hit';
  const runningCount = index.n === 0 ? (index.sign === '+' ? 1 : -1) : index.n;
  return cell.index && indexApplies(cell.index, index.n, runningCount) ? cell.index.action : cell.base;
};

const entry = ({ action, category, dealer, hand, index, surrender }) => ({
  category,
  matchup: `${hand} vs ${dealerName(dealer)}`,
  index: `${VERB[action]} ${indexPhrase(index)}`,
  cell: { code: `${LETTER[action]} ${indexCode(index)}`, dealer, hand, surrender },
  at: { n: index.n, sign: index.sign },
  play: { action },
});

/**
 * Every index play for a table, in chart order. Surrender indices are tagged
 * `with` and drop out when late surrender is not offered. A hard-total or
 * pair index on a hand that could also surrender is tagged `without`: it is
 * what a split or three-card hand plays, and what every hand plays at a
 * table without surrender.
 */
export const getDeviations = (rules) => {
  const tables = getStrategyTables(rules);
  const offered = surrenderOf(rules);
  // Whether a two-card hand would already have surrendered at the count where
  // `index` (a hard-total or pair index for the same hand) comes into play.
  const canSurrender = (hand, dealer, index) => {
    const cell = cellAt(tables.surrender, hand, dealer);
    if (!cell) return false;
    if (!cell.index) return cell.base === 'surrender';
    const runningCount = index.n === 0 ? (index.sign === '+' ? 1 : -1) : index.n;
    const play = indexApplies(cell.index, index.n, runningCount) ? cell.index.action : cell.base;
    return play === 'surrender';
  };
  const list = [];

  if (offered) {
    SURRENDER_HANDS.forEach((hand) => {
      DEALERS.forEach((dealer) => {
        const cell = cellAt(tables.surrender, hand, dealer);
        if (!cell?.index) return;
        const total = hand === '8,8' ? 16 : Number(hand);
        const action = cell.index.action === 'surrender' ? 'surrender' : hardPlayAt(tables, total, dealer, cell.index);
        list.push(entry({ action, category: 'Surrender', dealer, hand, index: cell.index, surrender: 'with' }));
      });
    });
  }

  HARD_TOTALS.forEach((total) => {
    DEALERS.forEach((dealer) => {
      const cell = cellAt(tables.hard, total, dealer);
      if (!cell?.index) return;
      const doubling = cell.base === 'double' || cell.index.action === 'double';
      list.push(entry({
        action: cell.index.action,
        category: doubling ? 'Doubling' : 'Hard totals',
        dealer,
        hand: String(total),
        index: cell.index,
        surrender: canSurrender(String(total), dealer, cell.index) ? 'without' : null,
      }));
    });
  });

  SOFT_TOTALS.forEach((total) => {
    DEALERS.forEach((dealer) => {
      const cell = cellAt(tables.soft, total, dealer);
      if (!cell?.index) return;
      list.push(entry({ action: cell.index.action, category: 'Soft totals', dealer, hand: softHand(total), index: cell.index, surrender: null }));
    });
  });

  PAIR_VALUES.forEach((value) => {
    DEALERS.forEach((dealer) => {
      const cell = cellAt(tables.pairs, value, dealer);
      if (!cell?.index) return;
      const action = cell.index.action === 'split' ? 'split' : hardPlayAt(tables, value * 2, dealer, cell.index);
      list.push(entry({
        action,
        category: 'Splitting',
        dealer,
        hand: pairHand(value),
        index: cell.index,
        surrender: value === 8 && canSurrender('8,8', dealer, cell.index) ? 'without' : null,
      }));
    });
  });

  return list;
};

export const getDeviationGuideGroups = (rules) => {
  const deviations = getDeviations(rules);
  const surrender = surrenderOf(rules);
  return [
    {
      title: 'Insurance',
      rows: [['Insurance / even money', 'Take at TC +3 or higher']],
    },
    ...['Surrender', 'Hard totals', 'Doubling', 'Soft totals', 'Splitting'].map(category => ({
      title: category,
      rows: deviations
        .filter(deviation => deviation.category === category)
        .map(deviation => [
          surrender && deviation.cell.surrender === 'without'
            ? `${deviation.matchup} (no surrender)`
            : deviation.matchup,
          deviation.index,
        ]),
    })).filter(group => group.rows.length > 0),
  ];
};

export const describeIndexSet = rules => (
  `Expanded ${gameOf(rules)} indices, ${dasOf(rules) ? 'DAS' : 'no DAS'}, ${surrenderOf(rules) ? 'late surrender' : 'no surrender'}`
);

/** Chart rows in display order: [hand key, row label]. */
export const DEVIATION_ROWS = [
  ...HARD_TOTALS.map(total => [String(total), `Hard ${total}`]),
  ...SOFT_TOTALS.map(total => [softHand(total), softHand(total)]),
  ...PAIR_VALUES.map(value => [pairHand(value), pairHand(value)]),
];
