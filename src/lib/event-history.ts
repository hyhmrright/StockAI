import type { ResearchEvent } from '../../shared/types';

const LIMIT = 2000;

// Keep local records (including read state). Day-only dates can tie: live arrivals
// go first, but restoring again must never displace an equally recent local record.
export function mergeEvents(
  local: ResearchEvent[],
  incoming: ResearchEvent[],
  source: 'live' | 'backup',
) {
  const seen = new Set<string>();
  function unique(event: ResearchEvent) {
    if (seen.has(event.id)) return false;
    seen.add(event.id);
    return true;
  }
  const existing = local.filter(unique);
  const added = incoming.filter(unique);
  const ordered = source === 'backup' ? existing.concat(added) : added.concat(existing);
  return ordered
    .map((event) => {
      // Price alerts display only the day, but their ID preserves the quote time.
      const stamp = event.kind === 'price' && /^price:.+:(?:upper|lower):(\d+)$/.exec(event.id);
      const quote = stamp ? new Date(Number(stamp[1]) * 1000) : null;
      const time =
        quote && Number.isFinite(+quote) && quote.toISOString().slice(0, 10) === event.date
          ? +quote
          : Date.parse(event.date);
      return { event, time: Number.isNaN(time) ? -Infinity : time };
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, LIMIT)
    .map((x) => x.event);
}
