import { createRoot } from 'react-dom/client';
import { App } from './App';
import { connect, hub } from './network';
import './style.css';
import './table.css';
const root = createRoot(document.getElementById('root')!);
void connect()
  .then(() => root.render(<App />))
  .catch((e: Error) =>
    root.render(
      <main className="loading">
        <h2>Вход в Острова</h2>
        <p>{e.message}</p>
        <a href={hub}>Вернуться в GAMEHUB</a>
      </main>,
    ),
  );
