export type Side = 'Us' | 'Ussr';
export type Mode = 'classic' | 'berlin';
export const other = (side: Side): Side => (side === 'Us' ? 'Ussr' : 'Us');
export const sides: Side[] = ['Ussr', 'Us'];
export const faction = { Us: 'США', Ussr: 'СССР', Neutral: 'Обе стороны' };
export const reasons: Record<string, string> = {
  Vp: 'Достигнут перевес в 20 победных очков',
  EuropeControl: 'Контроль Европы',
  Defcon: 'ДЕФКОН снизился до 1',
  Wargames: 'Событие «Военные игры»',
  CubanMissileCrisis: 'Переворот во время Карибского кризиса',
  HeldScoringCard: 'В руке осталась карта подсчёта',
  FinalScoring: 'Итоговый подсчёт десятого хода',
  Escalation: 'Напряжённость достигла 5',
  BerlinScoring: 'Итоговый подсчёт после шести раундов',
};
export interface Step {
  side: Side;
  key: string;
}
export interface Card {
  id: number;
  name: string;
  side: Side | 'Neutral';
  ops: number;
  text: string;
  scoring?: boolean;
  star?: boolean;
}
export interface Country {
  name: string;
  region: string;
  stability: number;
  keyState: boolean;
  us: number;
  ussr: number;
  neighbors: string[];
}
export interface Choice {
  key: string;
  label: string;
  country?: string;
  card?: number;
}
export interface View {
  turn: number;
  round: number;
  vp: number;
  phase: string;
  decider: Side;
  hand: Card[];
  opponentCount: number;
  board: Country[];
  inPlay: Card | null;
  tracks: [string, string][];
  notes: string[];
  log: string[];
  actions: Choice[];
  discard: Card[];
  removed: Card[];
  winner: { side: Side | null; reason: string } | null;
}
export interface Projection {
  views: Record<Side, View>;
  added: Step[];
}
export interface RoomView {
  code: string;
  mode: Mode;
  me: Side;
  revision: number;
  seats: Record<Side, string | null>;
  game: View | null;
}
