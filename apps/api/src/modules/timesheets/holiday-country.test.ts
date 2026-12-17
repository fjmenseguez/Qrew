import { describe, expect, it } from 'vitest';
import { holidaySourceCountries, normalizeCountryCode } from './holiday-country.js';

describe('holiday country matching', () => {
  it('maps Peru aliases to PE', () => {
    expect(normalizeCountryCode('Peru')).toBe('PE');
    expect(normalizeCountryCode('PE')).toBe('PE');
    expect(normalizeCountryCode('Lima, Peru')).toBe('PE');
  });

  it('uses US holidays for Peru employees via the Peru group', () => {
    const sources = holidaySourceCountries({
      employeeCountry: 'PE',
      calendars: [
        { name: 'United States', countries: ['US'], memberCountries: ['US'] },
        { name: 'Argentina', countries: ['AR'], memberCountries: ['AR'] },
        { name: 'Peru (US holidays)', countries: ['US'], memberCountries: ['PE'] },
      ],
    });
    expect(sources).toEqual(['US']);
  });

  it('does not mix AR and MX catalogs for an Argentine employee', () => {
    const sources = holidaySourceCountries({
      employeeCountry: 'Argentina',
      calendars: [
        { name: 'Argentina', countries: ['AR'], memberCountries: ['AR'] },
        { name: 'Mexico', countries: ['MX'], memberCountries: ['MX'] },
      ],
    });
    expect(sources).toEqual(['AR']);
  });
});
