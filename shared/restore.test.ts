import { Database } from 'bun:sqlite';
import { test, expect, mock } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('desktop restore rolls back each stage, retries and preserves legacy preferences', async () => {
  const db = new Database(':memory:');
  const dir = join(import.meta.dir, '../src-tauri/migrations');
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(join(dir, file), 'utf8'));
  mock.module('@tauri-apps/api/core', () => ({ isTauri: () => true }));
  mock.module('../src/lib/db', () => ({
    getDb: async () => ({
      select: (sql: string, args: (string | number)[] = []) => db.query(sql).all(...args),
      execute: (sql: string, args: (string | number)[]) => db.query(sql).run(...args),
    }),
  }));
  const legacy = [{ sym: 'OLD', name: 'old' }];
  mock.module('../src/lib/store', () => ({
    getStore: async () => ({ get: (key: string) => (key === 'watchlist' ? legacy : undefined) }),
  }));
  try {
    const { createBackup, restoreBackup } = await import('../src/lib/research-backup');
    const { onRestore } = await import('../src/lib/research-preferences');
    let notifications = 0;
    const stop = onRestore(() => notifications++);
    const backup = await createBackup();
    backup.workspace.peers = ['A'];
    backup.watchlist = [{ sym: 'A', name: 'new' }];
    backup.alerts = { A: { enabled: true, symbol: 'A' } };
    backup.tables.analysis_records = [
      {
        symbol: 'A',
        analyzed_at: 1,
        type: 'deep',
        result_json: '{}',
        stock_info_json: null,
        news_json: null,
      },
    ];
    backup.tables.master_signals = [
      {
        master_id: 'm',
        symbol: 'A',
        signal: 'bullish',
        confidence: 80,
        price_at: null,
        recorded_at: 1,
      },
    ];
    backup.tables.positions = [
      {
        symbol: 'A',
        name: null,
        shares: 2,
        cost_price: 3,
        opened_at: 1,
        note: null,
        updated_at: 1,
      },
    ];
    for (const stage of [
      'analysis_records',
      'master_signals',
      'positions',
      'research',
      'watchlist',
      'price_alerts',
    ]) {
      const target = stage in backup.tables ? stage : `workspace_records WHEN NEW.key='${stage}'`;
      db.exec(
        `CREATE TRIGGER fault BEFORE INSERT ON ${target} BEGIN SELECT RAISE(ABORT,'injected'); END`,
      );
      await expect(restoreBackup(backup)).rejects.toThrow('injected');
      db.exec('DROP TRIGGER fault');
      const state = await createBackup();
      expect(state.workspace.peers).toEqual([]);
      expect(state.watchlist).toEqual(legacy);
      expect(state.alerts).toBeUndefined();
      for (const rows of Object.values(state.tables)) expect(rows).toHaveLength(0);
      expect(notifications).toBe(0);
    }
    await restoreBackup(backup);
    await restoreBackup(backup);
    const state = await createBackup();
    expect(state.workspace.peers).toEqual(['A']);
    expect(state.watchlist).toEqual([...legacy, { sym: 'A', name: 'new' }]);
    expect(state.alerts).toEqual(backup.alerts);
    for (const rows of Object.values(state.tables)) expect(rows).toHaveLength(1);
    expect(notifications).toBe(2);
    stop();
  } finally {
    db.close();
  }
});
