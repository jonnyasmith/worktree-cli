import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadWorktreeConfig } from '../config/index.js';
import {
  listGitWorktrees,
  resolveBaseRef,
  resolveGitRemoteName,
  runGit,
  tryRunGit,
  type GitWorktreeSummary,
} from '../git/index.js';
import { WorktreeError } from './errors.js';

/** What happens to a branch: the tool's verdict, or the user's override of it. */
export type BranchAction = 'delete' | 'retain';

export type RemoveWorktreesRequest = {
  targets: string[];
  force: boolean;
  forceBranch: boolean;
  keepBranch: boolean;
  dryRun: boolean;
  /**
   * Per-target replacements for the tool's branch verdict, keyed by resolved
   * worktree path. Collected interactively; an override wins over
   * --keep-branch, over --force-branch, and over the merge check.
   */
  branchOverrides?: Record<string, BranchAction>;
};

export type BranchRetentionReason =
  | 'BRANCH_NOT_MERGED'
  | 'BRANCH_DETACHED'
  | 'BRANCH_PROTECTED'
  | 'BRANCH_KEPT_BY_REQUEST'
  | 'BRANCH_KEPT_BY_OVERRIDE';

export type RemoveTargetPlan = {
  name: string;
  path: string;
  branch: string | null;
  missing: boolean;
  dirty: boolean;
  current: boolean;
  remove: boolean;
  blockedCode?: 'WORKTREE_DIRTY';
  blockedMessage?: string;
  forceRemoval: boolean;
  branchAction: BranchAction;
  branchCode?: BranchRetentionReason;
  /** True only when the user's override replaced a differing verdict. */
  branchOverridden: boolean;
};

export type RemoveWorktreesPlan = {
  repoRoot: string;
  returnPath: string;
  baseRef: string | null;
  request: RemoveWorktreesRequest;
  targets: RemoveTargetPlan[];
};

export type RemoveTargetOutcome = {
  name: string;
  path: string;
  branch: string | null;
  removed: boolean;
  branchDeleted: boolean;
  branchOverridden?: true;
  code?: string;
  message?: string;
};

function readRemotes(repoRoot: string): string[] {
  const output = tryRunGit(['remote'], repoRoot);
  if (output === null || output.length === 0) {
    return [];
  }

  return output.split(/\r?\n/u).filter((remote) => remote.length > 0);
}

/**
 * Branches removal never deletes: the base every branch is judged against, and
 * whatever the primary worktree holds. A branch is trivially an ancestor of
 * itself, so without this the merge check calls the base branch "provably
 * merged" and votes to delete it — which is what happens when a linked
 * worktree is switched onto main before being removed.
 */
function resolveProtectedBranches(
  repoRoot: string,
  baseRef: string | null,
  primaryBranch: string,
): ReadonlySet<string> {
  const names = new Set<string>();

  if (baseRef !== null) {
    // The base ref names its branch through a remote (`origin/main`); a
    // worktree names the same branch locally (`main`).
    const remote = readRemotes(repoRoot).find((candidate) =>
      baseRef.startsWith(`${candidate}/`),
    );
    names.add(
      remote === undefined ? baseRef : baseRef.slice(remote.length + 1),
    );
  }
  if (primaryBranch !== 'detached') {
    names.add(primaryBranch);
  }

  return names;
}

function resolveRemovalBaseRef(
  repoRoot: string,
  preferredRemote: string | undefined,
  baseBranch: string | undefined,
): string | null {
  if (baseBranch !== undefined) {
    const exists =
      tryRunGit(['rev-parse', '--verify', '--quiet', baseBranch], repoRoot) !==
      null;
    return exists ? baseBranch : null;
  }

  if (readRemotes(repoRoot).length > 0) {
    try {
      const remote = resolveGitRemoteName({ repoRoot, preferredRemote });
      return resolveBaseRef({ repoRoot, remote });
    } catch {
      return null;
    }
  }

  const branch = tryRunGit(
    ['symbolic-ref', '--quiet', '--short', 'HEAD'],
    repoRoot,
  );
  return branch;
}

