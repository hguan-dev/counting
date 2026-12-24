// Basic strategy and the expanded Hi-Lo index plays for shoe games, one set
// for H17 and one for S17. Each row lists dealer upcards 2 through Ace.
//
// A cell is a base play, optionally followed by an index play:
//   H:S8+    hit, stand at true count +8 or higher
//   S:H-1-   stand, hit at true count -1 or lower
//   S:D0+    stand, double at any positive running count
//   Ds:S0-   double, stand at any negative running count
// Plays: H hit, S stand, D double (else hit), Ds double (else stand),
// Y split, N don't split, R surrender. A pair cell written as a/b is
// "with double after split / without". In the surrender tables "." and N
// both mean no surrender, and the hand then plays its hard total.

const H17 = {
  hard: {
    17: 'S S S S S S S S S S',
    16: 'S S S S S H:S8+ H:S7+ H:S4+ H:S0+ H:S3+',
    15: 'S S S S S H:S11+ H:S10+ H:S8+ H:S4+ H:S5+',
    14: 'S S S S S H H H H H:S10+',
    13: 'S:H-1- S S S S H H H H H',
    12: 'H:S3+ H:S2+ S:H0- S:H-2- S H H H H H',
    11: 'D D D D D D D D D D:H-1-',
    10: 'D D D D D D D D:H-1- H:D4+ H:D3+',
    9: 'H:D1+ D D D D H:D3+ H H H H',
    8: 'H:D15+ H:D9+ H:D6+ H:D4+ H:D2+ H H H H H',
    7: 'H H H H:D10+ H:D9+ H H H H H',
  },
  soft: {
    21: 'S S S:D10+ S:D8+ S:D7+ S S S S S',
    20: 'S:D10+ S:D8+ S:D6+ S:D5+ S:D4+ S S S S S',
    19: 'S:D8+ S:D5+ S:D3+ S:D1+ Ds:S0- S S S S S',
    18: 'Ds:S0- Ds Ds Ds Ds S S H H H',
    17: 'H:D1+ D D D D H H H H H',
    16: 'H H:D4+ D D D H H H H H',
    15: 'H H:D7+ D D D H H H H H',
    14: 'H H:D7+ H:D2+ D D H H H H H',
    13: 'H:D12+ H:D7+ H:D3+ D:H0- D H H H H H',
  },
  pairs: {
    11: 'Y Y Y Y Y Y Y Y Y Y',
    10: 'N:Y10+ N:Y8+ N:Y6+ N:Y5+ N:Y4+ N N N N N',
    9: 'Y Y Y Y Y N:Y3+/N:Y7+ Y Y N N:Y2+/N:Y3+',
    8: 'Y Y Y Y Y Y Y Y Y:N8+/Y:N5+ Y',
    7: 'Y Y Y Y Y Y N:Y4+/N N N N',
    6: 'Y/N:Y1+ Y Y Y Y N N N N N',
    5: 'N N N N N N N N N N',
    4: 'N N:Y7+/N N:Y3+/N Y/N Y/N N N N N N',
    3: 'Y/N:Y8+ Y/N:Y3+ Y Y Y Y N:Y5+/N N N N',
    2: 'Y/N:Y7+ Y/N:Y3+ Y Y Y Y N:Y5+/N N N N',
  },
  surrender: {
    17: '. . . . . . . . . R',
    16: '. . . . . . N:R4+ R:N-1- R R',
    15: '. . . . . . N:R7+ N:R2+ R:N0- N:R-1+',
    14: '. . . . . . . N:R6+ N:R4+ N:R4+',
    '8,8': '. . . . . . . . N:R1+ R',
  },
};

