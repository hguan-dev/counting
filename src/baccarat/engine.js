// 5 Treasures Baccarat: the deal, the drawing rules and how every wager settles.
// Cards are reduced to their baccarat point value: ace 1, 2-9 face value,
// tens and faces 0.

export const pointValue = (card) => {
  if (card.value === 'A') return 1;
  const parsed = parseInt(card.value, 10);
  return Number.isFinite(parsed) && parsed < 10 ? parsed : 0;
};

export const handTotal = cards => cards.reduce((sum, card) => sum + pointValue(card), 0) % 10;

// Banker's draw after the Player takes a third card of point value `third`.
export const bankerDrawsAfterThird = (bankerTotal, third) => {
  if (bankerTotal <= 2) return true;
  if (bankerTotal === 3) return third !== 8;
  if (bankerTotal === 4) return third >= 2 && third <= 7;
  if (bankerTotal === 5) return third >= 4 && third <= 7;
  if (bankerTotal === 6) return third === 6 || third === 7;
  return false;
};

// Deals one coup from `draw` and returns the hands plus the order the cards
// came out of the shoe, so the table can turn them over one at a time.
export const dealCoup = (draw) => {
  const player = [];
  const banker = [];
  const sequence = [];
  const give = (side) => {
    const card = draw();
    (side === 'player' ? player : banker).push(card);
    sequence.push({ card, side });
    return card;
  };
  give('player');
  give('banker');
  give('player');
  give('banker');

  const playerTwo = handTotal(player);
  const bankerTwo = handTotal(banker);
  if (playerTwo < 8 && bankerTwo < 8) {
    if (playerTwo <= 5) {
      const third = pointValue(give('player'));
      if (bankerDrawsAfterThird(bankerTwo, third)) give('banker');
    } else if (bankerTwo <= 5) {
      give('banker');
    }
  }
  return { banker, player, sequence, ...describeCoup(player, banker) };
};

export const describeCoup = (player, banker) => {
  const playerTotal = handTotal(player);
  const bankerTotal = handTotal(banker);
  const winner = playerTotal > bankerTotal ? 'player' : bankerTotal > playerTotal ? 'banker' : 'tie';
  const playerThree = player.length === 3;
  const bankerThree = banker.length === 3;
  const nines = (playerThree && playerTotal === 9 ? 1 : 0) + (bankerThree && bankerTotal === 9 ? 1 : 0);
  const bothSeven = playerTotal === 7 && bankerTotal === 7;
  const events = {
    blazingThree: bothSeven && playerThree && bankerThree,
    blazingTwo: bothSeven && !playerThree && !bankerThree,
    fortune7: winner === 'banker' && bankerThree && bankerTotal === 7,
    golden8: winner === 'player' && playerThree && playerTotal === 8,
    heavenlyBoth: nines === 2,
    heavenlyOne: nines === 1,
  };
  events.any = Object.values(events).some(Boolean);
  return { bankerTotal, events, playerTotal, winner };
};

export const DEFAULT_BACCARAT_RULES = {
  blazingTwoCardPays: 50,
  commissionFree: false,
  cutCards: 14,
  decks: 8,
};

export const DECK_CHOICES = [6, 8];
export const CUT_CARD_CHOICES = [14, 26, 52];
export const BLAZING_TWO_CARD_CHOICES = [50, 40];

export const normalizeBaccaratRules = (rules = {}) => ({
  blazingTwoCardPays: BLAZING_TWO_CARD_CHOICES.includes(rules.blazingTwoCardPays)
    ? rules.blazingTwoCardPays : DEFAULT_BACCARAT_RULES.blazingTwoCardPays,
  commissionFree: typeof rules.commissionFree === 'boolean'
    ? rules.commissionFree : DEFAULT_BACCARAT_RULES.commissionFree,
  cutCards: CUT_CARD_CHOICES.includes(rules.cutCards) ? rules.cutCards : DEFAULT_BACCARAT_RULES.cutCards,
  decks: DECK_CHOICES.includes(rules.decks) ? rules.decks : DEFAULT_BACCARAT_RULES.decks,
});

export const TIE_PAYS = 8;

// Net result per unit staked (to-one odds, -1 for a loss, 0 for a push).
export const settleWager = (wagerId, coup, rules = DEFAULT_BACCARAT_RULES) => {
  const { events, winner } = coup;
  switch (wagerId) {
    case 'player':
      return winner === 'player' ? 1 : winner === 'tie' ? 0 : -1;
    case 'banker':
      if (winner === 'tie') return 0;
      if (winner !== 'banker') return -1;
      if (rules.commissionFree) return events.fortune7 ? 0 : 1;
      return 0.95;
    case 'tie':
      return winner === 'tie' ? TIE_PAYS : -1;
    case 'fortune7':
      return events.fortune7 ? 40 : -1;
    case 'golden8':
      return events.golden8 ? 25 : -1;
    case 'heavenly9':
      return events.heavenlyBoth ? 75 : events.heavenlyOne ? 10 : -1;
    case 'blazing7':
      return events.blazingThree ? 200 : events.blazingTwo ? rules.blazingTwoCardPays : -1;
    case 'coverAll':
      return events.any ? 6 : -1;
    default:
      return 0;
  }
};

export const SIDE_BETS = [
  { id: 'fortune7', name: 'Fortune 7', short: 'F7', pays: () => '40 to 1', rule: 'Banker wins with a 3-card 7' },
  { id: 'golden8', name: 'Golden 8', short: 'G8', pays: () => '25 to 1', rule: 'Player wins with a 3-card 8' },
  { id: 'heavenly9', name: 'Heavenly 9', short: 'H9', pays: () => '10 to 1, both 75 to 1', rule: 'Player or Banker has a 3-card 9' },
  { id: 'blazing7', name: 'Blazing 7s', short: 'B7', pays: rules => `${rules.blazingTwoCardPays} to 1, 3-card 200 to 1`, rule: 'Both have a 7 on the same number of cards' },
  { id: 'coverAll', name: 'Cover All', short: 'CA', pays: () => '6 to 1', rule: 'Any treasure wins' },
];

// Tie is settled by the engine but is not offered at this table: no count
// here ever makes it a bet.
export const MAIN_BETS = [
  { id: 'player', name: 'Player', pays: () => '1 to 1' },
  { id: 'banker', name: 'Banker', pays: rules => (rules.commissionFree ? '1 to 1, 3-card 7 pushes' : '0.95 to 1') },
];

export const SIDE_BET_IDS = SIDE_BETS.map(bet => bet.id);
export const WAGER_IDS = [...SIDE_BET_IDS, ...MAIN_BETS.map(bet => bet.id)];
