import { describe, expect, it } from 'vitest';
import { COINS_PER_STUDY_HOUR } from '../src';

describe('constants', () => {
  it('converts one study hour to 100 coins', () => {
    expect(COINS_PER_STUDY_HOUR).toBe(100);
  });
});
