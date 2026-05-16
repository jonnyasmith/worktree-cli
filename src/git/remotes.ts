import { GitError } from './errors.js';
import { runGit } from './exec.js';

function readRemotes(repoRoot: string): string[] {
  const output = runGit(['remote'], repoRoot, { repoRoot });
  if (output.length === 0) {
    return [];
  }

  return output.split(/\r?\n/u).filter((remote) => remote.length > 0);
}

export function resolveGitRemoteName(options: {
  repoRoot: string;
  preferredRemote?: string;
}): string {
  const remotes = readRemotes(options.repoRoot);

  if (options.preferredRemote !== undefined) {
    if (!remotes.includes(options.preferredRemote)) {
      throw new GitError(
        'REMOTE_NOT_FOUND',
        `Remote '${options.preferredRemote}' does not exist.`,
        {
          repoRoot: options.repoRoot,
          hint:
            remotes.length > 0
              ? `Available remotes: ${remotes.join(', ')}.`
              : 'Add the remote or update worktree.yaml.',
        },
      );
    }

    return options.preferredRemote;
  }

  if (remotes.includes('origin')) {
    return 'origin';
  }

  if (remotes.length === 1) {
    return remotes[0];
  }

  if (remotes.length === 0) {
    throw new GitError('REMOTE_NOT_FOUND', 'No git remotes are configured.', {
      repoRoot: options.repoRoot,
      hint: 'Add a remote or configure git.remote in worktree.yaml.',
    });
  }

  throw new GitError(
    'REMOTE_AMBIGUOUS',
    `Could not choose a remote automatically from: ${remotes.join(', ')}.`,
    {
      repoRoot: options.repoRoot,
      hint: "Set git.remote in worktree.yaml or add an 'origin' remote.",
    },
  );
}
