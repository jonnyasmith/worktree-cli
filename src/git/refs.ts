import { GitError } from './errors.js';
import { tryRunGit } from './exec.js';

function refExists(repoRoot: string, ref: string): boolean {
  return (
    tryRunGit(['rev-parse', '--verify', '--quiet', ref], repoRoot) !== null
  );
}

function resolveRemoteHead(repoRoot: string, remote: string): string | null {
  const symbolic = tryRunGit(
    ['symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`],
    repoRoot,
  );

  if (!symbolic) {
    return null;
  }

  return symbolic;
}

export function resolveBaseRef(options: {
  repoRoot: string;
  remote: string;
  preferredBaseBranch?: string;
}): string {
  if (options.preferredBaseBranch !== undefined) {
    if (refExists(options.repoRoot, options.preferredBaseBranch)) {
      return options.preferredBaseBranch;
    }

    throw new GitError(
      'BASE_REF_NOT_FOUND',
      `Resolved base ref '${options.preferredBaseBranch}' does not exist locally.`,
      {
        repoRoot: options.repoRoot,
        hint: 'Run with --fetch or update worktree.yaml.',
      },
    );
  }

  const remoteHead = resolveRemoteHead(options.repoRoot, options.remote);
  if (remoteHead && refExists(options.repoRoot, remoteHead)) {
    return remoteHead;
  }

  const mainRef = `${options.remote}/main`;
  if (refExists(options.repoRoot, mainRef)) {
    return mainRef;
  }

  const masterRef = `${options.remote}/master`;
  if (refExists(options.repoRoot, masterRef)) {
    return masterRef;
  }

  throw new GitError(
    'BASE_REF_NOT_FOUND',
    `Resolved base ref '${mainRef}' does not exist locally.`,
    {
      repoRoot: options.repoRoot,
      hint: 'Run with --fetch or update worktree.yaml.',
    },
  );
}
