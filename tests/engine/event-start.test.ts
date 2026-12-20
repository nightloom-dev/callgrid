import { expect, it } from 'vitest';
import { eventStart } from '../../src/modules/engine/core.ts';

it('eventStart: a fresh trigger is the start; older than 5 s or zero means now', () => {
  expect(eventStart(1000, 1200)).toBe(1000);
  expect(eventStart(1000, 6000)).toBe(1000);
  expect(eventStart(1000, 6001)).toBe(6001);
  expect(eventStart(0, 500)).toBe(500);
});