function isProvablyMerged(
  repoRoot: string,
  branch: string,
  baseRef: string | null,
): boolean {
  if (baseRef === null) {
    return false;
  }

  return (
    tryRunGit(
      ['merge-base', '--is-ancestor', `refs/heads/${branch}`, baseRef],
      repoRoot,
    ) !== null
  );
}

function samePath(left: string, right: string): boolean {
  if (process.platform === 'win32') {
    return left.toLowerCase() === right.toLowerCase();
  }

  return left === right;
}

function resolveTarget(
  target: string,
  worktrees: GitWorktreeSummary[],
  cwd: string,
): GitWorktreeSummary {
  const resolvedTarget = resolve(cwd, target);
  const candidatePath = existsSync(resolvedTarget)
    ? realpathSync(resolvedTarget)
    : resolvedTarget;
  const byPath = worktrees.find((worktree) =>
    samePath(worktree.path, candidatePath),
  );
  const byName = worktrees.filter(
    (worktree) => !worktree.primary && worktree.name === target,
  );

  if (byName.length > 1) {
    throw new WorktreeError(
      'WORKTREE_AMBIGUOUS',
      `Worktree name '${target}' matches more than one worktree: ${byName
        .map((worktree) => worktree.path)
        .join(', ')}.`,
      { hint: 'Name the worktree by its path instead.' },
    );
  }

  const resolved =
    byName[0] ??
    byPath ??
    worktrees.find((worktree) => worktree.primary && worktree.name === target);

  if (resolved === undefined) {
    throw new WorktreeError(
      'WORKTREE_NOT_FOUND',
      `Target '${target}' matches no worktree.`,
      { hint: 'Run wt list to see worktree names and paths.' },
    );
  }

  if (resolved.primary) {
    throw new WorktreeError(
      'WORKTREE_IS_PRIMARY',
      `Target '${target}' is the primary worktree, which is never removed.`,
    );
  }

  return resolved;
}

function planTarget(
  worktree: GitWorktreeSummary,
  request: RemoveWorktreesRequest,
  repoRoot: string,
  baseRef: string | null,
  protectedBranches: ReadonlySet<string>,
): RemoveTargetPlan {
  const branch = worktree.branch === 'detached' ? null : worktree.branch;
  const blocked = worktree.dirty && !request.force;

  const verdictCode: BranchRetentionReason | undefined =
    branch === null
      ? 'BRANCH_DETACHED'
      : protectedBranches.has(branch)
        ? 'BRANCH_PROTECTED'
        : request.keepBranch
          ? 'BRANCH_KEPT_BY_REQUEST'
          : request.forceBranch || isProvablyMerged(repoRoot, branch, baseRef)
            ? undefined
            : 'BRANCH_NOT_MERGED';
  const verdict: BranchAction = verdictCode === undefined ? 'delete' : 'retain';

  // A detached worktree has no branch to decide about, so no override applies.
  // A protected one is not the user's to decide: --force-branch does not reach
  // it either, and `git branch -D` is the honest way to mean it.
  const override =
    branch === null || verdictCode === 'BRANCH_PROTECTED'
      ? undefined
      : request.branchOverrides?.[worktree.path];
  const branchOverridden = override !== undefined && override !== verdict;
  const branchAction = override ?? verdict;
  const branchCode =
    branchAction === 'delete'
      ? undefined
      : branchOverridden
        ? 'BRANCH_KEPT_BY_OVERRIDE'
        : verdictCode;

  return {
    name: worktree.name,
    path: worktree.path,
    branch,
    missing: worktree.missing,
    dirty: worktree.dirty,
    current: worktree.current,
    remove: !blocked,
    ...(blocked
      ? {
          blockedCode: 'WORKTREE_DIRTY' as const,
          blockedMessage: `Worktree '${worktree.name}' has uncommitted changes. Pass --force to remove it anyway.`,
        }
      : {}),
    forceRemoval: worktree.dirty && request.force,
    branchAction,
    branchOverridden,
    ...(branchCode === undefined ? {} : { branchCode }),
  };
}

