import { strict as assert } from 'node:assert';
import { mkdirSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  cleanup,
  commitFile,
  createLinkedWorktree,
  initGitRepo,
  makeTempDir,
  parseJson,
  runCli,
} from './helpers.js';

function worktreeNames(result: any) {
  return result.worktrees.map((worktree: { path: string }) => worktree.path);
}

test('wt list reports primary and linked worktrees from a nested directory', () => {
  const repoRoot = makeTempDir('wt-list-repo-');
  const linkedRoot = makeTempDir('wt-list-linked-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    mkdirSync(join(repoRoot, 'nested'));
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    const result = runCli(['list', '--json'], join(repoRoot, 'nested'));

    assert.equal(result.status, 0, result.stderr);
    const canonicalRepoRoot = realpathSync(repoRoot);
    const canonicalLinkedRoot = realpathSync(linkedRoot);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      worktrees: Array<{
        current: boolean;
        primary: boolean;
        type: string;
        name: string;
        branch: string;
        dirty: boolean;
        path: string;
      }>;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'list');
    assert.equal(parsed.worktrees.length, 2);
    assert.deepEqual(
      worktreeNames(parsed).sort(),
      [canonicalRepoRoot, canonicalLinkedRoot].sort(),
    );

    const primary = parsed.worktrees.find((worktree) => worktree.primary);
    const linked = parsed.worktrees.find((worktree) => !worktree.primary);

    assert(primary);
    assert(linked);
    assert.equal(primary?.current, true);
    assert.equal(primary?.type, 'primary');
    assert.equal(primary?.branch, 'main');
    assert.equal(primary?.dirty, false);
    assert.equal(linked?.current, false);
    assert.equal(linked?.type, 'linked');
    assert.equal(linked?.branch, 'feature');
    assert.equal(linked?.dirty, false);
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});

test('wt list skips dirty checks for prunable worktrees', () => {
  const repoRoot = makeTempDir('wt-list-prunable-repo-');
  const linkedRoot = makeTempDir('wt-list-prunable-linked-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    mkdirSync(join(repoRoot, 'nested'));
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');
    const canonicalRepoRoot = realpathSync(repoRoot);
    const canonicalLinkedRoot = realpathSync(linkedRoot);
    rmSync(linkedRoot, { recursive: true, force: true });

    const result = runCli(['list', '--json'], join(repoRoot, 'nested'));

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      worktrees: Array<{
        current: boolean;
        primary: boolean;
        type: string;
        name: string;
        branch: string;
        dirty: boolean;
        missing: boolean;
        path: string;
      }>;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'list');
    assert.equal(parsed.worktrees.length, 2);
    assert.deepEqual(
      worktreeNames(parsed).sort(),
      [canonicalRepoRoot, canonicalLinkedRoot].sort(),
    );

    const prunable = parsed.worktrees.find(
      (worktree) => worktree.path === canonicalLinkedRoot,
    );
    assert(prunable);
    assert.equal(prunable?.dirty, false);
    assert.equal(prunable?.missing, true);

    const primary = parsed.worktrees.find(
      (worktree) => worktree.path === canonicalRepoRoot,
    );
    assert.equal(primary?.missing, false);
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});

test('wt ls aliases to list and prints a human-readable table', () => {
  const repoRoot = makeTempDir('wt-list-ls-');
  const linkedRoot = makeTempDir('wt-list-ls-linked-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    const result = runCli(['ls'], linkedRoot);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /primary/i);
    assert.match(result.stdout, /linked/i);
    assert.match(result.stdout, /feature/);
    assert.match(result.stdout, /^\*\s+/m);
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});

test('wt list supports --repo overrides', () => {
  const repoRoot = makeTempDir('wt-list-repo-override-');
  const linkedRoot = makeTempDir('wt-list-repo-override-linked-');
  const cwd = makeTempDir('wt-list-outside-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    const result = runCli(['--repo', repoRoot, 'list', '--json'], cwd);

    assert.equal(result.status, 0, result.stderr);
    const canonicalRepoRoot = realpathSync(repoRoot);
    const canonicalLinkedRoot = realpathSync(linkedRoot);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      worktrees: Array<{ path: string; primary: boolean }>;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'list');
    assert.deepEqual(
      parsed.worktrees.map((worktree) => worktree.path).sort(),
      [canonicalRepoRoot, canonicalLinkedRoot].sort(),
    );
    assert.equal(
      parsed.worktrees.find((worktree) => worktree.primary)?.path,
      canonicalRepoRoot,
    );
  } finally {
    cleanup([repoRoot, linkedRoot, cwd]);
  }
});
