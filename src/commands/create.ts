import {
  planCreateWorktree,
  executeCreateWorktree,
  WorktreeError,
  type CreateWorktreeExecutionResult,
} from '../worktree/index.js';
import { ConfigError } from '../config/errors.js';
import { CopyError } from '../copy/errors.js';
import { GitError } from '../git/errors.js';
import { SetupError } from '../setup/errors.js';
import type { CliResult, CreateCliSuccessResult } from '../output/result.js';

type CreateOptions = {
  repoPath?: string;
};

type ParsedCreateArgs = {
  label: string;
  base?: string;
  remote?: string;
  fetch: boolean;
  autoSuffix: boolean;
  dryRun: boolean;
  noSetup: boolean;
};

function toErrorResult(error: unknown, worktreePath?: string): CliResult {
  if (error instanceof ConfigError) {
    return {
      ok: false,
      command: 'create',
      code: error.code,
      message: error.message,
      ...(error.filePath === undefined ? {} : { filePath: error.filePath }),
      ...(error.path === undefined ? {} : { path: error.path }),
    };
  }

  if (
    error instanceof WorktreeError ||
    error instanceof CopyError ||
    error instanceof GitError ||
    error instanceof SetupError
  ) {
    return {
      ok: false,
      command: 'create',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
      ...(error instanceof WorktreeError
        ? { worktreePath: error.worktreePath ?? worktreePath }
        : error instanceof SetupError
          ? { worktreePath: error.worktreePath ?? worktreePath }
          : error instanceof CopyError
            ? worktreePath === undefined
              ? {}
              : { worktreePath }
            : {}),
    };
  }

  return {
    ok: false,
    command: 'create',
    code: 'CREATE_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

function parseCreateArgs(args: string[]): ParsedCreateArgs {
  const labelParts: string[] = [];
  let base: string | undefined;
  let remote: string | undefined;
  let fetch = false;
  let autoSuffix = false;
  let dryRun = false;
  let noSetup = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }

    if (arg === '--fetch') {
      fetch = true;
      continue;
    }

    if (arg === '--auto-suffix') {
      autoSuffix = true;
      continue;
    }

    if (arg === '--no-setup') {
      noSetup = true;
      continue;
    }

    if (arg === '--base') {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new WorktreeError(
          'USAGE_ERROR',
          'create --base requires a value.',
        );
      }
      base = value;
      index += 1;
      continue;
    }

    if (arg.startsWith('--base=')) {
      const value = arg.slice('--base='.length);
      if (value.length === 0) {
        throw new WorktreeError(
          'USAGE_ERROR',
          'create --base requires a value.',
        );
      }
      base = value;
      continue;
    }

    if (arg === '--remote') {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new WorktreeError(
          'USAGE_ERROR',
          'create --remote requires a value.',
        );
      }
      remote = value;
      index += 1;
      continue;
    }

    if (arg.startsWith('--remote=')) {
      const value = arg.slice('--remote='.length);
      if (value.length === 0) {
        throw new WorktreeError(
          'USAGE_ERROR',
          'create --remote requires a value.',
        );
      }
      remote = value;
      continue;
    }

    if (arg.startsWith('--')) {
      throw new WorktreeError('USAGE_ERROR', `Unknown create option '${arg}'.`);
    }

    labelParts.push(arg);
  }

  const label = labelParts.join(' ').trim();
  if (label.length === 0) {
    throw new WorktreeError('USAGE_ERROR', 'create requires a label');
  }

  return {
    label,
    base,
    remote,
    fetch,
    autoSuffix,
    dryRun,
    noSetup,
  };
}

function buildSuccessResult(
  result: CreateWorktreeExecutionResult,
): CreateCliSuccessResult {
  const message = result.dryRun
    ? `Dry run: would create worktree at ${result.createdPath} on branch ${result.branch} from ${result.baseRef}.`
    : `Created worktree at ${result.createdPath} on branch ${result.branch} from ${result.baseRef}.`;

  return {
    ok: true,
    command: 'create',
    label: result.label,
    repoRoot: result.repoRoot,
    worktreePath: result.createdPath,
    createdPath: result.createdPath,
    branch: result.branch,
    baseRef: result.baseRef,
    message,
  };
}

export async function runCreate(
  args: string[],
  options: CreateOptions = {},
): Promise<CliResult> {
  let plan: ReturnType<typeof planCreateWorktree> | undefined;

  try {
    const parsed = parseCreateArgs(args);
    plan = planCreateWorktree(parsed, { repoPath: options.repoPath });
    const execution = await executeCreateWorktree(plan);

    return buildSuccessResult(execution);
  } catch (error) {
    return toErrorResult(error, plan?.createdPath);
  }
}
