import { savedLocations, filterLocations, locationKey, withLocation } from '@/lib/saved-locations';

const rows = (...locs: (string | null)[]) => locs.map((location) => ({ location }));

describe('savedLocations', () => {
  it('lists each place once, most used first, dropping empty and TBD', () => {
    expect(savedLocations(rows(
      'אולם רמות, בת-ים', 'מתנ"ס גילה, ירושלים', 'אולם רמות, בת-ים', null, '', 'TBD', 'tbd', '  ',
    ))).toEqual(['אולם רמות, בת-ים', 'מתנ"ס גילה, ירושלים']);
  });

  it("treats spacing, case, quotes and hyphens as the same place, in its most used spelling", () => {
    expect(savedLocations(rows('אולם רמות  בת-ים', 'אולם רמות בת ים', 'אולם רמות בת-ים', 'Sports Hall', 'sports hall', 'Sports Hall'))).toEqual([
      'אולם רמות בת-ים', 'Sports Hall',
    ]);
  });

  it('orders equally used places alphabetically', () => {
    expect(savedLocations(rows('ב אולם', 'א אולם'))).toEqual(['א אולם', 'ב אולם']);
  });
});

describe('filterLocations', () => {
  const options = ['אולם רמות, בת-ים', 'מתנ"ס גילה, ירושלים', 'מועצה אזורית דרום השרון'];
  it('matches anywhere in the text, ignoring punctuation', () => {
    expect(filterLocations(options, 'ירושלים')).toEqual(['מתנ"ס גילה, ירושלים']);
    expect(filterLocations(options, 'בת ים')).toEqual(['אולם רמות, בת-ים']);
    expect(filterLocations(options, 'מתנס')).toEqual(['מתנ"ס גילה, ירושלים']);
  });
  it('returns everything for an empty query', () => {
    expect(filterLocations(options, '  ')).toEqual(options);
  });
  it('keys ignore case and punctuation', () => {
    expect(locationKey(' Hall - A ')).toBe(locationKey('hall a'));
  });
});

describe('withLocation', () => {
  const list = ['אולם רמות, בת-ים'];
  it('adds a newly saved place', () => {
    expect(withLocation(list, '  היכל  הספורט נתניה ')).toEqual(['אולם רמות, בת-ים', 'היכל הספורט נתניה']);
  });
  it('leaves the list alone for a known place, an empty one or TBD', () => {
    expect(withLocation(list, 'אולם רמות בת ים')).toBe(list);
    expect(withLocation(list, '')).toBe(list);
    expect(withLocation(list, null)).toBe(list);
    expect(withLocation(list, 'TBD')).toBe(list);
  });
});
