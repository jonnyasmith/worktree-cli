import { loadWorktreeConfig } from '../config/index.js';
import { ConfigError } from '../config/errors.js';
import { copyWorktreeConfig } from '../copy/index.js';
import { CopyError } from '../copy/errors.js';
import { GitError } from '../git/errors.js';
import { detectGitRepository } from '../git/index.js';
import type { CliResult, SetupCliSuccessResult } from '../output/result.js';

type SetupOptions = {
  repoPath?: string;
};

function toErrorResult(error: unknown): CliResult {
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

  if (error instanceof CopyError || error instanceof GitError) {
    return {
      ok: false,
      command: 'setup',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
    };
  }

  return {
    ok: false,
    command: 'setup',
    code: 'SETUP_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

export function runSetup(
  args: string[],
  options: SetupOptions = {},
): CliResult {
  if (args.length > 0) {
    return {
      ok: false,
      command: 'setup',
      code: 'USAGE_ERROR',
      message: 'setup does not take positional arguments',
    };
  }

  try {
    const repo = detectGitRepository({ repoPath: options.repoPath });
    const config = loadWorktreeConfig(repo.repoRoot).config;

    copyWorktreeConfig(config, {
      repoRoot: repo.repoRoot,
      sourceWorktreeRoot: repo.currentWorktreeRoot,
      targetWorktreeRoot: repo.currentWorktreeRoot,
    });

    const result: SetupCliSuccessResult = {
      ok: true,
      command: 'setup',
      message: 'setup complete',
    };

    return result;
  } catch (error) {
    return toErrorResult(error);
  }
}
