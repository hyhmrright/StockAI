import { expect, it } from 'vitest';
import { mergeEvents } from './event-history';

it('preserves local state and stable day-only ties on replay, but admits live arrivals', () => {
  const event = (id: string) => ({
    id,
    symbol: 'A',
    date: '2026-12-06',
    kind: 'news' as const,
    title: id,
    read: false,
  });
  const local = Array.from({ length: 2000 }, (_, i) => event(String(i)));
  local[0].read = true;
  const incoming = [event('0'), event('new'), event('new')];
  expect(mergeEvents(local, incoming, 'backup')).toEqual(local);
  const live = mergeEvents(local, incoming, 'live');
  expect(live).toEqual([event('new'), ...local.slice(0, -1)]);
  expect(mergeEvents(live, local, 'backup')).toEqual(live);
});
