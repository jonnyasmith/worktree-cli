import { spawnSync } from 'node:child_process';
import { GitError } from './errors.js';

function trimGitOutput(value: string): string {
  return value.replace(/[\r\n]+$/u, '');
}

export function runGit(
  args: string[],
  cwd: string,
  options?: { repoRoot?: string; allowFailure?: boolean },
): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
  });

  if (result.error) {
    throw new GitError(
      'GIT_COMMAND_FAILED',
      `Failed to run git ${args.join(' ')}: ${result.error.message}`,
      { repoRoot: options?.repoRoot, cause: result.error },
    );
  }

  if (result.status !== 0) {
    const stderr = trimGitOutput(result.stderr ?? '');
    if (options?.allowFailure) {
      return '';
    }

    throw new GitError(
      'GIT_COMMAND_FAILED',
      stderr.length > 0
        ? stderr
        : `git ${args.join(' ')} exited with code ${result.status ?? 1}.`,
      { repoRoot: options?.repoRoot },
    );
  }

  return trimGitOutput(result.stdout ?? '');
}

export function tryRunGit(args: string[], cwd: string): string | null {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
  });

  if (result.status !== 0) {
    return null;
  }

  return trimGitOutput(result.stdout ?? '');
}
