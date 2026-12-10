import { createConsoleLogger } from '@mygame/shared-types';
import { expect, it, vi } from 'vitest';
import { WriteQueue } from './index.js';

it('continues ordered writes after synchronous failures and rejected promises', async () => {
  const logger = createConsoleLogger();
  const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
  const queue = new WriteQueue(logger);
  const completed: string[] = [];

  queue.push('first', async () => completed.push('first'));
  queue.push('invalid input', () => {
    throw new Error('invalid input');
  });
  queue.push('storage failure', () => Promise.reject(new Error('storage failure')));
  queue.push('last', async () => completed.push('last'));
  await queue.drain();

  expect(completed).toEqual(['first', 'last']);
  expect(error.mock.calls.map(([, fields]) => fields?.label)).toEqual(['invalid input', 'storage failure']);
});
