import { strict as assert } from 'node:assert';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  cleanup,
  commitFile,
  createLinkedWorktree,
  initGitRepo,
  makeTempDir,
  parseJson,
  prepareOriginRemote,
  runCli,
} from './helpers.js';

function writeConfig(repoRoot: string, contents: string) {
  writeFileSync(join(repoRoot, 'worktree.yaml'), contents);
}

test('wt create and setup preserve config error details', () => {
  const repoRoot = makeTempDir('wt-copy-config-error-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    writeConfig(repoRoot, 'unknown: value\n');

    const createResult = runCli(
      ['create', 'broken', 'config', '--json'],
      repoRoot,
    );
    assert.equal(createResult.status, 1, createResult.stderr);
    const configFilePath = realpathSync(join(repoRoot, 'worktree.yaml'));
    assert.deepEqual(parseJson(createResult.stdout), {
      ok: false,
      command: 'create',
      code: 'CONFIG_UNKNOWN_KEY',
      message: "Unknown configuration key 'unknown' in worktree.yaml.",
      filePath: configFilePath,
      path: 'unknown',
    });

    const setupResult = runCli(['setup', '--json'], repoRoot);
    assert.equal(setupResult.status, 1, setupResult.stderr);
    assert.deepEqual(parseJson(setupResult.stdout), {
      ok: false,
      command: 'setup',
      code: 'CONFIG_UNKNOWN_KEY',
      message: "Unknown configuration key 'unknown' in worktree.yaml.",
      filePath: configFilePath,
      path: 'unknown',
    });
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt create copies files, directories, fallback sources, excludes, optional sources, and symlinks', () => {
  const repoRoot = makeTempDir('wt-copy-create-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    writeConfig(
      repoRoot,
      [
        'copy:',
        '  - from:',
        '      - .env',
        '      - .env.example',
        '    to: .env',
        '  - from: .vscode',
        '    to: .vscode',
        '    exclude:',
        '      - workspaceStorage/**',
        '  - from: linked-source.txt',
        '    to: copied-from-symlink.txt',
        '  - from:',
        '      - missing.txt',
        '      - optional-missing.txt',
        '    to: optional.txt',
        '    optional: true',
      ].join('\n'),
    );

    writeFileSync(join(repoRoot, '.env.example'), 'ENV=example\n');
    writeFileSync(join(repoRoot, 'real-source.txt'), 'from-symlink\n');
    try {
      symlinkSync('real-source.txt', join(repoRoot, 'linked-source.txt'));
    } catch (error) {
      if (process.platform !== 'win32') {
        throw error;
      }

      writeFileSync(join(repoRoot, 'linked-source.txt'), 'from-symlink\n');
    }

    mkdirSync(join(repoRoot, '.vscode', 'workspaceStorage'), {
      recursive: true,
    });
    writeFileSync(
      join(repoRoot, '.vscode', 'settings.json'),
      '{"theme":"dark"}\n',
    );
    writeFileSync(
      join(repoRoot, '.vscode', 'workspaceStorage', 'ignored.txt'),
      'ignore me\n',
    );

    const result = runCli(
      ['create', 'copy', 'phase', '--auto-suffix', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      createdPath: string;
      branch: string;
      baseRef: string;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'copy-phase');
    assert.equal(parsed.baseRef, 'origin/main');
    assert.equal(
      readFileSync(join(parsed.createdPath, '.env'), 'utf8'),
      'ENV=example\n',
    );
    assert.equal(
      readFileSync(
        join(parsed.createdPath, '.vscode', 'settings.json'),
        'utf8',
      ),
      '{"theme":"dark"}\n',
    );
    assert.equal(
      existsSync(
        join(parsed.createdPath, '.vscode', 'workspaceStorage', 'ignored.txt'),
      ),
      false,
    );
    assert.equal(
      readFileSync(join(parsed.createdPath, 'copied-from-symlink.txt'), 'utf8'),
      'from-symlink\n',
    );
    assert.equal(existsSync(join(parsed.createdPath, 'optional.txt')), false);
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt setup fails on symlink cycles while copying directories', () => {
  const repoRoot = makeTempDir('wt-copy-cycle-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    writeConfig(
      repoRoot,
      ['copy:', '  - from: loopdir', '    to: copied'].join('\n'),
    );

    mkdirSync(join(repoRoot, 'loopdir'), { recursive: true });
    const loopPath = join(repoRoot, 'loopdir', 'up');
    if (process.platform === 'win32') {
      symlinkSync('..', loopPath, 'junction');
    } else {
      symlinkSync('..', loopPath);
    }

    const result = runCli(['setup', '--json'], repoRoot);

    assert.equal(result.status, 1, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      code: string;
      message: string;
    };

    assert.equal(parsed.ok, false);
    assert.equal(parsed.command, 'setup');
    assert.equal(parsed.code, 'COPY_SYMLINK_CYCLE');
    assert.match(parsed.message, /symlink cycle/i);
    assert.match(parsed.message, /loopdir[\\/]up/);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt setup copies from the current linked worktree root', () => {
  const repoRoot = makeTempDir('wt-copy-setup-linked-root-');
  const linkedRoot = makeTempDir('wt-copy-setup-linked-worktree-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    writeConfig(
      linkedRoot,
      ['copy:', '  - from: source.txt', '    to: copied.txt'].join('\n'),
    );
    writeFileSync(join(repoRoot, 'source.txt'), 'primary\n');
    writeFileSync(join(linkedRoot, 'source.txt'), 'linked\n');

    const result = runCli(['setup', '--json'], linkedRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as { ok: boolean; command: string };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'setup');
    assert.equal(
      readFileSync(join(linkedRoot, 'copied.txt'), 'utf8'),
      'linked\n',
    );
    assert.equal(existsSync(join(repoRoot, 'copied.txt')), false);
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});

test('wt setup skips existing copies by default and overwrites when configured', () => {
  const repoRoot = makeTempDir('wt-copy-setup-overwrite-');
  const linkedRoot = makeTempDir('wt-copy-setup-overwrite-worktree-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    writeConfig(
      linkedRoot,
      ['copy:', '  - from: source.txt', '    to: copied.txt'].join('\n'),
    );
    writeFileSync(join(linkedRoot, 'source.txt'), 'source\n');
    writeFileSync(join(linkedRoot, 'copied.txt'), 'existing\n');

    const skipped = runCli(['setup', '--json'], linkedRoot);
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.equal(
      readFileSync(join(linkedRoot, 'copied.txt'), 'utf8'),
      'existing\n',
    );

    writeConfig(
      linkedRoot,
      [
        'copy:',
        '  - from: source.txt',
        '    to: copied.txt',
        '    overwrite: true',
      ].join('\n'),
    );
    writeFileSync(join(linkedRoot, 'source.txt'), 'updated\n');

    const overwritten = runCli(['setup', '--json'], linkedRoot);
    assert.equal(overwritten.status, 0, overwritten.stderr);
    assert.equal(
      readFileSync(join(linkedRoot, 'copied.txt'), 'utf8'),
      'updated\n',
    );
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});
