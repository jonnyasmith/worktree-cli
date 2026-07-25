import { listGitWorktrees } from '../git/index.js';
import {
  executeRemoveWorktrees,
  planRemoveWorktrees,
  WorktreeError,
  type RemoveTargetPlan,
  type RemoveWorktreesPlan,
} from '../worktree/index.js';
import type { CliResult } from '../output/result.js';
import {
  buildEmptyRemoveResult,
  buildRemoveResult,
  type ParsedRemoveArgs,
  type RemoveOptions,
} from './remove.js';

function formatPlanLine(target: RemoveTargetPlan): string {
  if (!target.remove) {
    return `  blocked  ${target.name}  ${target.blockedMessage ?? ''}`;
  }

  const branchNote =
    target.branch === null
      ? 'detached; no branch to delete'
      : target.branchAction === 'delete'
        ? `branch '${target.branch}' will be deleted`
        : `branch '${target.branch}' will be kept (${target.branchCode})`;
  const missingNote = target.missing ? ' (missing on disk)' : '';

  return `  remove   ${target.name}${missingNote}  ${branchNote}`;
}

function formatPlan(plan: RemoveWorktreesPlan): string {
  return [
    'This will:',
    ...plan.targets.map((target) => formatPlanLine(target)),
    '',
  ].join('\n');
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
      return buildEmptyRemoveResult(
        primary.path,
        parsed.dryRun,
        'Nothing selected; nothing removed.',
      );
    }

    const plan = planRemoveWorktrees(
      { ...parsed, targets: selection },
      { repoPath: options.repoPath },
    );
    process.stderr.write(formatPlan(plan));

    if (parsed.dryRun) {
      return buildRemoveResult(plan, executeRemoveWorktrees(plan));
    }

    const proceed = await confirm(
      { message: 'Proceed?', default: false },
      { output: process.stderr },
    );
    if (!proceed) {
      return buildEmptyRemoveResult(primary.path, false, 'Nothing removed.');
    }

    return buildRemoveResult(plan, executeRemoveWorktrees(plan));
  } catch (error) {
    // Ctrl-C during either prompt abandons the run with nothing changed.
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
