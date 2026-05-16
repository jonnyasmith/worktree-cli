import { strict as assert } from 'node:assert';
import { mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  cleanup,
  commitFile,
  initGitRepo,
  makeTempDir,
  runGit,
} from './helpers.js';
import {
  detectGitRepository,
  resolveBaseRef,
  resolveGitRemoteName,
} from '../src/git/index.js';
import { GitError } from '../src/git/errors.js';

test('detectGitRepository resolves the current worktree and git common dir from nested paths', () => {
  const repoRoot = makeTempDir('wt-git-detect-');
  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    mkdirSync(join(repoRoot, 'nested', 'path'), { recursive: true });

    const detected = detectGitRepository({
      cwd: join(repoRoot, 'nested', 'path'),
    });

    const canonicalRepoRoot = realpathSync(repoRoot);

    assert.equal(detected.repoRoot, canonicalRepoRoot);
    assert.equal(detected.currentWorktreeRoot, canonicalRepoRoot);
    assert.match(detected.gitCommonDir, /\.git$/);
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveGitRemoteName prefers the configured remote when present', () => {
  const repoRoot = makeTempDir('wt-git-remote-config-');
  try {
    initGitRepo(repoRoot, 'main');
    runGit(['remote', 'add', 'origin', '/tmp/origin'], repoRoot);
    runGit(['remote', 'add', 'upstream', '/tmp/upstream'], repoRoot);

    const resolved = resolveGitRemoteName({
      repoRoot,
      preferredRemote: 'upstream',
    });

    assert.equal(resolved, 'upstream');
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveGitRemoteName defaults to origin when available', () => {
  const repoRoot = makeTempDir('wt-git-remote-origin-');
  try {
    initGitRepo(repoRoot, 'main');
    runGit(['remote', 'add', 'origin', '/tmp/origin'], repoRoot);
    runGit(['remote', 'add', 'upstream', '/tmp/upstream'], repoRoot);

    const resolved = resolveGitRemoteName({ repoRoot });

    assert.equal(resolved, 'origin');
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveGitRemoteName falls back to the only remote when origin is missing', () => {
  const repoRoot = makeTempDir('wt-git-remote-single-');
  try {
    initGitRepo(repoRoot, 'main');
    runGit(['remote', 'add', 'upstream', '/tmp/upstream'], repoRoot);

    const resolved = resolveGitRemoteName({ repoRoot });

    assert.equal(resolved, 'upstream');
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveGitRemoteName fails when remotes are ambiguous', () => {
  const repoRoot = makeTempDir('wt-git-remote-ambiguous-');
  try {
    initGitRepo(repoRoot, 'main');
    runGit(['remote', 'add', 'upstream', '/tmp/upstream'], repoRoot);
    runGit(['remote', 'add', 'fork', '/tmp/fork'], repoRoot);

    assert.throws(() => resolveGitRemoteName({ repoRoot }), GitError);
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveBaseRef prefers an explicitly configured base branch', () => {
  const repoRoot = makeTempDir('wt-git-base-config-');
  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    const commit = runGit(['rev-parse', 'HEAD'], repoRoot).trim();
    runGit(['update-ref', 'refs/remotes/origin/main', commit], repoRoot);

    const resolved = resolveBaseRef({
      repoRoot,
      remote: 'origin',
      preferredBaseBranch: 'refs/remotes/origin/main',
    });

    assert.equal(resolved, 'refs/remotes/origin/main');
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveBaseRef resolves the remote HEAD target before main or master', () => {
  const repoRoot = makeTempDir('wt-git-base-head-');
  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    const commit = runGit(['rev-parse', 'HEAD'], repoRoot).trim();
    runGit(['update-ref', 'refs/remotes/origin/main', commit], repoRoot);
    runGit(['update-ref', 'refs/remotes/origin/master', commit], repoRoot);
    runGit(
      ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'],
      repoRoot,
    );

    const resolved = resolveBaseRef({ repoRoot, remote: 'origin' });

    assert.equal(resolved, 'origin/main');
  } finally {
    cleanup([repoRoot]);
  }
});

test('resolveBaseRef falls back to master when HEAD and main are unavailable', () => {
  const repoRoot = makeTempDir('wt-git-base-master-');
  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    const commit = runGit(['rev-parse', 'HEAD'], repoRoot).trim();
    runGit(['update-ref', 'refs/remotes/origin/master', commit], repoRoot);

    const resolved = resolveBaseRef({ repoRoot, remote: 'origin' });

    assert.equal(resolved, 'origin/master');
  } finally {
    cleanup([repoRoot]);
  }
});
