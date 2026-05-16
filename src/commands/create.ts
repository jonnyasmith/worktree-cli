import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  loadWorktreeConfig,
  resolveWorktreeConfigPaths,
} from '../config/index.js';
import { ConfigError } from '../config/errors.js';
import { copyWorktreeConfig } from '../copy/index.js';
import { CopyError } from '../copy/errors.js';
import { GitError } from '../git/errors.js';
import {
  detectGitRepository,
  resolveBaseRef,
  resolveGitRemoteName,
  runGit,
  tryRunGit,
} from '../git/index.js';
import { runSetupSteps } from '../setup/index.js';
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

class CreateError extends Error {
  readonly code: string;
  readonly hint?: string;
  readonly worktreePath?: string;

  constructor(
    code: string,
    message: string,
    hint?: string,
    worktreePath?: string,
  ) {
    super(message);
    this.name = 'CreateError';
    this.code = code;
    this.hint = hint;
    this.worktreePath = worktreePath;
  }
}

function toErrorResult(error: unknown): CliResult {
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
    error instanceof CreateError ||
    error instanceof GitError ||
    error instanceof SetupError
  ) {
    const worktreePath =
      error instanceof CreateError || error instanceof SetupError
        ? error.worktreePath
        : undefined;

    return {
      ok: false,
      command: 'create',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
      ...(worktreePath === undefined ? {} : { worktreePath }),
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
        throw new CreateError('USAGE_ERROR', 'create --base requires a value.');
      }
      base = value;
      index += 1;
      continue;
    }

    if (arg.startsWith('--base=')) {
      const value = arg.slice('--base='.length);
      if (value.length === 0) {
        throw new CreateError('USAGE_ERROR', 'create --base requires a value.');
      }
      base = value;
      continue;
    }

    if (arg === '--remote') {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new CreateError(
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
        throw new CreateError(
          'USAGE_ERROR',
          'create --remote requires a value.',
        );
      }
      remote = value;
      continue;
    }

    if (arg.startsWith('--')) {
      throw new CreateError('USAGE_ERROR', `Unknown create option '${arg}'.`);
    }

    labelParts.push(arg);
  }

  const label = labelParts.join(' ').trim();
  if (label.length === 0) {
    throw new CreateError('USAGE_ERROR', 'create requires a label');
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

function ensureTargetRoot(targetRoot: string, dryRun: boolean): void {
  if (existsSync(targetRoot)) {
    const stats = statSync(targetRoot);
    if (!stats.isDirectory()) {
      throw new CreateError(
        'WORKTREE_ROOT_NOT_DIRECTORY',
        `Worktree root '${targetRoot}' exists and is not a directory.`,
      );
    }
    return;
  }

  if (!dryRun) {
    mkdirSync(targetRoot, { recursive: true });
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
    const createdPath = join(options.targetRoot, suffixSlug);

    const branchCollision = branchExists(options.repoRoot, branch);
    const pathCollision = existsSync(createdPath);

    if (!branchCollision && !pathCollision) {
      return { branch, createdPath };
    }

    if (!options.autoSuffix) {
      if (branchCollision) {
        throw new CreateError(
          'BRANCH_ALREADY_EXISTS',
          `Branch '${branch}' already exists.`,
          'Use --auto-suffix to choose a unique name.',
        );
      }

      throw new CreateError(
        'WORKTREE_PATH_ALREADY_EXISTS',
        `Worktree path '${createdPath}' already exists.`,
        'Use --auto-suffix to choose a unique name.',
      );
    }
  }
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
      throw new CreateError(
        'REMOTE_NOT_FOUND',
        'No git remotes are configured.',
        'Add a remote or configure git.remote in worktree.yaml.',
      );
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
    throw new CreateError(
      'REMOTE_NOT_FOUND',
      'No git remotes are configured.',
      'Add a remote or configure git.remote in worktree.yaml.',
    );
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

function buildSuccessResult(options: {
  repoRoot: string;
  label: string;
  branch: string;
  createdPath: string;
  baseRef: string;
  dryRun: boolean;
}): CreateCliSuccessResult {
  const message = options.dryRun
    ? `Dry run: would create worktree at ${options.createdPath} on branch ${options.branch} from ${options.baseRef}.`
    : `Created worktree at ${options.createdPath} on branch ${options.branch} from ${options.baseRef}.`;

  return {
    ok: true,
    command: 'create',
    label: options.label,
    repoRoot: options.repoRoot,
    worktreePath: options.createdPath,
    createdPath: options.createdPath,
    branch: options.branch,
    baseRef: options.baseRef,
    message,
  };
}

function runCopyPhase(options: {
  repoRoot: string;
  config: ReturnType<typeof loadWorktreeConfig>['config'];
  sourceWorktreeRoot: string;
  targetWorktreeRoot: string;
  dryRun: boolean;
  worktreePathForErrors?: string;
}): void {
  try {
    copyWorktreeConfig(
      options.config,
      {
        repoRoot: options.repoRoot,
        sourceWorktreeRoot: options.sourceWorktreeRoot,
        targetWorktreeRoot: options.targetWorktreeRoot,
      },
      {
        dryRun: options.dryRun,
      },
    );
  } catch (error) {
    if (error instanceof CopyError) {
      throw new CreateError(
        error.code,
        error.message,
        error.hint,
        options.worktreePathForErrors,
      );
    }

    throw error;
  }
}

export async function runCreate(
  args: string[],
  options: CreateOptions = {},
): Promise<CliResult> {
  let parsed: ParsedCreateArgs;

  try {
    parsed = parseCreateArgs(args);
  } catch (error) {
    return toErrorResult(error);
  }

  try {
    const repo = detectGitRepository({ repoPath: options.repoPath });
    const config = loadWorktreeConfig(repo.repoRoot).config;
    const resolvedConfig = resolveWorktreeConfigPaths(config, {
      repoRoot: repo.repoRoot,
      sourceWorktreeRoot: repo.currentWorktreeRoot,
      targetWorktreeRoot: repo.currentWorktreeRoot,
    });

    const targetRoot = resolvedConfig.location.root;
    const slug = slugifyLabel(parsed.label);
    if (slug.length === 0) {
      throw new CreateError(
        'USAGE_ERROR',
        'create label must contain at least one letter or number.',
      );
    }

    const preferredRemote = parsed.remote ?? resolvedConfig.git.remote;
    const baseRefInput = parsed.base ?? resolvedConfig.git.baseBranch;
    const remoteName =
      baseRefInput === undefined
        ? resolveGitRemoteName({ repoRoot: repo.repoRoot, preferredRemote })
        : !refExists(repo.repoRoot, baseRefInput) &&
            parsed.fetch &&
            !parsed.dryRun
          ? (inferRemoteFromRef(repo.repoRoot, baseRefInput) ??
            resolveGitRemoteName({ repoRoot: repo.repoRoot, preferredRemote }))
          : undefined;

    const baseRef = resolveBaseReference({
      repoRoot: repo.repoRoot,
      dryRun: parsed.dryRun,
      fetch: parsed.fetch,
      base: baseRefInput,
      remote: remoteName,
    });

    const candidate = selectCandidate({
      repoRoot: repo.repoRoot,
      targetRoot,
      branchPrefix: resolvedConfig.branch.prefix,
      slug,
      autoSuffix: parsed.autoSuffix,
    });

    ensureTargetRoot(dirname(candidate.createdPath), parsed.dryRun);

    if (parsed.dryRun) {
      runCopyPhase({
        repoRoot: repo.repoRoot,
        config,
        sourceWorktreeRoot: repo.currentWorktreeRoot,
        targetWorktreeRoot: candidate.createdPath,
        dryRun: true,
      });

      return buildSuccessResult({
        repoRoot: repo.repoRoot,
        label: parsed.label,
        branch: candidate.branch,
        createdPath: candidate.createdPath,
        baseRef,
        dryRun: true,
      });
    }

    runGit(
      [
        'worktree',
        'add',
        '-b',
        candidate.branch,
        candidate.createdPath,
        baseRef,
      ],
      repo.repoRoot,
      { repoRoot: repo.repoRoot },
    );

    runCopyPhase({
      repoRoot: repo.repoRoot,
      config,
      sourceWorktreeRoot: repo.currentWorktreeRoot,
      targetWorktreeRoot: candidate.createdPath,
      dryRun: false,
      worktreePathForErrors: candidate.createdPath,
    });

    if (!parsed.noSetup && config.setup.length > 0) {
      try {
        await runSetupSteps(config, {
          repoRoot: repo.repoRoot,
          sourceWorktreeRoot: repo.currentWorktreeRoot,
          targetWorktreeRoot: candidate.createdPath,
        });
      } catch (error) {
        if (error instanceof SetupError) {
          throw new CreateError(
            error.code,
            error.message,
            error.hint,
            error.worktreePath ?? candidate.createdPath,
          );
        }

        throw error;
      }
    }

    return buildSuccessResult({
      repoRoot: repo.repoRoot,
      label: parsed.label,
      branch: candidate.branch,
      createdPath: candidate.createdPath,
      baseRef,
      dryRun: false,
    });
  } catch (error) {
    return toErrorResult(error);
  }
}
