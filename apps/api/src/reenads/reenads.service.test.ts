import { describe, expect, it } from 'vitest';
import { validateReenAdsAudience } from './reenads.service';

describe('validateReenAdsAudience', () => {
  it('accepts 25 locations with individual city radii', () => {
    const cities = Array.from({ length: 24 }, (_, index) => ({
      key: `city-${index}`,
      radius: 10 + index,
      distance_unit: 'kilometer',
    }));

    expect(() => validateReenAdsAudience({
      geo_locations: { countries: ['BO'], cities },
    })).not.toThrow();
  });

  it('rejects more than 25 selected locations', () => {
    const cities = Array.from({ length: 25 }, (_, index) => ({
      key: `city-${index}`,
      radius: 10,
      distance_unit: 'kilometer',
    }));

    expect(() => validateReenAdsAudience({
      geo_locations: { countries: ['BO'], cities },
    })).toThrow('25 ubicaciones');
  });

  it.each([0, 101])('rejects a radius of %s km', (radius) => {
    expect(() => validateReenAdsAudience({
      geo_locations: {
        custom_locations: [{ latitude: -17, longitude: -67, radius, distance_unit: 'kilometer' }],
      },
    })).toThrow('entre 1 y 100 km');
  });
});
