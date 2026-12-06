import { describe, it, expect, beforeEach } from 'vitest';
import { createBackup, restoreBackup, validateBackup } from './research-backup';
import { emptyWorkspace, readWorkspace, updateWorkspace } from './research-store';
describe('backup and restore', () => {
  beforeEach(() => localStorage.clear());
  it('roundtrips research data and merges repeated restores without duplicates', async () => {
    await updateWorkspace((s) => ({
      ...s,
      notes: [
        {
          id: 'note',
          symbol: 'A',
          thesis: 'Revenue grows',
          counterEvidence: 'Margin falls',
          reviewDate: '2026-12-01',
          status: 'open',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    }));
    const backup = await createBackup();
    localStorage.clear();
    await restoreBackup(backup);
    await restoreBackup(backup);
    expect((await readWorkspace()).notes).toHaveLength(1);
    expect(backup).not.toHaveProperty('app_settings');
  });
  it('validates all snapshot histories before changing storage', async () => {
    const b = await createBackup();
    (b.workspace.snapshots as unknown as Record<string, unknown>).A = 'invalid';
    expect(() => validateBackup(b)).toThrow();
    expect(await readWorkspace()).toEqual(emptyWorkspace());
  });
  it('rejects unsupported versions and impossible ledger histories', async () => {
    const b = await createBackup();
    expect(() => validateBackup({ ...b, version: 2 })).toThrow();
    b.workspace.ledger = [
      {
        id: 'x',
        account: 'a',
        symbol: 'A',
        currency: 'USD',
        kind: 'sell',
        date: '2026-01-01',
        shares: 1,
        price: 1,
        fees: 0,
        amount: 0,
        note: '',
      },
    ];
    await expect(restoreBackup(b)).rejects.toThrow();
    expect((await readWorkspace()).ledger).toEqual([]);
  });
  it('strips unrelated configuration fields on input', async () => {
    const b = await createBackup();
    const validated = validateBackup({ ...b, apiKey: 'do-not-save', app_settings: { secret: 1 } });
    expect(validated).not.toHaveProperty('apiKey');
    expect(validated).not.toHaveProperty('app_settings');
  });
});

it('keeps newest events and local read state across capped restores and a price alert', async () => {
  localStorage.clear();
  const { recordPriceEvent } = await import('./record-price-event');
  const event = (i: number) => ({
    id: String(i),
    symbol: 'A',
    title: 'test',
    kind: 'price' as const,
    date: new Date(i * 1000).toISOString(),
    read: false,
  });
  const backup = await createBackup();
  backup.workspace.events = [event(2001), event(2001), event(2000), event(0)];
  const local = Array.from({ length: 2000 }, (_, i) => event(2000 - i));
  local[0].read = true;
  await updateWorkspace((s) => ({ ...s, events: local }));
  for (let i = 0; i < 2; i++) {
    await restoreBackup(backup);
    expect((await readWorkspace()).events).toEqual([event(2001), ...local.slice(0, -1)]);
  }
  recordPriceEvent(
    { symbol: 'A', price: 2, timestamp: 2002 } as Parameters<typeof recordPriceEvent>[0],
    'upper',
    1,
  );
  await restoreBackup(backup);
  expect((await readWorkspace()).events).toEqual([
    expect.objectContaining({ id: 'price:A:upper:2002' }),
    event(2001),
    ...local.slice(0, -2),
  ]);
});

describe('invalid import is atomic', () => {
  const buy = {
    id: 'x',
    account: 'a',
    symbol: 'A',
    currency: 'USD',
    kind: 'buy',
    date: '2026-01-01',
    shares: 10,
    price: 100,
    fees: 1,
    amount: 0,
    note: '',
  } as const;
  const news = { title: 'Report', source: 'wire', date: '', url: '', content: '' };
  beforeEach(async () => {
    localStorage.clear();
    await updateWorkspace((s) => ({ ...s, peers: ['local'] }));
  });
  it('rejects duplicate IDs within a file, but permits replay of a valid buy', async () => {
    const local = await readWorkspace();
    const b = await createBackup();
    b.workspace.peers = ['incoming'];
    b.workspace.ledger = [buy, buy];
    await expect(restoreBackup(b)).rejects.toThrow('Duplicate transaction ID');
    expect(await readWorkspace()).toEqual(local);
    b.workspace.ledger = [buy];
    await restoreBackup(b);
    await restoreBackup(b);
    expect((await readWorkspace()).ledger).toEqual([buy]);
  });
  it.each([null, {}, { ...news, title: ' ' }, { ...news, url: 3 }, { ...news, content: null }])(
    'rejects broken news %j',
    async (bad) => {
      const local = await readWorkspace();
      const b = await createBackup();
      b.workspace.ledger = [buy];
      Object.assign(b.workspace.snapshots, {
        A: [{ symbol: 'A', capturedAt: 1, news: [news, bad] }],
      });
      await expect(restoreBackup(b)).rejects.toThrow('Invalid snapshots');
      expect(await readWorkspace()).toEqual(local);
    },
  );
});
