import { existsSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import {
  resolveWorktreeConfigPaths,
  loadWorktreeConfig,
} from '../config/index.js';
import type {
  ResolvedWorktreeConfig,
  WorktreeConfig,
} from '../config/types.js';
import { GitError } from '../git/errors.js';
import {
  detectGitRepository,
  resolveBaseRef,
  resolveGitRemoteName,
  runGit,
  tryRunGit,
} from '../git/index.js';
import type { GitRepositoryContext } from '../git/repo.js';
import { WorktreeError } from './errors.js';

export type CreateWorktreeRequest = {
  label: string;
  base?: string;
  remote?: string;
  fetch: boolean;
  autoSuffix: boolean;
  dryRun: boolean;
  noSetup: boolean;
};

export type CreateWorktreePlan = {
  repo: GitRepositoryContext;
  config: WorktreeConfig;
  resolvedConfig: ResolvedWorktreeConfig;
  request: CreateWorktreeRequest;
  targetRoot: string;
  slug: string;
  branch: string;
  createdPath: string;
  baseRef: string;
};

export type SetupWorktreePlan = {
  repo: GitRepositoryContext;
  config: WorktreeConfig;
  resolvedConfig: ResolvedWorktreeConfig;
  targetWorktreeRoot: string;
};

function slugifyLabel(label: string): string {
  return label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .replace(/-+/gu, '-');
}

function refExists(repoRoot: string, ref: string): boolean {
  return (
    tryRunGit(['rev-parse', '--verify', '--quiet', ref], repoRoot) !== null
  );
}

function branchExists(repoRoot: string, branch: string): boolean {
  return refExists(repoRoot, `refs/heads/${branch}`);
}

function readRemotes(repoRoot: string): string[] {
  const output = tryRunGit(['remote'], repoRoot);
  if (output === null || output.length === 0) {
    return [];
  }

  return output.split(/\r?\n/u).filter((remote) => remote.length > 0);
}

function resolveLocalBaseRef(repoRoot: string): string {
  const branch = tryRunGit(
    ['symbolic-ref', '--quiet', '--short', 'HEAD'],
    repoRoot,
  );
  return branch ?? 'HEAD';
}

function inferRemoteFromRef(repoRoot: string, ref: string): string | undefined {
  if (ref.startsWith('refs/')) {
    return undefined;
  }

  const slashIndex = ref.indexOf('/');
  if (slashIndex <= 0) {
    return undefined;
  }

  const candidate = ref.slice(0, slashIndex);
  try {
    return resolveGitRemoteName({ repoRoot, preferredRemote: candidate });
  } catch {
    return undefined;
  }
}

function selectCandidate(options: {
  repoRoot: string;
  targetRoot: string;
  branchPrefix: string;
  slug: string;
  autoSuffix: boolean;
}): { branch: string; createdPath: string } {
  for (let suffix = 0; ; suffix += 1) {
    const suffixSlug =
      suffix === 0 ? options.slug : `${options.slug}-${suffix}`;
    const branch = `${options.branchPrefix}${suffixSlug}`;
    const createdPath = resolve(options.targetRoot, suffixSlug);

    const branchCollision = branchExists(options.repoRoot, branch);
    const pathCollision = existsSync(createdPath);

    if (!branchCollision && !pathCollision) {
      return { branch, createdPath };
    }

    if (!options.autoSuffix) {
      if (branchCollision) {
        throw new WorktreeError(
          'BRANCH_ALREADY_EXISTS',
          `Branch '${branch}' already exists.`,
          { hint: 'Use --auto-suffix to choose a unique name.' },
        );
      }

      throw new WorktreeError(
        'WORKTREE_PATH_ALREADY_EXISTS',
        `Worktree path '${createdPath}' already exists.`,
        { hint: 'Use --auto-suffix to choose a unique name.' },
      );
    }
  }
}

function validateTargetRoot(targetRoot: string): void {
  if (!existsSync(targetRoot)) {
    return;
  }

  const stats = statSync(targetRoot);
  if (!stats.isDirectory()) {
    throw new WorktreeError(
      'WORKTREE_ROOT_NOT_DIRECTORY',
      `Worktree root '${targetRoot}' exists and is not a directory.`,
    );
  }
}

function resolveTargetRoot(repoRoot: string, value?: string): string {
  if (value === undefined) {
    const absoluteRepoRoot = resolve(repoRoot);
    return resolve(
      dirname(absoluteRepoRoot),
      `${basename(absoluteRepoRoot)}-worktrees`,
    );
  }

  return resolve(repoRoot, value);
}

function resolveBaseReference(options: {
  repoRoot: string;
  dryRun: boolean;
  fetch: boolean;
  base?: string;
  remote?: string;
}): string {
  const shouldFetch = options.fetch && !options.dryRun;

  if (options.base !== undefined) {
    if (refExists(options.repoRoot, options.base)) {
      return options.base;
    }

    if (!shouldFetch) {
      throw new GitError(
        'BASE_REF_NOT_FOUND',
        `Resolved base ref '${options.base}' does not exist locally.`,
        {
          repoRoot: options.repoRoot,
          hint: 'Run with --fetch or update worktree.yaml.',
        },
      );
    }

    if (!options.remote) {
      throw new GitError('REMOTE_NOT_FOUND', 'No git remotes are configured.', {
        repoRoot: options.repoRoot,
        hint: 'Add a remote or configure git.remote in worktree.yaml.',
      });
    }

    runGit(['fetch', options.remote], options.repoRoot, {
      repoRoot: options.repoRoot,
    });

    if (refExists(options.repoRoot, options.base)) {
      return options.base;
    }

    throw new GitError(
      'BASE_REF_NOT_FOUND',
      `Resolved base ref '${options.base}' does not exist locally.`,
      {
        repoRoot: options.repoRoot,
        hint: 'Run with --fetch or update worktree.yaml.',
      },
    );
  }

  if (!options.remote) {
    return resolveLocalBaseRef(options.repoRoot);
  }

  try {
    return resolveBaseRef({
      repoRoot: options.repoRoot,
      remote: options.remote,
    });
  } catch (error) {
    if (
      !shouldFetch ||
      !(error instanceof GitError) ||
      error.code !== 'BASE_REF_NOT_FOUND'
    ) {
      throw error;
    }

    runGit(['fetch', options.remote], options.repoRoot, {
      repoRoot: options.repoRoot,
    });
    return resolveBaseRef({
      repoRoot: options.repoRoot,
      remote: options.remote,
    });
  }
}

export function planCreateWorktree(
  request: CreateWorktreeRequest,
  options: { repoPath?: string } = {},
): CreateWorktreePlan {
  const repo = detectGitRepository({ repoPath: options.repoPath });
  const config = loadWorktreeConfig(repo.repoRoot).config;
  const targetRoot = resolveTargetRoot(repo.repoRoot, config.location.root);
  const slug = slugifyLabel(request.label);

  if (slug.length === 0) {
    throw new WorktreeError(
      'USAGE_ERROR',
      'create label must contain at least one letter or number.',
    );
  }

  const preferredRemote = request.remote ?? config.git.remote;
  const baseRefInput = request.base ?? config.git.baseBranch;
  const remotes = readRemotes(repo.repoRoot);
  const remoteName =
    baseRefInput === undefined
      ? remotes.length === 0
        ? undefined
        : resolveGitRemoteName({ repoRoot: repo.repoRoot, preferredRemote })
      : !refExists(repo.repoRoot, baseRefInput) &&
          request.fetch &&
          !request.dryRun
        ? (inferRemoteFromRef(repo.repoRoot, baseRefInput) ??
          (remotes.length === 0
            ? undefined
            : resolveGitRemoteName({
                repoRoot: repo.repoRoot,
                preferredRemote,
              })))
        : undefined;

  const baseRef = resolveBaseReference({
    repoRoot: repo.repoRoot,
    dryRun: request.dryRun,
    fetch: request.fetch,
    base: baseRefInput,
    remote: remoteName,
  });

  const candidate = selectCandidate({
    repoRoot: repo.repoRoot,
    targetRoot,
    branchPrefix: config.branch.prefix,
    slug,
    autoSuffix: request.autoSuffix,
  });

  validateTargetRoot(targetRoot);

  const resolvedConfig = resolveWorktreeConfigPaths(config, {
    repoRoot: repo.repoRoot,
    sourceWorktreeRoot: repo.currentWorktreeRoot,
    targetWorktreeRoot: candidate.createdPath,
  });

  return {
    repo,
    config,
    resolvedConfig,
    request,
    targetRoot,
    slug,
    branch: candidate.branch,
    createdPath: candidate.createdPath,
    baseRef,
  };
}

export function planSetupWorktree(
  options: { repoPath?: string } = {},
): SetupWorktreePlan {
  const repo = detectGitRepository({ repoPath: options.repoPath });
  const config = loadWorktreeConfig(repo.repoRoot).config;
  const targetWorktreeRoot = repo.currentWorktreeRoot;
  const resolvedConfig = resolveWorktreeConfigPaths(config, {
    repoRoot: repo.repoRoot,
    sourceWorktreeRoot: targetWorktreeRoot,
    targetWorktreeRoot,
  });

  return {
    repo,
    config,
    resolvedConfig,
    targetWorktreeRoot,
  };
}

export function createSlug(label: string): string {
  return slugifyLabel(label);
}
