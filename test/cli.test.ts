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

test('wt --help lists verbs and aliases', () => {
  const result = runCli(['--help']);

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /create \(c\)/);
  assert.match(result.stdout, /setup \(s\)/);
  assert.match(result.stdout, /list \(ls\)/);
  assert.match(result.stdout, /remove/);
  assert.match(result.stdout, /--force-branch/);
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

test('wt s reaches the setup handler', () => {
  const result = runCli(['s', '--json']);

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

test('wt c without a label emits the canonical create usage error', () => {
  const result = runCli(['c', '--json']);

  assert.equal(result.status, 1);
  assert.deepEqual(parseJson(result.stdout), {
    ok: false,
    command: 'create',
    code: 'USAGE_ERROR',
    message: 'create requires a label',
  });
});

for (const [name, args, token, hint] of [
  [
    'bare multi-word label',
    ['my', 'new', 'worktree', '--json'],
    'my',
    'wt create my new worktree',
  ],
  [
    'mistyped verb',
    ['creat', 'my', 'thing', '--json'],
    'creat',
    'wt create creat my thing',
  ],
  [
    'quoted multi-word label',
    ['delete old auth flow', '--json'],
    'delete old auth flow',
    'wt create delete old auth flow',
  ],
  [
    'bare label after a repo option',
    ['--repo', '/tmp/other-repo', 'my', 'worktree', '--json'],
    'my',
    'wt create --repo /tmp/other-repo my worktree',
  ],
  ['undocumented l alias', ['l', '--json'], 'l', 'wt create l'],
  [
    'destructive near-miss delete',
    ['delete', 'my-worktree', '--json'],
    'delete',
    'wt remove my-worktree',
  ],
  [
    'destructive near-miss rm',
    ['rm', 'my-worktree', 'other', '--json'],
    'rm',
    'wt remove my-worktree other',
  ],
  ['destructive near-miss del', ['del', '--json'], 'del', 'wt remove'],
  ['destructive near-miss d', ['d', '--json'], 'd', 'wt remove'],
  [
    'destructive near-miss after a repo option',
    ['--repo', '/tmp/other-repo', 'rm', 'my-worktree', '--json'],
    'rm',
    'wt remove --repo /tmp/other-repo my-worktree',
  ],
] as const) {
  test(`wt rejects ${name} with a JSON unknown-command error`, () => {
    const result = runCli([...args]);

    assert.equal(result.status, 1);
    assert.deepEqual(parseJson(result.stdout), {
      ok: false,
      code: 'UNKNOWN_COMMAND',
      message: `Unknown command '${token}'. Valid commands: init, create, setup, list, remove.`,
      hint,
    });
  });
}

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
