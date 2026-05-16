import { listGitWorktrees } from '../git/index.js';
import { GitError } from '../git/errors.js';
import type { CliResult, ListCliSuccessResult } from '../output/result.js';

function toErrorResult(error: unknown): CliResult {
  if (error instanceof GitError) {
    return {
      ok: false,
      command: 'list',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
    };
  }

  return {
    ok: false,
    command: 'list',
    code: 'GIT_COMMAND_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

export function runList(
  args: string[],
  options: { repoPath?: string } = {},
): CliResult {
  if (args.length > 0) {
    return {
      ok: false,
      command: 'list',
      code: 'USAGE_ERROR',
      message: 'list does not take positional arguments',
    };
  }

  try {
    const worktrees = listGitWorktrees({ repoPath: options.repoPath });
    const result: ListCliSuccessResult = {
      ok: true,
      command: 'list',
      worktrees,
    };

    return result;
  } catch (error) {
    return toErrorResult(error);
  }
}
