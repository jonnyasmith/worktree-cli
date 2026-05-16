import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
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

test('wt create foo reaches the create handler', () => {
  const result = runCli(['create', 'foo', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'create',
    label: 'foo',
    message: 'create stub: foo',
  });
});

test('wt my new worktree dispatches to create mode', () => {
  const result = runCli(['my', 'new', 'worktree', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'create',
    label: 'my new worktree',
    message: 'create stub: my new worktree',
  });
});

test('wt list reaches the list handler', () => {
  const result = runCli(['list', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'list',
    message: 'list stub',
  });
});

test('wt ls aliases to list', () => {
  const result = runCli(['ls', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'list',
    message: 'list stub',
  });
});

test('wt setup reaches the setup handler', () => {
  const result = runCli(['setup', '--json']);

  assert.equal(result.status, 0);
  assert.deepEqual(parseJson(result.stdout), {
    ok: true,
    command: 'setup',
    message: 'setup stub',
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
