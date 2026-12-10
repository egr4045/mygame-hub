import { useState } from 'react';
import { cardName, cardText } from './cardsRu';
import { faction, type Card } from './types';
import catalogue from '../engine/rules/data/cards.json';

const periods: Record<string, string> = {
  Early: 'Ранняя война',
  Mid: 'Средняя война',
  Late: 'Поздняя война',
};
const cards = catalogue.cards.map((row) => {
  const card: Card = {
    id: row.id,
    name: row.name,
    text: row.text,
    ops: row.ops,
    side: row.side === 'US' ? 'Us' : row.side === 'USSR' ? 'Ussr' : 'Neutral',
    scoring: row.scoring,
    star: row.removed_after_event,
  };
  return {
    ...card,
    name: cardName(card),
    text: cardText(card),
    period: periods[row.phase] ?? 'Особая карта',
  };
});
export function CardReference() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const key = query.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
  const results = open
    ? cards.filter((c) =>
        [c.id, c.name, c.text, c.period, faction[c.side]]
          .join(' ')
          .toLocaleLowerCase('ru')
          .replaceAll('ё', 'е')
          .includes(key),
      )
    : [];
  return (
    <details className="rules cardReference" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Справочник всех 110 карт</summary>
      <label>
        Найти карту или эффект
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Название, номер или слово из события"
        />
      </label>
      <div className="referenceList">
        {results.map((c) => (
          <details key={c.id}>
            <summary>
              № {c.id} · {c.name}
            </summary>
            <small>
              {c.period} · {faction[c.side]} · {c.scoring ? 'Подсчёт региона' : c.ops + ' ОП'}
            </small>
            <p>{c.text}</p>
            {c.star && <small>После события карта выходит из игры.</small>}
          </details>
        ))}
      </div>
      {open && !results.length && <p role="status">Таких карт не найдено.</p>}
    </details>
  );
}
