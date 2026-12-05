import { describe, expect, it } from 'vitest';
import { isScheduled } from './scheduled';

describe('isScheduled', () => {
  it('só é programado se a data for depois de hoje', () => {
    expect(isScheduled('2026-12-05', '2026-12-04')).toBe(true);
    expect(isScheduled('2027-01-01', '2026-12-04')).toBe(true);
    expect(isScheduled('2026-12-04', '2026-12-04')).toBe(false);
    expect(isScheduled('2026-12-03', '2026-12-04')).toBe(false);
  });
});
