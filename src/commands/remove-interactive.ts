import { setTimeout as delay } from 'node:timers/promises';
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
import { formatRemoveLines } from '../output/remove-lines.js';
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
    case 'BRANCH_PROTECTED':
      return "keep: protected — this repository's base or primary branch";
    case 'BRANCH_NOT_MERGED':
      return plan.baseRef === null
        ? 'keep: no base ref exists locally to judge it against'
        : `keep: not provably merged into ${plan.baseRef}`;
    default:
      return 'keep';
  }
}

/**
 * The plan block: a header with its lines indented beneath it. Ends with a
 * single newline; boundary blank lines belong to the phase that ends.
 *
 * The name cell carries `(missing on disk)` because that fact bears on the
 * decision the user is about to make; nothing else here differs from the
 * report of this plan but its tense.
 */
function formatPlan(plan: RemoveWorktreesPlan): string {
  const lines = formatRemoveLines(
    plan.targets.map((target) => ({
      verb: target.remove ? 'remove' : 'blocked',
      name: `${target.name}${target.missing ? ' (missing on disk)' : ''}`,
      branch: target.branch,
      removed: target.remove,
      branchDeleted: target.branchAction === 'delete',
      branchCode: target.branchCode,
      branchOverridden: target.branchOverridden,
      detail: target.blockedMessage,
    })),
    'will',
  );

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

/** Quiet stretch that has to pass before the next prompt is drawn. */
const SETTLE_QUIET_MS = 150;

/** Hard ceiling, so a terminal that never goes quiet cannot hang the run. */
const SETTLE_MAX_MS = 1000;

/** How often the drain loop checks for newly queued bytes. */
const SETTLE_POLL_MS = 15;

/**
 * Every prompt in this flow reads the same stdin, and a prompt consumes
 * whatever is already queued the instant it mounts. A byte left over from
 * the previous answer — a terminal that emits CR and LF as separate reads,
 * a key repeat, a keystroke typed while the synchronous git planning blocks
 * the loop — therefore answers the *next* question. On the confirmation
 * step that silently declines a removal the user asked for.
 *
 * So drain what is queued and wait for the terminal to fall quiet before
 * drawing the next prompt. Only ever called between prompts: the first one
 * has no predecessor to inherit from and must not pay the delay.
 */
async function settleStdin(): Promise<void> {
  const stdin = process.stdin;
  if (stdin.isTTY !== true) {
    return;
  }

  const wasPaused = stdin.isPaused();
  // Flowing with no 'data' listener discards chunks as they arrive; the
  // explicit reads below catch anything buffered rather than emitted.
  stdin.resume();

  const deadline = Date.now() + SETTLE_MAX_MS;
  let quietUntil = Date.now() + SETTLE_QUIET_MS;
  while (Date.now() < quietUntil && Date.now() < deadline) {
    if (stdin.read() !== null) {
      quietUntil = Date.now() + SETTLE_QUIET_MS;
    }
    await delay(SETTLE_POLL_MS);
  }
  while (stdin.read() !== null) {
    // Discard.
  }

  if (wasPaused) {
    stdin.pause();
  }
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
    // branch are a real decision. A protected branch is not offered at all —
    // ticking it would be ignored. Skipped entirely when there is none.
    const decidable = plan.targets.filter(
      (target) =>
        target.remove &&
        target.branch !== null &&
        target.branchCode !== 'BRANCH_PROTECTED',
    );
    if (decidable.length > 0) {
      await settleStdin();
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

    await settleStdin();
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
      endPhase();
      return buildEmptyRemoveResult(
        primary.path,
        parsed.dryRun,
        'Aborted; nothing removed.',
      );
    }
    throw error;
  }
}
