import type { Choice, RoomView } from './types';
export interface LessonPage {
  chapters: string[];
  chapter: number;
  step: number;
  steps: number;
  title: string;
  explanation: string;
  outcome: string | null;
  target: Choice | null;
  room: RoomView;
}
