import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test.skipIf(process.platform === 'win32')('Rust hook skips only a missing cargo', () => {
  const config = Bun.YAML.parse(
    readFileSync(new URL('../lefthook.yml', import.meta.url), 'utf8'),
  ) as {
    'pre-push': { commands: { 'rust-check': { run: string } } };
  };
  const command = config['pre-push'].commands['rust-check'].run;
  const run = (setup: string) =>
    Bun.spawnSync(['/bin/sh', '-c', setup + '\n' + command], { env: { PATH: '/dev/null' } });
  const missing = run('');
  expect(missing.exitCode).toBe(0);
  expect(missing.stdout.toString()).toContain('cargo not found');
  for (const code of [0, 42]) {
    const result = run(`cargo() { return ${code}; }`);
    expect(result.exitCode).toBe(code);
    expect(result.stdout.toString()).not.toContain('cargo not found');
  }
});
