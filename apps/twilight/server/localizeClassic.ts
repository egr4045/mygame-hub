import catalogue from '../engine/rules/data/cards.json';
import { places } from '../src/atlas';
import { cardName, cardText } from '../src/cardsRu';
import type { Card, Projection } from '../src/types';

// The rules use English identifiers for lookups and replays. Only presentation fields are translated.
const names = new Map<string, string>([
  ...Array.from(places, ([id, place]) => [id, place.name] as [string, string]),
  ...catalogue.cards.map(
    ({ id, name }) => [name, cardName({ id, name } as Card)] as [string, string],
  ),
  ['USA', 'США'],
  ['US', 'США'],
  ['USSR', 'СССР'],
  ['DEFCON', 'ДЕФКОН'],
  ['Europe', 'Европа'],
  ['Asia', 'Азия'],
  ['Africa', 'Африка'],
  ['Middle East', 'Ближний Восток'],
  ['South America', 'Южная Америка'],
  ['Central America', 'Центральная Америка'],
  ['Southeast Asia', 'Юго-Восточная Азия'],
  ['Earth Satellite', 'Спутник Земли'],
  ['Animal in Space', 'Животное в космосе'],
  ['Man in Space', 'Человек в космосе'],
  ['Man in Earth Orbit', 'Человек на орбите Земли'],
  ['Lunar Orbit', 'Орбита Луны'],
  ['Eagle/Bear has Landed', 'Высадка на Луне'],
  ['Space Shuttle', 'Космический челнок'],
  ['Space Station', 'Космическая станция'],
  ['NORAD', 'НОРАД'],
]);
const pattern = [...names.keys()]
  .filter((name) => /[a-z]/i.test(name))
  .sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const terms = new RegExp('(?<![A-Za-z])(?:' + pattern + ')(?![A-Za-z])', 'g');
const ru = (s: string) => s.replace(terms, (name) => names.get(name)!);
export function localizeClassic(p: Projection): Projection {
  for (const v of Object.values(p.views)) {
    for (const c of [...v.hand, ...v.discard, ...v.removed, ...(v.inPlay ? [v.inPlay] : [])]) {
      c.name = cardName(c);
      c.text = cardText(c);
    }
    v.log = v.log.map(ru);
    v.notes = v.notes.map(ru);
    v.tracks = v.tracks.map(([name, value]) => [ru(name), ru(value)]);
    for (const a of v.actions) a.label = ru(a.label);
  }
  return p;
}
