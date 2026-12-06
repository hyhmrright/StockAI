import { expect, it, vi } from 'vitest';
import { refreshResearchEvents } from './research-events';
import { readWorkspace, updateWorkspace } from './research-store';

vi.mock('./research-preferences', () => ({ readPreference: async () => [{ sym: '600000' }] }));
vi.mock('./ipc', () => ({
  fetchMarketBundle: async () => ({
    news: [{ title: 'Report', url: '', source: 'wire', date: '', content: '' }],
  }),
  fetchAnnouncements: async () => [
    { id: 'filing', title: 'Filing', date: '2026-01-01', url: 'https://example.com/filing' },
  ],
}));

it('persists news and announcements once and retains read state on manual refresh', async () => {
  localStorage.clear();
  await refreshResearchEvents();
  const first = (await readWorkspace()).events;
  expect(first).toHaveLength(2);
  expect(first).toContainEqual(
    expect.objectContaining({
      id: 'news:600000:Report',
      symbol: '600000',
      title: 'Report',
      read: false,
    }),
  );
  expect(first).toContainEqual(
    expect.objectContaining({
      id: 'filing',
      symbol: '600000',
      title: 'Filing',
      url: 'https://example.com/filing',
      read: false,
    }),
  );
  const marked = first.map((event) => ({ ...event, read: true }));
  await updateWorkspace((s) => ({ ...s, events: marked }));
  await refreshResearchEvents();
  expect((await readWorkspace()).events).toEqual(marked);
});