export function planRemoveWorktrees(
  request: RemoveWorktreesRequest,
  options: { repoPath?: string; cwd?: string } = {},
): RemoveWorktreesPlan {
  const cwd = options.cwd ?? process.cwd();
  const worktrees = listGitWorktrees({ repoPath: options.repoPath });
  const primary = worktrees.find((worktree) => worktree.primary);
  if (primary === undefined) {
    throw new WorktreeError('REMOVE_FAILED', 'No primary worktree found.');
  }

  const config = loadWorktreeConfig(primary.path).config;
  const baseRef = resolveRemovalBaseRef(
    primary.path,
    config.git.remote,
    config.git.baseBranch,
  );
  const protectedBranches = resolveProtectedBranches(
    primary.path,
    baseRef,
    primary.branch,
  );

  const resolvedPaths = new Set<string>();
  const targets: RemoveTargetPlan[] = [];
  for (const target of request.targets) {
    const worktree = resolveTarget(target, worktrees, cwd);
    if (resolvedPaths.has(worktree.path)) {
      continue;
    }
    resolvedPaths.add(worktree.path);
    targets.push(
      planTarget(worktree, request, primary.path, baseRef, protectedBranches),
    );
  }

  return {
    repoRoot: primary.path,
    returnPath: primary.path,
    baseRef,
    request,
    targets,
  };
}

function branchOutcome(
  plan: RemoveWorktreesPlan,
  target: RemoveTargetPlan,
): Pick<RemoveTargetOutcome, 'branchDeleted' | 'code' | 'message'> {
  if (target.branchAction === 'retain') {
    return {
      branchDeleted: false,
      code: target.branchCode,
      message:
        target.branchCode === 'BRANCH_NOT_MERGED'
          ? plan.baseRef === null
            ? `Branch '${target.branch}' retained: no base ref exists locally to judge it against.`
            : `Branch '${target.branch}' retained: not provably merged into ${plan.baseRef}.`
          : target.branchCode === 'BRANCH_PROTECTED'
            ? `Branch '${target.branch}' retained: it is this repository's base or primary branch.`
            : target.branchCode === 'BRANCH_KEPT_BY_REQUEST'
              ? `Branch '${target.branch}' kept because --keep-branch was passed.`
              : target.branchCode === 'BRANCH_KEPT_BY_OVERRIDE'
                ? `Branch '${target.branch}' kept: you overrode the verdict to delete it.`
                : 'No branch to delete: the worktree was detached.',
    };
  }
  const branch = target.branch;
  if (branch === null) {
    // planTarget never emits a delete action for a detached worktree.
    return { branchDeleted: false, code: 'BRANCH_DETACHED' };
  }

  if (plan.request.dryRun) {
    return { branchDeleted: true };
  }

  try {
    // -D, not -d: deletion was already justified by our own merge proof
    // against the configured base ref (or by --force-branch); git's -d
    // check judges against HEAD/upstream and would refuse valid cases.
    runGit(['branch', '-D', branch], plan.repoRoot, {
      repoRoot: plan.repoRoot,
    });
    return { branchDeleted: true };
  } catch (error) {
    return {
      branchDeleted: false,
      code: 'BRANCH_DELETE_FAILED',
      message: `Worktree removed, but deleting branch '${target.branch}' failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

export function executeRemoveWorktrees(
  plan: RemoveWorktreesPlan,
): RemoveTargetOutcome[] {
  return plan.targets.map((target) => {
    const base = {
      name: target.name,
      path: target.path,
      branch: target.branch,
    };

    if (!target.remove) {
      return {
        ...base,
        removed: false,
        branchDeleted: false,
        code: target.blockedCode,
        message: target.blockedMessage,
      };
    }

    if (!plan.request.dryRun) {
      try {
        runGit(
          [
            'worktree',
            'remove',
            ...(target.forceRemoval ? ['--force'] : []),
            target.path,
          ],
          plan.repoRoot,
          { repoRoot: plan.repoRoot },
        );
      } catch (error) {
        return {
          ...base,
          removed: false,
          branchDeleted: false,
          code: 'REMOVE_FAILED',
          message: `Removing worktree '${target.name}' failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        };
      }
    }

    return {
      ...base,
      removed: true,
      ...branchOutcome(plan, target),
      ...(target.branchOverridden ? { branchOverridden: true as const } : {}),
    };
  });
}
