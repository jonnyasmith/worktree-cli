import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

function runCli(args: string[]) {
  const cliPath = fileURLToPath(new URL('../cli.js', import.meta.url));
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
  });

  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function parseJson(stdout: string) {
  return JSON.parse(stdout.trim());
}

test('wt --help works locally', () => {
  const result = runCli(['--help']);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /create/);
  assert.match(result.stdout, /setup/);
  assert.match(result.stdout, /list/);
});

test('wt setup reaches the setup handler', () => {
  const result = runCli(['setup', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'setup',
    message: 'setup complete',
  });
});

test('wt create without a label emits a JSON error', () => {
  const result = runCli(['create', '--json']);

  assert.equal(result.status, 1);
  assert.deepEqual(parseJson(result.stdout), {
    ok: false,
    command: 'create',
    code: 'USAGE_ERROR',
    message: 'create requires a label',
  });
});

test('wt still runs when the entrypoint is invoked through a symlink', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'wt-cli-symlink-'));
  const symlinkPath = join(tempDir, 'wt.js');
  const cliPath = fileURLToPath(new URL('../cli.js', import.meta.url));

  try {
    symlinkSync(cliPath, symlinkPath);

    const result = spawnSync(process.execPath, [symlinkPath, '--help'], {
      encoding: 'utf8',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Usage:/);
    assert.match(result.stdout, /create/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
