import { calculateTotal } from './strategyEngine';

const getNumericValue = (card) => {
  if (card.numericValue !== undefined) return card.numericValue;
  if (['J', 'Q', 'K'].includes(card.value)) return 10;
  if (card.value === 'A') return 11;
  return Number(card.value);
};

export const isNaturalBlackjack = (hand) => (
  Boolean(hand)
  && !hand.isSplitHand
  && hand.cards.length === 2
  && calculateTotal(hand.cards) === 21
);

export const getEvenMoneyOffers = (spots) => (
  spots.flatMap((spot, spotIndex) => (
    spot.subHands
      .map((hand, handIndex) => (
        isNaturalBlackjack(hand) ? { spotIndex, handIndex } : null
      ))
      .filter(Boolean)
  ))
);

export const applyEvenMoneyDecision = (spots, offer, accepted) => (
  spots.map((spot, spotIndex) => ({
    ...spot,
    subHands: spot.subHands.map((hand, handIndex) => (
      spotIndex === offer.spotIndex && handIndex === offer.handIndex
        ? { ...hand, evenMoneyAccepted: accepted }
        : hand
    )),
  }))
);

export const getNaturalBlackjackSettlement = (hand, dealerHasBlackjack, payout = 1.5) => {
  if (!isNaturalBlackjack(hand)) return null;

  if (hand.evenMoneyAccepted) {
    return { outcome: 'win', returnAmount: hand.bet * 2 };
  }

  if (dealerHasBlackjack) {
    return { outcome: 'push', returnAmount: hand.bet };
  }

  return { outcome: 'win', returnAmount: hand.bet * (1 + payout) };
};

export const getInsuranceBets = (spots, buy) => (
  spots.map(spot => (
    buy && spot.subHands.some(hand => !isNaturalBlackjack(hand))
      ? (spot.subHands[0]?.bet || 0) / 2
      : 0
  ))
);

export const canSplitHand = (hand) => (
  Boolean(hand)
  && hand.status === 'playing'
  && hand.cards.length === 2
  && getNumericValue(hand.cards[0]) === getNumericValue(hand.cards[1])
);

export const canSurrenderHand = (hand) => (
  Boolean(hand)
  && hand.status === 'playing'
  && hand.cards.length === 2
  && !hand.isSplitHand
  && !hand.isDoubled
);

export const surrenderHand = (hand) => {
  if (!canSurrenderHand(hand)) throw new Error('Hand cannot be surrendered');
  return {
    hand: {
      ...hand,
      outcome: 'surrender',
      status: 'surrendered',
    },
    returnAmount: hand.bet / 2,
  };
};

export const splitHand = (hand, drawCard) => {
  if (!canSplitHand(hand)) throw new Error('Hand cannot be split');

  const splitAces = hand.cards[0].value === 'A';
  // Split aces take one card each, and a split hand dealt 21 has nothing left
  // to decide, so both stand on their own.
  const makeHand = (originalCard) => {
    const cards = [originalCard, drawCard()];
    return {
      cards,
      bet: hand.bet,
      status: splitAces || calculateTotal(cards) === 21 ? 'stood' : 'playing',
      outcome: null,
      isSplitAce: splitAces,
      isSplitHand: true,
      isDoubled: false,
    };
  };

  return [makeHand(hand.cards[0]), makeHand(hand.cards[1])];
};

export const findNextPlayableHand = (
  spots,
  startSpotIndex = 0,
  startHandIndex = 0,
  includeCurrent = false,
) => {
  for (let spotIndex = startSpotIndex; spotIndex < spots.length; spotIndex += 1) {
    const firstHandIndex = spotIndex === startSpotIndex
      ? startHandIndex + (includeCurrent ? 0 : 1)
      : 0;

    for (let handIndex = firstHandIndex; handIndex < spots[spotIndex].subHands.length; handIndex += 1) {
      if (spots[spotIndex].subHands[handIndex].status === 'playing') {
        return { spotIndex, handIndex };
      }
    }
  }

  return null;
};
