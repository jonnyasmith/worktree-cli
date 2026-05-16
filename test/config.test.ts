import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  discoverWorktreeConfigFile,
  loadWorktreeConfig,
  resolveWorktreeConfigPaths,
} from '../src/config/index.js';
import { ConfigError } from '../src/config/errors.js';

function makeTempDir(prefix: string) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('loadWorktreeConfig returns a default config when no file exists', () => {
  const repoRoot = makeTempDir('wt-config-empty-');

  const result = loadWorktreeConfig(repoRoot);

  assert.equal(result.configPath, null);
  assert.deepEqual(result.config, {
    git: {},
    location: {},
    branch: { prefix: '' },
    copy: [],
    setup: [],
  });
});

test('discoverWorktreeConfigFile prefers worktree.yaml over worktree.yml', () => {
  const repoRoot = makeTempDir('wt-config-discover-');
  writeFileSync(join(repoRoot, 'worktree.yml'), 'git:\n  remote: yml\n');
  writeFileSync(join(repoRoot, 'worktree.yaml'), 'git:\n  remote: yaml\n');

  const discovered = discoverWorktreeConfigFile(repoRoot);
  assert.equal(discovered, join(repoRoot, 'worktree.yaml'));

  const result = loadWorktreeConfig(repoRoot);
  assert.equal(result.config.git.remote, 'yaml');
});

test('loadWorktreeConfig rejects unknown keys', () => {
  const repoRoot = makeTempDir('wt-config-unknown-');
  writeFileSync(join(repoRoot, 'worktree.yaml'), 'unknown: value\n');

  assert.throws(() => loadWorktreeConfig(repoRoot), ConfigError);

  try {
    loadWorktreeConfig(repoRoot);
    assert.fail('expected loadWorktreeConfig to throw');
  } catch (error) {
    assert(error instanceof ConfigError);
    assert.equal(error.code, 'CONFIG_UNKNOWN_KEY');
    assert.match(error.message, /unknown/i);
    assert.match(error.message, /unknown/);
  }
});

test('loadWorktreeConfig normalizes shorthand copy and setup entries', () => {
  const repoRoot = makeTempDir('wt-config-shorthand-');
  writeFileSync(
    join(repoRoot, 'worktree.yaml'),
    [
      'git:',
      '  remote: origin',
      'copy:',
      '  - .env',
      '  - from: .vscode',
      '    to: .vscode',
      '    optional: true',
      '    overwrite: true',
      '    exclude:',
      '      - workspaceStorage/**',
      'setup:',
      '  - pnpm install',
      '  - name: build',
      '    command: dotnet',
      '    args: [build]',
      '    optional: true',
      '    cwd: apps/web',
      '    env:',
      '      NODE_ENV: development',
    ].join('\n'),
  );

  const { config } = loadWorktreeConfig(repoRoot);

  assert.deepEqual(config.git, { remote: 'origin' });
  assert.deepEqual(config.copy, [
    {
      from: ['.env'],
      to: '.env',
      optional: false,
      overwrite: false,
      exclude: [],
    },
    {
      from: ['.vscode'],
      to: '.vscode',
      optional: true,
      overwrite: true,
      exclude: ['workspaceStorage/**'],
    },
  ]);
  assert.deepEqual(config.setup, [
    { run: 'pnpm install', optional: false },
    {
      name: 'build',
      command: 'dotnet',
      args: ['build'],
      optional: true,
      cwd: 'apps/web',
      env: { NODE_ENV: 'development' },
    },
  ]);
});

test('resolveWorktreeConfigPaths resolves repo, source, and target relative paths', () => {
  const repoRoot = '/repo';
  const sourceWorktreeRoot = '/linked/source';
  const targetWorktreeRoot = '/linked/target';

  const resolved = resolveWorktreeConfigPaths(
    {
      git: {},
      location: { root: '../repo-worktrees' },
      branch: { prefix: '' },
      copy: [
        {
          from: ['.env'],
          to: 'configs/app.env',
          optional: false,
          overwrite: false,
          exclude: [],
        },
      ],
      setup: [
        {
          run: 'pnpm install',
          optional: false,
          cwd: 'apps/web',
        },
      ],
    },
    {
      repoRoot,
      sourceWorktreeRoot,
      targetWorktreeRoot,
    },
  );

  assert.equal(resolved.location.root, '/repo-worktrees');
  assert.deepEqual(resolved.copy[0], {
    from: ['.env'],
    resolvedFrom: ['/linked/source/.env'],
    to: 'configs/app.env',
    resolvedTo: '/linked/target/configs/app.env',
    optional: false,
    overwrite: false,
    exclude: [],
  });
  assert.deepEqual(resolved.setup[0], {
    run: 'pnpm install',
    optional: false,
    cwd: 'apps/web',
    resolvedCwd: '/linked/target/apps/web',
  });
});

test('resolveWorktreeConfigPaths uses the source worktree root for copy sources', () => {
  const resolved = resolveWorktreeConfigPaths(
    {
      git: {},
      location: {},
      branch: { prefix: '' },
      copy: [
        {
          from: ['.env.example'],
          to: '.env',
          optional: false,
          overwrite: false,
          exclude: [],
        },
      ],
      setup: [],
    },
    {
      repoRoot: '/repo',
      sourceWorktreeRoot: '/repo/nested/worktree',
      targetWorktreeRoot: '/repo-worktrees/new-worktree',
    },
  );

  assert.deepEqual(resolved.copy[0].resolvedFrom, [
    '/repo/nested/worktree/.env.example',
  ]);
});

test('resolveWorktreeConfigPaths defaults location.root to a sibling worktrees directory', () => {
  const resolved = resolveWorktreeConfigPaths(
    {
      git: {},
      location: {},
      branch: { prefix: '' },
      copy: [],
      setup: [],
    },
    {
      repoRoot: '/home/user/my-repo',
    },
  );

  assert.equal(resolved.location.root, '/home/user/my-repo-worktrees');
});
