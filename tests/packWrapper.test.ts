import { describe, expect, it } from 'vitest';
import { splitPackLabel } from '../src/components/cards/PackWrapper';

describe('splitPackLabel', () => {
  it('prints the set name big and the pack kind small', () => {
    expect(splitPackLabel('First Mistakes Booster')).toEqual(['First Mistakes', 'Booster']);
    expect(splitPackLabel('Regifted Gift Pack')).toEqual(['Regifted', 'Gift Pack']);
  });
  it('moves the admin "(gift)" suffix into the small line', () => {
    expect(splitPackLabel('Bad Matchups Booster (gift)')).toEqual(['Bad Matchups', 'Booster · Gift']);
    expect(splitPackLabel('Regifted Gift Pack (gift)')).toEqual(['Regifted', 'Gift Pack']);
  });
  it('keeps labels with no pack kind whole', () => {
    expect(splitPackLabel('Preview')).toEqual(['Preview', undefined]);
  });
});
