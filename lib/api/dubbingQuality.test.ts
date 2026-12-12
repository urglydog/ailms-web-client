import { describe, expect, it } from 'vitest';
import { sortBySeverity, type FlaggedSentence } from './dubbingQuality';

const s = (seq: number, flags: string[]): FlaggedSentence => ({
  seq, flags, startSec: seq, endSec: seq + 1, sourceText: null, text: '', originalText: null,
});

describe('sortBySeverity', () => {
  it('đưa câu có thể sai nội dung lên trước câu chỉ đọc nhanh', () => {
    const input = [s(1, ['MAX_SPEED']), s(2, ['OVERRUN', 'NUMBER_MISMATCH']), s(3, ['OVERRUN']), s(4, ['UNTRANSLATED'])];
    expect(sortBySeverity(input).map((x) => x.seq)).toEqual([2, 4, 1, 3]);
  });
});
