import { realpathSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { GitError } from './errors.js';
import { runGit } from './exec.js';

export type GitRepositoryContext = {
  repoRoot: string;
  currentWorktreeRoot: string;
  gitCommonDir: string;
};

function resolveInputPath(cwd: string, repoPath?: string): string {
  if (repoPath === undefined) {
    return resolve(cwd);
  }

  return isAbsolute(repoPath) ? repoPath : resolve(cwd, repoPath);
}

function resolveGitPath(basePath: string, output: string): string {
  const resolved = isAbsolute(output) ? output : resolve(basePath, output);
  try {
    return realpathSync(resolved);
  } catch {
    return resolved;
  }
}

export function detectGitRepository(
  options: {
    cwd?: string;
    repoPath?: string;
  } = {},
): GitRepositoryContext {
  const cwd = resolveInputPath(options.cwd ?? process.cwd(), options.repoPath);

  try {
    const repoRoot = resolveGitPath(
      cwd,
      runGit(['rev-parse', '--show-toplevel'], cwd),
    );
    const gitCommonDir = resolveGitPath(
      cwd,
      runGit(['rev-parse', '--git-common-dir'], cwd),
    );

    return {
      repoRoot,
      currentWorktreeRoot: repoRoot,
      gitCommonDir,
    };
  } catch (error) {
    if (error instanceof GitError && error.code === 'GIT_COMMAND_FAILED') {
      throw new GitError(
        'GIT_NOT_REPOSITORY',
        options.repoPath === undefined
          ? 'Not inside a git repository.'
          : `Path '${resolveInputPath(options.cwd ?? process.cwd(), options.repoPath)}' is not a git repository.`,
        {
          repoRoot: resolveInputPath(
            options.cwd ?? process.cwd(),
            options.repoPath,
          ),
          hint:
            options.repoPath === undefined
              ? 'Use --repo <path> to target a repository.'
              : undefined,
          cause: error,
        },
      );
    }

    throw error;
  }
}
