import { z } from 'zod';
import { resources } from './board';
const value = z.number().int().min(0).max(64);
const bag = z.object({ wood: value, brick: value, wool: value, grain: value, ore: value });
const index = z.number().int().min(0).max(500);
export const settingsSchema = z
  .object({
    layout: z.enum(['spiral', 'random']).optional(),
    mode: z.enum(['classic', 'rush', 'sea']).default('classic'),
    interval: z.number().int().min(5).max(30).default(8),
    seats: z.number().int().min(2).max(8),
    target: z.number().int().min(3).max(20),
    discard: z.number().int().min(3).max(20),
    friendly: z.boolean(),
    balanced: z.boolean(),
    seconds: z.number().int().min(0).max(300),
    seed: z.number().int().min(0).max(4294967295),
  })
  .refine((s) => s.mode !== 'sea' || (s.seats >= 3 && s.seats <= 6), {
    message: 'Морской стол рассчитан на 3–6 игроков.',
  });
export type Settings = z.infer<typeof settingsSchema>;
export const defaults = (
  seed: number,
  seats = 4,
  mode: Settings['mode'] = 'classic',
): Settings => ({
  seed,
  seats,
  mode,
  layout: seats <= 4 ? 'spiral' : 'random',
  interval: 8,
  target: mode === 'sea' ? 13 : mode === 'classic' && seats === 2 ? 15 : 10,
  discard: mode === 'rush' || seats === 2 ? 9 : 7,
  friendly: mode === 'classic' && seats === 2,
  balanced: seats === 2,
  seconds: seats === 2 ? 30 : 60,
});
export const commandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('build'),
    kind: z.enum(['settlement', 'city', 'road', 'ship']),
    at: index,
  }),
  z.object({ type: z.literal('roll') }),
  z.object({ type: z.literal('end') }),
  z.object({ type: z.literal('buy') }),
  z.object({ type: z.literal('discard'), cards: bag }),
  z.object({ type: z.literal('robber'), at: index }),
  z.object({ type: z.literal('steal'), player: index }),
  z.object({
    type: z.literal('play'),
    card: z.enum(['knight', 'roads', 'plenty', 'monopoly']),
    pick: z.array(z.enum(resources)).max(2).default([]),
  }),
  z.object({ type: z.literal('bank'), give: z.enum(resources), get: z.enum(resources) }),
  z.object({ type: z.literal('offer'), give: bag, want: bag }),
  z.object({
    type: z.literal('respond'),
    offer: index.or(z.number().int().positive()),
    accept: z.boolean(),
  }),
  z.object({ type: z.literal('deal'), offer: z.number().int().positive(), with: index }),
  z.object({ type: z.literal('withdraw'), offer: z.number().int().positive() }),
  z.object({ type: z.literal('relocate'), from: index, to: index }),
  z.object({ type: z.literal('gold'), resource: z.enum(resources) }),
  z.object({ type: z.literal('vote') }),
  z.object({ type: z.literal('rushRoll') }),
  z.object({ type: z.literal('embargo'), player: index }),
  z.object({ type: z.literal('requestBuild') }),
  z.object({ type: z.literal('skipRoads') }),
]);
export type Command = z.infer<typeof commandSchema>;
