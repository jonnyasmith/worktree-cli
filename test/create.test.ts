import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  cleanup,
  commitFile,
  createLinkedWorktree,
  initBareGitRepo,
  initGitRepo,
  makeTempDir,
  parseJson,
  prepareOriginRemote,
  runCli,
  runCommand,
  runGit,
} from './helpers.js';

function expectedWorktreePath(repoRoot: string, slug: string) {
  const canonicalRepoRoot = realpathSync(repoRoot);
  const worktreeRoot = join(
    dirname(canonicalRepoRoot),
    `${basename(canonicalRepoRoot)}-worktrees`,
  );
  return join(worktreeRoot, slug);
}

test('wt c creates a new worktree from an unquoted multi-word label', () => {
  const repoRoot = makeTempDir('wt-create-root-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const result = runCli(['c', 'my', 'new', 'worktree', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      repoRoot: string;
      worktreePath: string;
      createdPath: string;
      branch: string;
      baseRef: string;
      message: string;
    };

    const expectedPath = expectedWorktreePath(repoRoot, 'my-new-worktree');

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'create');
    assert.equal(parsed.repoRoot, realpathSync(repoRoot));
    assert.equal(parsed.worktreePath, expectedPath);
    assert.equal(parsed.createdPath, expectedPath);
    assert.equal(parsed.branch, 'my-new-worktree');
    assert.equal(parsed.baseRef, 'origin/main');
    assert.match(parsed.message, /my-new-worktree/);
    assert.equal(existsSync(expectedPath), true);
    assert.equal(existsSync(dirname(expectedPath)), true);
    assert.equal(
      runCommand(
        'git',
        ['rev-parse', '--verify', '--quiet', 'refs/heads/my-new-worktree'],
        { cwd: repoRoot },
      ).status,
      0,
    );
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create does not set an upstream tracking branch', () => {
  const repoRoot = makeTempDir('wt-create-no-upstream-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const result = runCli(['create', 'no-upstream', '--json'], repoRoot);
    assert.equal(result.status, 0, result.stderr);

    const upstream = runCommand(
      'git',
      ['rev-parse', '--abbrev-ref', 'no-upstream@{upstream}'],
      { cwd: repoRoot },
    );
    assert.notEqual(upstream.status, 0, 'branch should have no upstream set');
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create falls back to the current local branch when no remotes exist', () => {
  const repoRoot = makeTempDir('wt-create-local-branch-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');

    const result = runCli(['create', 'local', 'branch', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      branch: string;
      baseRef: string;
      createdPath: string;
    };

    const expectedPath = expectedWorktreePath(repoRoot, 'local-branch');

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'local-branch');
    assert.equal(parsed.baseRef, 'main');
    assert.equal(parsed.createdPath, expectedPath);
    assert.equal(existsSync(expectedPath), true);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt create falls back to HEAD when no remotes exist and HEAD is detached', () => {
  const repoRoot = makeTempDir('wt-create-detached-head-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    runGit(['checkout', '--detach'], repoRoot);

    const result = runCli(['create', 'detached', 'branch', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      branch: string;
      baseRef: string;
      createdPath: string;
    };

    const expectedPath = expectedWorktreePath(repoRoot, 'detached-branch');

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'detached-branch');
    assert.equal(parsed.baseRef, 'HEAD');
    assert.equal(parsed.createdPath, expectedPath);
    assert.equal(existsSync(expectedPath), true);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt rejects an unknown verb without changing git worktrees', () => {
  const repoRoot = makeTempDir('wt-create-rejected-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    const before = runGit(['worktree', 'list', '--porcelain'], repoRoot);

    const result = runCli(
      ['delete', 'old', 'auth', 'flow', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 1);
    assert.deepEqual(parseJson(result.stdout), {
      ok: false,
      code: 'UNKNOWN_COMMAND',
      message:
        "Unknown command 'delete'. Valid commands: create, setup, list, remove.",
      hint: 'wt create delete old auth flow',
    });
    assert.equal(runGit(['worktree', 'list', '--porcelain'], repoRoot), before);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt create discovers the repository from a nested directory', () => {
  const repoRoot = makeTempDir('wt-create-nested-');
  const nestedDir = join(repoRoot, 'nested', 'path');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });
    mkdirSync(nestedDir, { recursive: true });

    const result = runCli(
      ['create', 'nested', 'worktree', '--json'],
      nestedDir,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      branch: string;
      createdPath: string;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'create');
    assert.equal(parsed.branch, 'nested-worktree');
    assert.equal(
      parsed.createdPath,
      expectedWorktreePath(repoRoot, 'nested-worktree'),
    );
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create --dry-run validates without changing git state', () => {
  const repoRoot = makeTempDir('wt-create-dry-run-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const result = runCli(
      ['create', 'dry', 'run', '--dry-run', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      branch: string;
      createdPath: string;
    };

    const expectedPath = expectedWorktreePath(repoRoot, 'dry-run');

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'create');
    assert.equal(parsed.branch, 'dry-run');
    assert.equal(parsed.createdPath, expectedPath);
    assert.equal(existsSync(expectedPath), false);
    assert.equal(existsSync(dirname(expectedPath)), false);
    assert.notEqual(
      runCommand(
        'git',
        ['rev-parse', '--verify', '--quiet', 'refs/heads/dry-run'],
        { cwd: repoRoot },
      ).status,
      0,
    );
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create supports --auto-suffix when the label collides', () => {
  const repoRoot = makeTempDir('wt-create-suffix-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const first = runCli(['create', 'duplicate', '--json'], repoRoot);
    assert.equal(first.status, 0, first.stderr);

    const second = runCli(
      ['create', 'duplicate', '--auto-suffix', '--json'],
      repoRoot,
    );
    assert.equal(second.status, 0, second.stderr);
    const parsed = parseJson(second.stdout) as {
      ok: boolean;
      branch: string;
      createdPath: string;
    };

    const expectedPath = expectedWorktreePath(repoRoot, 'duplicate-1');

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'duplicate-1');
    assert.equal(parsed.createdPath, expectedPath);
    assert.equal(existsSync(expectedPath), true);
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create retries base ref resolution after --fetch', () => {
  const repoRoot = makeTempDir('wt-create-fetch-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: false });

    const missing = runCli(
      ['create', 'missing', 'base', '--base', 'origin/main', '--json'],
      repoRoot,
    );

    assert.equal(missing.status, 1);
    assert.deepEqual(parseJson(missing.stdout), {
      ok: false,
      command: 'create',
      code: 'BASE_REF_NOT_FOUND',
      message: "Resolved base ref 'origin/main' does not exist locally.",
      hint: 'Run with --fetch or update worktree.yaml.',
    });

    const fetched = runCli(
      [
        'create',
        'fetched',
        'base',
        '--base',
        'origin/main',
        '--fetch',
        '--json',
      ],
      repoRoot,
    );

    assert.equal(fetched.status, 0, fetched.stderr);
    const parsed = parseJson(fetched.stdout) as {
      ok: boolean;
      branch: string;
      baseRef: string;
      createdPath: string;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'fetched-base');
    assert.equal(parsed.baseRef, 'origin/main');
    assert.equal(
      parsed.createdPath,
      expectedWorktreePath(repoRoot, 'fetched-base'),
    );
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt create fetches an explicit remote-tracking base ref from that remote', () => {
  const repoRoot = makeTempDir('wt-create-explicit-fetch-');
  let originPath = '';
  let upstreamPath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    originPath = prepareOriginRemote(repoRoot, { fetch: false });

    upstreamPath = makeTempDir('wt-upstream-');
    initBareGitRepo(upstreamPath);
    runGit(['remote', 'add', 'upstream', upstreamPath], repoRoot);
    runGit(['push', 'upstream', 'main'], repoRoot);

    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      'git:\n  remote: upstream\n',
    );

    const result = runCli(
      [
        'create',
        'explicit',
        'base',
        '--base',
        'origin/main',
        '--fetch',
        '--json',
      ],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      branch: string;
      baseRef: string;
      createdPath: string;
    };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'explicit-base');
    assert.equal(parsed.baseRef, 'origin/main');
    assert.equal(
      parsed.createdPath,
      expectedWorktreePath(repoRoot, 'explicit-base'),
    );
    assert.equal(
      runCommand(
        'git',
        ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'],
        { cwd: repoRoot },
      ).status,
      0,
    );
  } finally {
    cleanup([repoRoot, originPath, upstreamPath]);
  }
});

test('wt create works from an existing linked worktree', () => {
  const repoRoot = makeTempDir('wt-create-linked-root-');
  const linkedRoot = makeTempDir('wt-create-linked-worktree-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    const result = runCli(
      ['create', 'linked', 'from', 'worktree', '--json'],
      linkedRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      branch: string;
      createdPath: string;
    };

    const canonicalLinkedRoot = realpathSync(linkedRoot);
    const expectedPath = join(
      dirname(canonicalLinkedRoot),
      `${basename(canonicalLinkedRoot)}-worktrees`,
      'linked-from-worktree',
    );

    assert.equal(parsed.ok, true);
    assert.equal(parsed.branch, 'linked-from-worktree');
    assert.equal(parsed.createdPath, expectedPath);
  } finally {
    cleanup([repoRoot, linkedRoot, remotePath]);
  }
});
