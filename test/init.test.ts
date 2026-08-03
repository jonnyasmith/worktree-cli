import { strict as assert } from 'node:assert';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadWorktreeConfig } from '../src/config/index.js';
import { WORKTREE_CONFIG_TEMPLATE } from '../src/config/template.js';
import {
  cleanup,
  commitFile,
  initGitRepo,
  makeTempDir,
  parseJson,
  runCli,
} from './helpers.js';

/**
 * Uncomment every example block in the template: a line is YAML when it is a
 * top-level section key or is indented under one. Prose is neither.
 */
function uncommentExamples(template: string): string {
  const sectionKey = /^# (?:git|location|branch|copy|setup):$/u;

  return template
    .split('\n')
    .map((line) =>
      sectionKey.test(line) || line.startsWith('#   ') ? line.slice(2) : line,
    )
    .join('\n');
}

test('wt init writes the template at the repo root from a nested directory', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-'));

  try {
    initGitRepo(repoRoot);
    commitFile(repoRoot, 'README.md', '# repo\n', 'init');
    const nested = join(repoRoot, 'deep', 'nested');
    mkdirSync(nested, { recursive: true });

    const result = runCli(['init', '--json'], nested);

    assert.equal(result.status, 0);
    const configPath = join(repoRoot, 'worktree.yaml');
    const payload = parseJson(result.stdout) as Record<string, unknown>;
    assert.equal(payload.ok, true);
    assert.equal(payload.command, 'init');
    assert.equal(payload.filePath, configPath);
    assert.equal(payload.overwritten, false);
    assert.equal(readFileSync(configPath, 'utf8'), WORKTREE_CONFIG_TEMPLATE);
  } finally {
    cleanup([repoRoot]);
  }
});

test('the written template parses and leaves every setting at its default', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-default-'));

  try {
    initGitRepo(repoRoot);
    commitFile(repoRoot, 'README.md', '# repo\n', 'init');

    assert.equal(runCli(['init'], repoRoot).status, 0);

    assert.deepEqual(loadWorktreeConfig(repoRoot).config, {
      git: {},
      location: {},
      branch: { prefix: '' },
      copy: [],
      setup: [],
    });
  } finally {
    cleanup([repoRoot]);
  }
});

test('every commented example in the template is valid configuration', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-examples-'));

  try {
    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      uncommentExamples(WORKTREE_CONFIG_TEMPLATE),
    );

    const { config } = loadWorktreeConfig(repoRoot);

    assert.equal(config.git.remote, 'origin');
    assert.equal(config.location.root, '../my-repo-worktrees');
    assert.equal(config.branch.prefix, 'jonny/');
    assert.equal(config.copy.length, 3);
    assert.equal(config.setup.length, 4);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt init refuses to overwrite an existing config', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-exists-'));

  try {
    initGitRepo(repoRoot);
    commitFile(repoRoot, 'README.md', '# repo\n', 'init');
    const configPath = join(repoRoot, 'worktree.yaml');
    writeFileSync(configPath, 'branch:\n  prefix: mine/\n');

    const result = runCli(['init', '--json'], repoRoot);

    assert.equal(result.status, 1);
    assert.deepEqual(parseJson(result.stdout), {
      ok: false,
      command: 'init',
      code: 'CONFIG_ALREADY_EXISTS',
      message: `Configuration already exists at ${configPath}.`,
      filePath: configPath,
      hint: 'Pass --force to overwrite it.',
    });
    assert.equal(
      readFileSync(configPath, 'utf8'),
      'branch:\n  prefix: mine/\n',
    );
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt init --force rewrites the discovered worktree.yml in place', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-force-'));

  try {
    initGitRepo(repoRoot);
    commitFile(repoRoot, 'README.md', '# repo\n', 'init');
    const ymlPath = join(repoRoot, 'worktree.yml');
    writeFileSync(ymlPath, 'branch:\n  prefix: mine/\n');

    const result = runCli(['init', '--force', '--json'], repoRoot);

    assert.equal(result.status, 0);
    const payload = parseJson(result.stdout) as Record<string, unknown>;
    assert.equal(payload.filePath, ymlPath);
    assert.equal(payload.overwritten, true);
    assert.equal(readFileSync(ymlPath, 'utf8'), WORKTREE_CONFIG_TEMPLATE);
    assert.equal(loadWorktreeConfig(repoRoot).configPath, ymlPath);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt init outside a git repository fails without writing', () => {
  const plainDir = realpathSync(makeTempDir('wt-init-nonrepo-'));

  try {
    const result = runCli(['init', '--json'], plainDir);

    assert.equal(result.status, 1);
    const payload = parseJson(result.stdout) as Record<string, unknown>;
    assert.equal(payload.code, 'GIT_NOT_REPOSITORY');
    assert.equal(payload.command, 'init');
    assert.equal(loadWorktreeConfig(plainDir).configPath, null);
  } finally {
    cleanup([plainDir]);
  }
});

test('wt init rejects unknown arguments', () => {
  const repoRoot = realpathSync(makeTempDir('wt-init-usage-'));

  try {
    initGitRepo(repoRoot);
    commitFile(repoRoot, 'README.md', '# repo\n', 'init');

    const result = runCli(['init', 'extra', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const payload = parseJson(result.stdout) as Record<string, unknown>;
    assert.equal(payload.code, 'USAGE_ERROR');
    assert.equal(loadWorktreeConfig(repoRoot).configPath, null);
  } finally {
    cleanup([repoRoot]);
  }
});
