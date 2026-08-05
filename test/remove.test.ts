import { strict as assert } from 'node:assert';
import { existsSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import {
  branchExists,
  cleanup,
  commitFile,
  createLinkedWorktree,
  makeTempDir,
  parseJson,
  prepareOriginRemote,
  runCli,
  runGit,
  setupRemovalRepo,
} from './helpers.js';

type RemoveOutcome = {
  name: string;
  path: string;
  branch: string | null;
  removed: boolean;
  branchDeleted: boolean;
  code?: string;
  message?: string;
};

type RemoveResult = {
  ok: boolean;
  command: string;
  code?: string;
  message: string;
  repoRoot: string;
  returnPath: string;
  dryRun: boolean;
  outcomes: RemoveOutcome[];
};

test('wt remove removes a merged worktree and deletes its branch', () => {
  const { repoRoot, worktreeRoot, canonicalRepoRoot } =
    setupRemovalRepo('wt-rm-basic');
  const worktreePath = join(worktreeRoot, 'done');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'done');
    const canonicalWorktreePath = realpathSync(worktreePath);

    const result = runCli(['remove', 'done', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim().split('\n').length, 1);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'remove');
    assert.equal(parsed.returnPath, canonicalRepoRoot);
    assert.equal(parsed.dryRun, false);
    assert.equal(parsed.outcomes.length, 1);
    // Exact shape: the non-interactive path never emits branchOverridden.
    assert.deepEqual(parsed.outcomes[0], {
      name: 'done',
      path: canonicalWorktreePath,
      branch: 'done',
      removed: true,
      branchDeleted: true,
    });
    assert.equal(existsSync(worktreePath), false);
    assert.equal(branchExists(repoRoot, 'done'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove retains an unmerged branch, reports it, and exits 0', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-retain');
  const worktreePath = join(worktreeRoot, 'wip');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'wip');
    commitFile(worktreePath, 'wip.txt', 'wip\n', 'unmerged work');

    const result = runCli(['remove', 'wip', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_NOT_MERGED');
    assert.equal(existsSync(worktreePath), false);
    assert.equal(branchExists(repoRoot, 'wip'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove deletes a branch merged with a true merge commit', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-merge');
  const worktreePath = join(worktreeRoot, 'feature');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'feature');
    commitFile(worktreePath, 'feature.txt', 'feature\n', 'feature work');
    commitFile(repoRoot, 'main.txt', 'main\n', 'main work');
    runGit(['merge', '--no-ff', '--no-edit', 'feature'], repoRoot);

    const result = runCli(['remove', 'feature', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.branchDeleted, true);
    assert.equal(branchExists(repoRoot, 'feature'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove reports a rebase-merged branch as not provably merged', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-rebase');
  const worktreePath = join(worktreeRoot, 'rebased');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'rebased');
    commitFile(worktreePath, 'rebased.txt', 'r\n', 'rebased work');
    commitFile(repoRoot, 'main.txt', 'main\n', 'main moves on');
    // A rebase-merge lands the same change as a new commit on main, the
    // way a forge's "rebase and merge" button does.
    runGit(['cherry-pick', 'rebased'], repoRoot);

    const result = runCli(['remove', 'rebased', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_NOT_MERGED');
    assert.equal(branchExists(repoRoot, 'rebased'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove keeps the base branch when a worktree was switched onto it', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-protected');
  const worktreePath = join(worktreeRoot, 'switched');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'switched');
    // The reported mistake: the worktree is moved onto main before removal,
    // where the merge check finds main trivially merged into itself.
    runGit(['checkout', '--ignore-other-worktrees', 'main'], worktreePath);

    const result = runCli(['remove', worktreePath, '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_PROTECTED');
    assert.equal(existsSync(worktreePath), false);
    assert.equal(branchExists(repoRoot, 'main'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove will not delete the base branch even with --force-branch', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-protected-force');
  const worktreePath = join(worktreeRoot, 'switched');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'switched');
    runGit(['checkout', '--ignore-other-worktrees', 'main'], worktreePath);

    const result = runCli(
      ['remove', worktreePath, '--force-branch', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_PROTECTED');
    assert.equal(branchExists(repoRoot, 'main'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove rejects the primary worktree named by its directory name', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-primary-name');

  try {
    const primaryName = basename(realpathSync(repoRoot));
    const result = runCli(['remove', primaryName, '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as { ok: boolean; code: string };
    assert.equal(parsed.code, 'WORKTREE_IS_PRIMARY');
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt remove resolves a bare name to the linked worktree when it shadows the primary', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-shadow');
  const twinRoot = makeTempDir('wt-rm-shadow-twin-');
  const primaryName = basename(realpathSync(repoRoot));
  const twinPath = join(twinRoot, primaryName);

  try {
    createLinkedWorktree(repoRoot, twinPath, 'twin');
    const canonicalTwinPath = realpathSync(twinPath);

    const result = runCli(['remove', primaryName, '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes.length, 1);
    assert.equal(parsed.outcomes[0]?.path, canonicalTwinPath);
    assert.equal(existsSync(twinPath), false);
    assert.equal(existsSync(repoRoot), true);
  } finally {
    cleanup([repoRoot, twinRoot]);
  }
});

test('wt remove reports a squash-merged branch as not provably merged', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-squash');
  const worktreePath = join(worktreeRoot, 'squashed');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'squashed');
    commitFile(worktreePath, 'a.txt', 'a\n', 'first');
    commitFile(worktreePath, 'b.txt', 'b\n', 'second');
    runGit(['merge', '--squash', 'squashed'], repoRoot);
    runGit(['commit', '-m', 'squash-merge squashed'], repoRoot);

    const result = runCli(['remove', 'squashed', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_NOT_MERGED');
    assert.equal(branchExists(repoRoot, 'squashed'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove judges merges against the configured base ref', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-baseref');
  const worktreePath = join(worktreeRoot, 'landed');

  try {
    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      'git:\n  baseBranch: origin/main\n',
    );
    commitFile(repoRoot, '.keep', '', 'config commit');
    prepareOriginRemote(repoRoot, { branch: 'main' });
    createLinkedWorktree(repoRoot, worktreePath, 'landed');
    commitFile(worktreePath, 'landed.txt', 'landed\n', 'landed work');
    // Land the branch on origin/main without touching local main.
    runGit(['push', 'origin', 'landed:main'], repoRoot);
    runGit(['fetch', 'origin'], repoRoot);

    const result = runCli(['remove', 'landed', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.branchDeleted, true, result.stdout);
    assert.equal(branchExists(repoRoot, 'landed'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove retains the branch when the base ref does not exist locally', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-nobase');
  const worktreePath = join(worktreeRoot, 'stranded');

  try {
    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      'git:\n  baseBranch: origin/main\n',
    );
    createLinkedWorktree(repoRoot, worktreePath, 'stranded');

    const result = runCli(['remove', 'stranded', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_NOT_MERGED');
    assert.equal(branchExists(repoRoot, 'stranded'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove refuses a dirty worktree and leaves it intact', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-dirty');
  const worktreePath = join(worktreeRoot, 'dirty');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'dirty');
    writeFileSync(join(worktreePath, 'untracked.txt'), 'precious\n');

    const result = runCli(['remove', 'dirty', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, false);
    assert.equal(parsed.code, 'WORKTREE_DIRTY');
    assert.equal(parsed.outcomes[0]?.removed, false);
    assert.equal(parsed.outcomes[0]?.code, 'WORKTREE_DIRTY');
    assert.equal(existsSync(join(worktreePath, 'untracked.txt')), true);
    assert.equal(branchExists(repoRoot, 'dirty'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --force removes a dirty worktree', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-force');
  const worktreePath = join(worktreeRoot, 'scratch');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'scratch');
    writeFileSync(join(worktreePath, 'junk.txt'), 'junk\n');

    const result = runCli(['remove', 'scratch', '--force', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(existsSync(worktreePath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --force is harmless when nothing needed forcing', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-force-noop');
  const worktreePath = join(worktreeRoot, 'clean');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'clean');

    const result = runCli(['remove', 'clean', '--force', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes[0]?.removed, true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --force-branch deletes an unmerged branch', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-force-branch');
  const worktreePath = join(worktreeRoot, 'certain');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'certain');
    commitFile(worktreePath, 'certain.txt', 'x\n', 'unmerged work');

    const result = runCli(
      ['remove', 'certain', '--force-branch', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.branchDeleted, true);
    assert.equal(branchExists(repoRoot, 'certain'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --keep-branch keeps a merged branch', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-keep');
  const worktreePath = join(worktreeRoot, 'kept');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'kept');

    const result = runCli(
      ['remove', 'kept', '--keep-branch', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_KEPT_BY_REQUEST');
    assert.equal(branchExists(repoRoot, 'kept'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove handles a detached worktree without a branch error', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-detached');
  const worktreePath = join(worktreeRoot, 'detached');

  try {
    runGit(['worktree', 'add', '--detach', worktreePath, 'HEAD'], repoRoot);

    const result = runCli(['remove', 'detached', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branch, null);
    assert.equal(parsed.outcomes[0]?.branchDeleted, false);
    assert.equal(parsed.outcomes[0]?.code, 'BRANCH_DETACHED');
    assert.equal(existsSync(worktreePath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove clears a leftover registration whose directory is gone', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-missing');
  const worktreePath = join(worktreeRoot, 'gone');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'gone');
    rmSync(worktreePath, { recursive: true, force: true });

    const listResult = runCli(['list', '--json'], repoRoot);
    assert.equal(listResult.status, 0, listResult.stderr);
    const listed = parseJson(listResult.stdout) as {
      worktrees: Array<{ name: string; missing: boolean }>;
    };
    const missingRow = listed.worktrees.find((row) => row.name === 'gone');
    assert.equal(missingRow?.missing, true);

    const result = runCli(['remove', 'gone', '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.outcomes[0]?.removed, true);

    const after = parseJson(runCli(['list', '--json'], repoRoot).stdout) as {
      worktrees: Array<{ name: string }>;
    };
    assert.equal(
      after.worktrees.find((row) => row.name === 'gone'),
      undefined,
    );
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove rejects the primary worktree', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-primary');
  const worktreePath = join(worktreeRoot, 'other');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'other');

    const result = runCli(['remove', '.', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as { ok: boolean; code: string };
    assert.equal(parsed.ok, false);
    assert.equal(parsed.code, 'WORKTREE_IS_PRIMARY');
    assert.equal(existsSync(worktreePath), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove . removes the current linked worktree and reports returnPath', () => {
  const { repoRoot, worktreeRoot, canonicalRepoRoot } =
    setupRemovalRepo('wt-rm-current');
  const worktreePath = join(worktreeRoot, 'here');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'here');

    const result = runCli(['remove', '.', '--json'], worktreePath);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.returnPath, canonicalRepoRoot);
    assert.equal(existsSync(worktreePath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove aborts the whole invocation on an unknown target', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-typo');
  const worktreePath = join(worktreeRoot, 'real');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'real');

    const result = runCli(['remove', 'real', 'tpyo', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as { ok: boolean; code: string };
    assert.equal(parsed.ok, false);
    assert.equal(parsed.code, 'WORKTREE_NOT_FOUND');
    assert.equal(existsSync(worktreePath), true);
    assert.equal(branchExists(repoRoot, 'real'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove errors on an ambiguous bare name and names both paths', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-ambiguous');
  const rootA = makeTempDir('wt-rm-amb-a-');
  const rootB = makeTempDir('wt-rm-amb-b-');
  const pathA = join(rootA, 'twin');
  const pathB = join(rootB, 'twin');

  try {
    createLinkedWorktree(repoRoot, pathA, 'twin-a');
    createLinkedWorktree(repoRoot, pathB, 'twin-b');

    const result = runCli(['remove', 'twin', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      code: string;
      message: string;
    };
    assert.equal(parsed.code, 'WORKTREE_AMBIGUOUS');
    assert.match(parsed.message, /twin/);
    assert.ok(parsed.message.includes(realpathSync(pathA)));
    assert.ok(parsed.message.includes(realpathSync(pathB)));
    assert.equal(existsSync(pathA), true);
    assert.equal(existsSync(pathB), true);
  } finally {
    cleanup([repoRoot, rootA, rootB]);
  }
});

test('wt remove continues past a blocked target and reports each outcome', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-partial');
  const dirtyPath = join(worktreeRoot, 'dirty');
  const cleanPath = join(worktreeRoot, 'clean');

  try {
    createLinkedWorktree(repoRoot, dirtyPath, 'dirty');
    createLinkedWorktree(repoRoot, cleanPath, 'clean');
    writeFileSync(join(dirtyPath, 'untracked.txt'), 'precious\n');

    const result = runCli(['remove', 'dirty', 'clean', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, false);
    assert.equal(parsed.outcomes.length, 2);
    const dirty = parsed.outcomes.find((outcome) => outcome.name === 'dirty');
    const clean = parsed.outcomes.find((outcome) => outcome.name === 'clean');
    assert.equal(dirty?.removed, false);
    assert.equal(dirty?.code, 'WORKTREE_DIRTY');
    assert.equal(clean?.removed, true);
    assert.equal(existsSync(dirtyPath), true);
    assert.equal(existsSync(cleanPath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --dry-run reports the plan and changes nothing', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-dryrun');
  const worktreePath = join(worktreeRoot, 'planned');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'planned');

    const result = runCli(
      ['remove', 'planned', '--dry-run', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.ok, true);
    assert.equal(parsed.dryRun, true);
    assert.match(parsed.message, /^Dry run:/);
    assert.equal(parsed.outcomes[0]?.removed, true);
    assert.equal(parsed.outcomes[0]?.branchDeleted, true);
    assert.equal(existsSync(worktreePath), true);
    assert.equal(branchExists(repoRoot, 'planned'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove dedupes a worktree named twice by name and path', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-rm-dedupe');
  const worktreePath = join(worktreeRoot, 'once');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'once');

    const result = runCli(['remove', 'once', worktreePath, '--json'], repoRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as RemoveResult;
    assert.equal(parsed.outcomes.length, 1);
    assert.equal(existsSync(worktreePath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('wt remove --json with no targets is a usage error, not a hang', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-usage');

  try {
    const result = runCli(['remove', '--json'], repoRoot);

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as { ok: boolean; code: string };
    assert.equal(parsed.ok, false);
    assert.equal(parsed.code, 'USAGE_ERROR');
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt remove with no targets and no terminal is a usage error', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-notty');

  try {
    const result = runCli(['remove'], repoRoot);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /USAGE_ERROR/);
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt remove rejects contradictory branch flags', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-flags');

  try {
    const result = runCli(
      ['remove', 'anything', '--force-branch', '--keep-branch', '--json'],
      repoRoot,
    );

    assert.equal(result.status, 1);
    const parsed = parseJson(result.stdout) as { code: string };
    assert.equal(parsed.code, 'USAGE_ERROR');
  } finally {
    cleanup([repoRoot]);
  }
});

test('wt remove has no single-letter alias', () => {
  const { repoRoot } = setupRemovalRepo('wt-rm-alias');

  try {
    for (const alias of ['rm', 'd']) {
      const result = runCli([alias, 'anything', '--json'], repoRoot);
      assert.equal(result.status, 1);
      const parsed = parseJson(result.stdout) as { code: string };
      assert.equal(parsed.code, 'UNKNOWN_COMMAND');
    }
  } finally {
    cleanup([repoRoot]);
  }
});
