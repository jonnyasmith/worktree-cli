import { strict as assert } from 'node:assert';
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  branchExists,
  cleanup,
  commitFile,
  createLinkedWorktree,
  runGit,
  setupRemovalRepo,
} from './helpers.js';
import {
  executeRemoveWorktrees,
  planRemoveWorktrees,
  type BranchAction,
  type RemoveTargetOutcome,
  type RemoveWorktreesRequest,
} from '../src/worktree/index.js';

const REQUEST_DEFAULTS = {
  force: false,
  forceBranch: false,
  keepBranch: false,
  dryRun: false,
};

/**
 * Plan once to learn the resolved target paths, then re-plan carrying the
 * overrides — exactly what the interactive client does.
 */
function removeWithOverrides(
  repoRoot: string,
  targets: string[],
  decide: (path: string) => BranchAction | undefined,
  extra: Partial<RemoveWorktreesRequest> = {},
): RemoveTargetOutcome[] {
  const first = planRemoveWorktrees(
    { ...REQUEST_DEFAULTS, ...extra, targets },
    { repoPath: repoRoot, cwd: repoRoot },
  );
  const branchOverrides: Record<string, BranchAction> = {};
  for (const target of first.targets) {
    const decision = decide(target.path);
    if (decision !== undefined) {
      branchOverrides[target.path] = decision;
    }
  }

  const plan = planRemoveWorktrees(
    { ...REQUEST_DEFAULTS, ...extra, targets, branchOverrides },
    { repoPath: repoRoot, cwd: repoRoot },
  );
  return executeRemoveWorktrees(plan);
}

test('an override deletes a branch that is not provably merged', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-delete');
  const worktreePath = join(worktreeRoot, 'squashed');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'squashed');
    commitFile(worktreePath, 'feature.txt', 'work\n', 'feature work');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
    );

    assert.equal(outcomes.length, 1);
    assert.equal(outcomes[0].removed, true);
    assert.equal(outcomes[0].branchDeleted, true);
    assert.equal(outcomes[0].branchOverridden, true);
    assert.equal(outcomes[0].code, undefined);
    assert.equal(branchExists(repoRoot, 'squashed'), false);
    assert.equal(existsSync(worktreePath), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override retains a branch that is provably merged', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-retain');
  const worktreePath = join(worktreeRoot, 'landed');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'landed');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'retain',
    );

    assert.equal(outcomes[0].removed, true);
    assert.equal(outcomes[0].branchDeleted, false);
    assert.equal(outcomes[0].branchOverridden, true);
    assert.equal(outcomes[0].code, 'BRANCH_KEPT_BY_OVERRIDE');
    assert.match(outcomes[0].message ?? '', /landed/u);
    assert.doesNotMatch(outcomes[0].message ?? '', /--keep-branch/u);
    assert.equal(branchExists(repoRoot, 'landed'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override to delete beats --keep-branch', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-keepflag');
  const worktreePath = join(worktreeRoot, 'kept');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'kept');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
      { keepBranch: true },
    );

    assert.equal(outcomes[0].branchDeleted, true);
    assert.equal(outcomes[0].branchOverridden, true);
    assert.equal(branchExists(repoRoot, 'kept'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override to retain beats --force-branch', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-forceflag');
  const worktreePath = join(worktreeRoot, 'certain');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'certain');
    commitFile(worktreePath, 'feature.txt', 'work\n', 'feature work');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'retain',
      { forceBranch: true },
    );

    assert.equal(outcomes[0].removed, true);
    assert.equal(outcomes[0].branchDeleted, false);
    assert.equal(outcomes[0].branchOverridden, true);
    assert.equal(outcomes[0].code, 'BRANCH_KEPT_BY_OVERRIDE');
    assert.equal(branchExists(repoRoot, 'certain'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('no override leaves the verdict and the result untouched', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-none');
  const mergedPath = join(worktreeRoot, 'landed');
  const unmergedPath = join(worktreeRoot, 'wip');

  try {
    createLinkedWorktree(repoRoot, mergedPath, 'landed');
    createLinkedWorktree(repoRoot, unmergedPath, 'wip');
    commitFile(unmergedPath, 'feature.txt', 'work\n', 'feature work');

    const outcomes = removeWithOverrides(
      repoRoot,
      [mergedPath, unmergedPath],
      () => undefined,
    );

    const landed = outcomes.find((outcome) => outcome.branch === 'landed');
    const wip = outcomes.find((outcome) => outcome.branch === 'wip');
    assert.equal(landed?.branchDeleted, true);
    assert.equal('branchOverridden' in (landed ?? {}), false);
    assert.equal(wip?.branchDeleted, false);
    assert.equal(wip?.code, 'BRANCH_NOT_MERGED');
    assert.equal('branchOverridden' in (wip ?? {}), false);
    assert.equal(branchExists(repoRoot, 'wip'), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override that agrees with the verdict is not reported as an override', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-agree');
  const worktreePath = join(worktreeRoot, 'landed');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'landed');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
    );

    assert.equal(outcomes[0].branchDeleted, true);
    assert.equal('branchOverridden' in outcomes[0], false);
    assert.equal(branchExists(repoRoot, 'landed'), false);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override changes nothing about a blocked dirty target', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-blocked');
  const worktreePath = join(worktreeRoot, 'dirty');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'dirty');
    commitFile(worktreePath, 'feature.txt', 'work\n', 'feature work');
    writeFileSync(join(worktreePath, 'scratch.txt'), 'uncommitted\n');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
    );

    assert.equal(outcomes[0].removed, false);
    assert.equal(outcomes[0].branchDeleted, false);
    assert.equal(outcomes[0].code, 'WORKTREE_DIRTY');
    assert.equal('branchOverridden' in outcomes[0], false);
    assert.equal(branchExists(repoRoot, 'dirty'), true);
    assert.equal(existsSync(worktreePath), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override under --dry-run reports the intent and changes nothing', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-dryrun');
  const worktreePath = join(worktreeRoot, 'squashed');

  try {
    createLinkedWorktree(repoRoot, worktreePath, 'squashed');
    commitFile(worktreePath, 'feature.txt', 'work\n', 'feature work');

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
      { dryRun: true },
    );

    assert.equal(outcomes[0].removed, true);
    assert.equal(outcomes[0].branchDeleted, true);
    assert.equal(outcomes[0].branchOverridden, true);
    assert.equal(branchExists(repoRoot, 'squashed'), true);
    assert.equal(existsSync(worktreePath), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});

test('an override on a detached worktree stays a detached-branch outcome', () => {
  const { repoRoot, worktreeRoot } = setupRemovalRepo('wt-ov-detached');
  const worktreePath = join(worktreeRoot, 'detached');

  try {
    runGit(['worktree', 'add', '--detach', worktreePath, 'HEAD'], repoRoot);

    const outcomes = removeWithOverrides(
      repoRoot,
      [worktreePath],
      () => 'delete',
    );

    assert.equal(outcomes[0].branch, null);
    assert.equal(outcomes[0].removed, true);
    assert.equal(outcomes[0].branchDeleted, false);
    assert.equal(outcomes[0].code, 'BRANCH_DETACHED');
    assert.equal('branchOverridden' in outcomes[0], false);
    assert.equal(existsSync(realpathSync(worktreeRoot)), true);
  } finally {
    cleanup([repoRoot, worktreeRoot]);
  }
});
