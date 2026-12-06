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
    db.exec(
      "INSERT INTO positions(symbol,shares,cost_price,opened_at,updated_at) VALUES ('OLD',9,17,11,12)",
    );
    const backup = await createBackup();
    const baseline = structuredClone(backup.tables);
    const local = baseline.positions[0];
    backup.workspace.peers = ['A'];
    backup.watchlist = [{ sym: 'A', name: 'new' }];
    backup.alerts = { A: { enabled: true, symbol: 'A' } };
    backup.tables.analysis_records = [
      {
        symbol: 'A',
        analyzed_at: 1,
        type: 'deep',
        result_json: '{"score":42}',
        analysis_key: 'analysis-A',
        metadata_json: '{"source":"test"}',
        stock_info_json: '{"symbol":"A"}',
        news_json: '[]',
      },
    ];
    backup.tables.master_signals = [
      {
        master_id: 'm',
        symbol: 'A',
        signal: 'bullish',
        confidence: 80,
        price_at: 12.5,
        analysis_key: 'analysis-A',
        model_fingerprint: 'model-1',
        recorded_at: 1,
      },
    ];
    backup.tables.positions = [
      {
        symbol: 'A',
        name: 'Alpha',
        shares: 2,
        cost_price: 3,
        opened_at: 1,
        note: 'imported',
        updated_at: 5,
      },
    ];
    const expected = structuredClone(backup.tables);
    // Legacy exports omit nullable columns added by later migrations.
    const legacyAnalysis = {
      symbol: 'OLD',
      analyzed_at: 2,
      type: 'deep',
      result_json: '{}',
      stock_info_json: null,
      news_json: null,
    };
    const legacySignal = {
      symbol: 'OLD',
      master_id: 'm',
      signal: 'neutral',
      confidence: 55,
      price_at: null,
      recorded_at: 3,
    };
    backup.tables.analysis_records.push(legacyAnalysis);
    backup.tables.master_signals.push(legacySignal);
    expected.analysis_records.push({ ...legacyAnalysis, analysis_key: null, metadata_json: null });
    expected.master_signals.push({ ...legacySignal, analysis_key: null, model_fingerprint: null });
    expected.positions.push(local);
    backup.tables.positions.push({ ...local, shares: 100, cost_price: 1 });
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
      expect(state.tables).toEqual(baseline);
      expect(notifications).toBe(0);
    }
    for (const attempt of [1, 2]) {
      await restoreBackup(backup);
      const state = await createBackup();
      expect(state.workspace.peers).toEqual(['A']);
      expect(state.watchlist).toEqual([...legacy, { sym: 'A', name: 'new' }]);
      expect(state.alerts).toEqual(backup.alerts);
      for (const rows of Object.values(state.tables))
        rows.sort((a, b) => String(a.symbol).localeCompare(String(b.symbol)));
      expect(state.tables).toEqual(expected);
      expect(notifications).toBe(attempt);
    }
    stop();
  } finally {
    db.close();
  }
});
