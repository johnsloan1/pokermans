import { describe, expect, it } from 'vitest';
import { fromGameInput, gameDay, gameMonth, showDay, toGameInput } from '../src/domain/time';
import { localDay } from '../src/domain/study/exams';

describe('game clock (Central time)', () => {
  it('the day rolls over at midnight Central, not midnight UTC or on the device', () => {
    // 11:30 PM Central on Dec 17 is already Dec 18 in UTC.
    expect(gameDay(new Date('2026-12-18T05:30:00Z'))).toBe('2026-12-17');
    expect(gameDay(new Date('2026-12-18T06:00:00Z'))).toBe('2026-12-18');
    // 7 PM Central on Dec 31 is already the new month and year in UTC.
    expect(gameMonth(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12');
    expect(localDay(new Date('2026-12-18T05:30:00Z'))).toBe('2026-12-17');
  });

  it('follows daylight saving time (CDT in summer)', () => {
    expect(gameDay(new Date('2026-07-04T04:30:00Z'))).toBe('2026-07-03');
    expect(gameDay(new Date('2026-07-04T05:00:00Z'))).toBe('2026-07-04');
  });

  it('turns Central wall-clock times into the right moment and back', () => {
    expect(fromGameInput('2026-12-18T08:00').toISOString()).toBe('2026-12-18T14:00:00.000Z');
    expect(fromGameInput('2026-07-04T08:00').toISOString()).toBe('2026-07-04T13:00:00.000Z');
    expect(fromGameInput('2027-03-14T12:00').toISOString()).toBe('2027-03-14T17:00:00.000Z');
    expect(toGameInput(new Date('2026-12-18T14:00:00Z'))).toBe('2026-12-18T08:00');
    expect(toGameInput(fromGameInput('2027-11-07T09:15'))).toBe('2027-11-07T09:15');
  });

  it('shows a test date as the same calendar day everywhere', () => {
    expect(showDay('2026-12-18', { year: 'numeric', month: '2-digit', day: '2-digit' })).toMatch(/18/);
  });
});
