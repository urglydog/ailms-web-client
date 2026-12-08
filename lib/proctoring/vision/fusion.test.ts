import { describe, expect, it } from 'vitest';
import { fuseTalking } from './fusion';

describe('fuseTalking', () => {
  it.each([
    [true, true, 'TALKING_DETECTED'],
    [true, false, 'LIP_MOVEMENT'],
    [false, true, null],
    [false, false, null],
  ])('môi=%s giọng=%s → %s', (lip, voice, expected) => {
    expect(fuseTalking(lip, voice)).toBe(expected);
  });
});
