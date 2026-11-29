const GAMES = [
  ['blackjack', 'Blackjack'],
  ['baccarat', 'Baccarat'],
];

export default function GameSwitch({ game, onChange, locked = false }) {
  return (
    <div className="game-switch" role="tablist" aria-label="Game">
      {GAMES.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={game === id}
          className={game === id ? 'is-selected' : ''}
          disabled={locked && game !== id}
          title={locked && game !== id ? 'Finish the hand to switch games' : undefined}
          onClick={() => game !== id && onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
