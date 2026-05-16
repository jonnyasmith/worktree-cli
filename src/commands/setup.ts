import { ConfigError } from '../config/errors.js';
import { CopyError } from '../copy/errors.js';
import { GitError } from '../git/errors.js';
import { SetupError } from '../setup/errors.js';
import {
  WorktreeError,
  executeSetupWorktree,
  planSetupWorktree,
} from '../worktree/index.js';
import type { CliResult, SetupCliSuccessResult } from '../output/result.js';

type SetupOptions = {
  repoPath?: string;
};

function toErrorResult(error: unknown, worktreePath?: string): CliResult {
  if (error instanceof ConfigError) {
    return {
      ok: false,
      command: 'setup',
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
      command: 'setup',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
      ...(error instanceof SetupError
        ? { worktreePath: error.worktreePath }
        : error instanceof WorktreeError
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
    command: 'setup',
    code: 'SETUP_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

export async function runSetup(
  args: string[],
  options: SetupOptions = {},
): Promise<CliResult> {
  if (args.length > 0) {
    return {
      ok: false,
      command: 'setup',
      code: 'USAGE_ERROR',
      message: 'setup does not take positional arguments',
    };
  }

  let plan: ReturnType<typeof planSetupWorktree> | undefined;

  try {
    plan = planSetupWorktree({ repoPath: options.repoPath });
    await executeSetupWorktree(plan);

    const result: SetupCliSuccessResult = {
      ok: true,
      command: 'setup',
      message: 'setup complete',
    };

    return result;
  } catch (error) {
    return toErrorResult(error, plan?.targetWorktreeRoot);
  }
}
