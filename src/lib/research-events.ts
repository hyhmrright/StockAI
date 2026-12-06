import { mergeEvents } from './event-history';
import { updateWorkspace } from './research-store';
import { readPreference } from './research-preferences';
import { fetchMarketBundle, fetchAnnouncements } from './ipc';
import { snapshotEvents } from './research-changes';
import type { ResearchEvent } from '../../shared/types';
/** 用户显式刷新关注列表；只抓材料，不自动调用模型。 */
export async function refreshResearchEvents() {
  const watchlist = (await readPreference<{ sym: string }[]>('watchlist')) ?? [];
  const events: ResearchEvent[] = [];
  let failed = 0;
  for (let i = 0; i < watchlist.length; i += 3)
    await Promise.all(
      watchlist.slice(i, i + 3).map(async ({ sym }) => {
        const result = await fetchMarketBundle(sym).catch(() => null);
        if (result)
          events.push(
            ...snapshotEvents(undefined, {
              symbol: sym,
              capturedAt: Date.now(),
              news: result.news,
            }),
          );
        else failed++;
        if (/\d{6}/.test(sym)) {
          const announcements = await fetchAnnouncements(sym).catch(() => []);
          events.push(
            ...announcements.map((a) => ({
              id: a.id,
              symbol: sym,
              title: a.title,
              url: a.url,
              date: a.date,
              kind: 'news' as const,
              read: false,
            })),
          );
        }
      }),
    );
  await updateWorkspace((s) => ({ ...s, events: mergeEvents(s.events, events, 'live') }));
  if (failed) throw new Error(`${failed} symbols failed`);
}
