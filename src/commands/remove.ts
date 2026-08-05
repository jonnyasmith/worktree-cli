import { ConfigError } from '../config/errors.js';
import { GitError } from '../git/errors.js';
import {
  executeRemoveWorktrees,
  planRemoveWorktrees,
  WorktreeError,
  type RemoveTargetOutcome,
  type RemoveWorktreesPlan,
} from '../worktree/index.js';
import type { CliResult, RemoveCliResult } from '../output/result.js';

export type RemoveOptions = {
  repoPath?: string;
  json?: boolean;
};

export type ParsedRemoveArgs = {
  targets: string[];
  force: boolean;
  forceBranch: boolean;
  keepBranch: boolean;
  dryRun: boolean;
};

const RETENTION_CODES: Record<string, true> = {
  BRANCH_NOT_MERGED: true,
  BRANCH_PROTECTED: true,
  BRANCH_KEPT_BY_REQUEST: true,
  BRANCH_KEPT_BY_OVERRIDE: true,
};

function toErrorResult(error: unknown): CliResult {
  if (error instanceof ConfigError) {
    return {
      ok: false,
      command: 'remove',
      code: error.code,
      message: error.message,
      ...(error.filePath === undefined ? {} : { filePath: error.filePath }),
      ...(error.path === undefined ? {} : { path: error.path }),
    };
  }

  if (error instanceof WorktreeError || error instanceof GitError) {
    return {
      ok: false,
      command: 'remove',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
    };
  }

  return {
    ok: false,
    command: 'remove',
    code: 'REMOVE_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

export function parseRemoveArgs(args: string[]): ParsedRemoveArgs {
  const targets: string[] = [];
  let force = false;
  let forceBranch = false;
  let keepBranch = false;
  let dryRun = false;

  for (const arg of args) {
    if (arg === '--force') {
      force = true;
    } else if (arg === '--force-branch') {
      forceBranch = true;
    } else if (arg === '--keep-branch') {
      keepBranch = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--')) {
      throw new WorktreeError('USAGE_ERROR', `Unknown remove option '${arg}'.`);
    } else {
      targets.push(arg);
    }
  }

  if (forceBranch && keepBranch) {
    throw new WorktreeError(
      'USAGE_ERROR',
      'remove cannot combine --force-branch with --keep-branch.',
    );
  }

  return { targets, force, forceBranch, keepBranch, dryRun };
}

export function buildRemoveResult(
  plan: RemoveWorktreesPlan,
  outcomes: RemoveTargetOutcome[],
): RemoveCliResult {
  const survivors = outcomes.filter((outcome) => !outcome.removed);
  const removedCount = outcomes.length - survivors.length;
  const retainedCount = outcomes.filter(
    (outcome) =>
      outcome.removed &&
      outcome.code !== undefined &&
      RETENTION_CODES[outcome.code] === true,
  ).length;

  const parts = [
    plan.request.dryRun
      ? `Dry run: would remove ${removedCount} of ${outcomes.length} worktree(s)`
      : `Removed ${removedCount} of ${outcomes.length} worktree(s)`,
  ];
  if (retainedCount > 0) {
    parts.push(`${retainedCount} branch(es) retained`);
  }
  if (survivors.length > 0) {
    parts.push(`${survivors.length} worktree(s) not removed`);
  }

  return {
    ok: survivors.length === 0,
    command: 'remove',
    ...(survivors.length === 0 ? {} : { code: survivors[0].code }),
    message: `${parts.join('; ')}.`,
    repoRoot: plan.repoRoot,
    returnPath: plan.returnPath,
    dryRun: plan.request.dryRun,
    outcomes,
  };
}

export function buildEmptyRemoveResult(
  repoRoot: string,
  dryRun: boolean,
  message: string,
): RemoveCliResult {
  return {
    ok: true,
    command: 'remove',
    message,
    repoRoot,
    returnPath: repoRoot,
    dryRun,
    outcomes: [],
  };
}

export async function runRemove(
  args: string[],
  options: RemoveOptions = {},
): Promise<CliResult> {
  let parsed: ParsedRemoveArgs;
  try {
    parsed = parseRemoveArgs(args);
  } catch (error) {
    return toErrorResult(error);
  }

  if (parsed.targets.length === 0) {
    // The picker draws on stderr, so stdout may be redirected freely;
    // only the input and the drawing surface need a terminal (ADR 0009).
    const interactive =
      process.stdin.isTTY === true && process.stderr.isTTY === true;
    if (options.json === true || !interactive) {
      return {
        ok: false,
        command: 'remove',
        code: 'USAGE_ERROR',
        message:
          'remove requires at least one worktree name or path when not run interactively.',
        hint: 'Run wt list to see worktree names, or run wt remove in a terminal to pick from a list.',
      };
    }

    try {
      // Dynamic import per ADR 0009: the interactive module pulls in
      // @inquirer/prompts, which non-interactive runs must never load.
      const { runInteractiveRemove } = await import('./remove-interactive.js');
      return await runInteractiveRemove(parsed, options);
    } catch (error) {
      return toErrorResult(error);
    }
  }

  try {
    const plan = planRemoveWorktrees(parsed, { repoPath: options.repoPath });
    return buildRemoveResult(plan, executeRemoveWorktrees(plan));
  } catch (error) {
    return toErrorResult(error);
  }
}
