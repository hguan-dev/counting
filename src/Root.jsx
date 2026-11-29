import { useCallback, useState } from 'react';
import App from './App.jsx';
import BaccaratTable from './baccarat/BaccaratTable.jsx';
import GameSwitch from './components/GameSwitch.jsx';
import './baccarat/baccarat.css';

const STORAGE_KEY = 'count-lab-game';

const readGame = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'baccarat' ? 'baccarat' : 'blackjack';
  } catch {
    return 'blackjack';
  }
};

export default function Root() {
  const [game, setGame] = useState(readGame);
  const changeGame = useCallback((next) => {
    setGame(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage may be blocked; the choice just won't persist.
    }
  }, []);
  const renderGameSwitch = ({ locked = false } = {}) => (
    <GameSwitch game={game} onChange={changeGame} locked={locked} />
  );

  return game === 'baccarat'
    ? <BaccaratTable renderGameSwitch={renderGameSwitch} />
    : <App renderGameSwitch={renderGameSwitch} />;
}
