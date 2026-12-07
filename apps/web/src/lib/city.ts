import { cookies } from 'next/headers';
import { api, DEFAULT_CITY } from './api';

export async function citySelection(requested?: string) {
  const [cities, jar] = await Promise.all([api.cities(), cookies()]);
  const preferred = requested ?? jar.get('cinema-city')?.value;
  const city =
    cities.find((c) => c.slug === preferred) ??
    cities.find((c) => c.slug === DEFAULT_CITY) ??
    cities[0];
  return { cities, slug: city?.slug ?? DEFAULT_CITY, name: city?.name ?? 'Bengaluru' };
}