const S17 = {
  hard: {
    ...H17.hard,
    16: 'S S S S S H:S8+ H:S7+ H:S4+ H:S0+ H:S9+',
    15: 'S S S S S H:S10+ H:S10+ H:S8+ H:S4+ H:S9+',
    14: 'S S S S S H H H H H',
    12: 'H:S3+ H:S2+ S:H0- S:H-2- S:H-1- H H H H H',
    11: 'D D D D D D D D D H:D1+',
    10: 'D D D D D D D D:H-1- H:D4+ H:D4+',
    9: 'H:D1+ D D D D H:D3+ H:D8+ H H H',
    7: 'H H H:D13+ H:D10+ H:D10+ H H H H H',
  },
  soft: {
    ...H17.soft,
    21: 'S S S:D10+ S:D8+ S:D8+ S S S S S',
    19: 'S:D8+ S:D5+ S:D3+ S:D1+ S:D1+ S S S S S',
    18: 'S:D0+ Ds Ds Ds Ds S S H H H:S1+',
    16: 'H:D13+ H:D4+ D D D H H H H H',
    15: 'H H:D7+ D:H0- D D H H H H H',
    14: 'H H:D7+ H:D2+ D:H-2- D H H H H H',
    13: 'H H:D7+ H:D3+ D:H0- D:H-2- H H H H H',
  },
  pairs: {
    ...H17.pairs,
    9: 'Y Y Y Y Y N:Y3+/N:Y6+ Y Y N N:Y3+/N:Y4+',
    8: 'Y Y Y Y Y Y Y Y Y:N9+/Y:N5+ Y',
    6: 'Y/N:Y2+ Y Y Y Y N N N N N',
    4: 'N N N:Y3+/N Y:N-1-/N Y/N N N N N N',
    3: 'Y:N0-/N:Y8+ Y/N:Y3+ Y/Y:N0- Y Y Y N:Y5+/N N N N',
  },
  surrender: {
    16: '. . . . . N:R12+ N:R4+ R:N-1- R R',
    15: '. . . . . . N:R7+ N:R2+ R:N0- N:R2+',
    14: '. . . . . . N:R12+ N:R7+ N:R4+ N:R6+',
    '8,8': '. . . . . . . . N:R1+ .',
  },
};

const PLAY = { '.': 'none', D: 'double', Ds: 'double', H: 'hit', N: 'none', R: 'surrender', S: 'stand', Y: 'split' };

const parsePlay = (token) => {
  const match = /^([A-Za-z.]+?)(-?\d+)?([+-])?$/.exec(token);
  if (!match || !(match[1] in PLAY)) throw new Error(`bad strategy token "${token}"`);
  return { code: match[1], n: match[2] === undefined ? null : Number(match[2]), sign: match[3] || null };
};

const parseCell = (token) => {
  const [base, index] = token.split(':');
  const baseCode = parsePlay(base).code;
  if (!index) return { base: PLAY[baseCode], baseCode, index: null };
  const { code, n, sign } = parsePlay(index);
  return { base: PLAY[baseCode], baseCode, index: { action: PLAY[code], code, n, sign } };
};

const parseRow = (row, side) => {
  const cells = row.split(' ').map((token) => {
    const sides = token.split('/');
    return parseCell(sides.length === 2 ? sides[side] : token);
  });
  if (cells.length !== 10) throw new Error(`strategy row needs ten cells: "${row}"`);
  return cells;
};

const parseSection = (section, side = 0) => Object.fromEntries(
  Object.entries(section).map(([hand, row]) => [hand, parseRow(row, side)]),
);

const parseGame = game => ({
  hard: parseSection(game.hard),
  soft: parseSection(game.soft),
  pairs: { das: parseSection(game.pairs, 0), noDas: parseSection(game.pairs, 1) },
  surrender: parseSection(game.surrender),
});

const TABLES = { H17: parseGame(H17), S17: parseGame(S17) };

export const gameOf = rules => (rules && rules.dealerHitsSoft17 === false ? 'S17' : 'H17');

/** The four tables for a set of rules, with the pair table already picked for DAS. */
export const getStrategyTables = (rules) => {
  const game = TABLES[gameOf(rules)];
  const das = rules ? Boolean(rules.doubleAfterSplit) : true;
  return { hard: game.hard, soft: game.soft, pairs: das ? game.pairs.das : game.pairs.noDas, surrender: game.surrender };
};

/** Cell for a dealer upcard (2 through 10, 11 for an Ace), or null if the row is absent. */
export const cellAt = (section, hand, dealer) => section[hand]?.[dealer - 2] ?? null;

/**
 * Whether an index applies. A zero index is a running-count play: 0+ needs a
 * positive running count and 0- a negative one. Every other index compares
 * the true count.
 */
export const indexApplies = (index, trueCount, runningCount) => {
  if (index.n === 0) return index.sign === '+' ? runningCount > 0 : runningCount < 0;
  return index.sign === '+' ? trueCount >= index.n : trueCount <= index.n;
};

const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

export const indexCode = (index) => {
  if (index.n === 0) return index.sign === '+' ? 'RC>0' : 'RC<0';
  return `${index.sign === '+' ? '≥' : '≤'} ${signed(index.n)}`;
};

export const indexPhrase = (index) => {
  if (index.n === 0) return `at any ${index.sign === '+' ? 'positive' : 'negative'} running count`;
  return `at TC ${signed(index.n)} or ${index.sign === '+' ? 'higher' : 'lower'}`;
};
