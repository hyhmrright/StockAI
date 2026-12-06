import { expect, it } from 'vitest';
import { compareResearch, snapshotEvents } from './research-changes';

it('skips broken legacy news while preserving valid comparisons and events', () => {
  const old = { title: 'Old', source: 'wire', date: '', content: '', url: '' };
  const before = { symbol: 'A', capturedAt: 1, news: JSON.parse(JSON.stringify([null, old])) };
  const after = { symbol: 'A', capturedAt: 2, news: [old, { ...old, title: 'New' }] };
  expect(compareResearch(before, after)).toEqual([{ field: 'news', before: '—', after: 'New' }]);
  expect(snapshotEvents(before, after).map((e) => e.title)).toEqual(['Old', 'New']);
});
