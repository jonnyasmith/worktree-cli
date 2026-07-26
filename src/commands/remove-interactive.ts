import { listGitWorktrees } from '../git/index.js';
import {
  executeRemoveWorktrees,
  planRemoveWorktrees,
  WorktreeError,
  type BranchAction,
  type RemoveTargetPlan,
  type RemoveWorktreesPlan,
} from '../worktree/index.js';
import type { CliResult } from '../output/result.js';
import { formatColumns } from '../output/columns.js';
import {
  buildEmptyRemoveResult,
  buildRemoveResult,
  type ParsedRemoveArgs,
  type RemoveOptions,
} from './remove.js';

/** Why the tool reached the verdict it did, shown next to each branch. */
function formatVerdict(
  plan: RemoveWorktreesPlan,
  target: RemoveTargetPlan,
): string {
  if (target.branchAction === 'delete') {
    return plan.request.forceBranch
      ? 'delete: --force-branch was passed'
      : `delete: provably merged into ${plan.baseRef}`;
  }

  switch (target.branchCode) {
    case 'BRANCH_KEPT_BY_REQUEST':
      return 'keep: --keep-branch was passed';
    case 'BRANCH_NOT_MERGED':
      return plan.baseRef === null
        ? 'keep: no base ref exists locally to judge it against'
        : `keep: not provably merged into ${plan.baseRef}`;
    default:
      return 'keep';
  }
}

/**
 * One plan line, in the same three-column grammar an outcome line uses:
 * verb, worktree, branch note. Only the tense differs.
 */
function planCells(target: RemoveTargetPlan): string[] {
  const branchNote =
    target.branch === null
      ? 'detached; no branch to delete'
      : !target.remove
        ? `branch '${target.branch}' untouched`
        : target.branchAction === 'delete'
          ? `branch '${target.branch}' will be deleted${
              target.branchOverridden ? ' (your override)' : ''
            }`
          : `branch '${target.branch}' will be kept (${target.branchCode})`;
  const detail =
    !target.remove && target.blockedMessage !== undefined
      ? ` — ${target.blockedMessage}`
      : '';
  const name = `${target.name}${target.missing ? ' (missing on disk)' : ''}`;

  return [target.remove ? 'remove' : 'blocked', name, `${branchNote}${detail}`];
}

/**
 * The plan block: a header with its lines indented beneath it. Ends with a
 * single newline; boundary blank lines belong to the phase that ends.
 */
function formatPlan(plan: RemoveWorktreesPlan): string {
  const lines = formatColumns(plan.targets.map((target) => planCells(target)));

  return ['This will:', ...lines.map((line) => `  ${line}`), ''].join('\n');
}

/**
 * A phase boundary. The phase that just ended emits its own trailing blank
 * line, and it always goes to stderr: stdout's edges are never padded, so
 * redirects and pipes get exactly the content.
 */
function endPhase(): void {
  process.stderr.write('\n');
}

export async function runInteractiveRemove(
  parsed: ParsedRemoveArgs,
  options: RemoveOptions,
): Promise<CliResult> {
  const worktrees = listGitWorktrees({ repoPath: options.repoPath });
  const primary = worktrees.find((worktree) => worktree.primary);
  if (primary === undefined) {
    throw new WorktreeError('REMOVE_FAILED', 'No primary worktree found.');
  }

  const linked = worktrees.filter((worktree) => !worktree.primary);
  if (linked.length === 0) {
    return buildEmptyRemoveResult(
      primary.path,
      parsed.dryRun,
      'No linked worktrees to remove.',
    );
  }

  // Dynamic import per ADR 0009: non-interactive runs never load the
  // prompt library, and this module is itself loaded lazily.
  const { checkbox, confirm } = await import('@inquirer/prompts');

  try {
    const selection = await checkbox(
      {
        message: 'Select worktrees to remove',
        choices: linked.map((worktree) => ({
          value: worktree.path,
          name: `${worktree.name}  [${worktree.branch}]${
            worktree.missing ? ' (missing)' : ''
          }${worktree.dirty ? ' (dirty)' : ''}`,
          checked: false,
          disabled: worktree.current ? '(current worktree)' : false,
        })),
      },
      { output: process.stderr },
    );

    if (selection.length === 0) {
      endPhase();
      return buildEmptyRemoveResult(
        primary.path,
        parsed.dryRun,
        'Nothing selected; nothing removed.',
      );
    }

    let plan = planRemoveWorktrees(
      { ...parsed, targets: selection },
      { repoPath: options.repoPath },
    );

    // Branch step: only targets that will actually be removed and hold a
    // branch are a real decision. Skipped entirely when there is none.
    const decidable = plan.targets.filter(
      (target) => target.remove && target.branch !== null,
    );
    if (decidable.length > 0) {
      const ticked = new Set(
        await checkbox(
          {
            message: 'Branches to delete',
            choices: decidable.map((target) => ({
              value: target.path,
              name: `${target.branch}  (${formatVerdict(plan, target)})`,
              checked: target.branchAction === 'delete',
            })),
          },
          { output: process.stderr },
        ),
      );

      // Every decision travels as an override; planTarget is what decides
      // whether one actually replaced its verdict. Overrides are planning
      // input, never an edit to a built plan.
      const branchOverrides: Record<string, BranchAction> = {};
      for (const target of decidable) {
        branchOverrides[target.path] = ticked.has(target.path)
          ? 'delete'
          : 'retain';
      }

      plan = planRemoveWorktrees(
        { ...parsed, targets: selection, branchOverrides },
        { repoPath: options.repoPath },
      );
    }

    endPhase();
    process.stderr.write(formatPlan(plan));

    if (parsed.dryRun) {
      endPhase();
      return buildRemoveResult(plan, executeRemoveWorktrees(plan));
    }

    const proceed = await confirm(
      { message: 'Proceed?', default: false },
      { output: process.stderr },
    );
    endPhase();
    if (!proceed) {
      return buildEmptyRemoveResult(primary.path, false, 'Nothing removed.');
    }

    return buildRemoveResult(plan, executeRemoveWorktrees(plan));
  } catch (error) {
    // Ctrl-C during any prompt abandons the run with nothing changed.
    if (error instanceof Error && error.name === 'ExitPromptError') {
      return buildEmptyRemoveResult(
        primary.path,
        parsed.dryRun,
        'Aborted; nothing removed.',
      );
    }
    throw error;
  }
}
