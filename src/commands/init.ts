import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { discoverWorktreeConfigFile } from '../config/index.js';
import { WORKTREE_CONFIG_TEMPLATE } from '../config/template.js';
import { GitError } from '../git/errors.js';
import { detectGitRepository } from '../git/index.js';
import type { CliResult, InitCliSuccessResult } from '../output/result.js';

type InitOptions = {
  repoPath?: string;
};

function toErrorResult(error: unknown): CliResult {
  if (error instanceof GitError) {
    return {
      ok: false,
      command: 'init',
      code: error.code,
      message: error.message,
      ...(error.hint === undefined ? {} : { hint: error.hint }),
    };
  }

  return {
    ok: false,
    command: 'init',
    code: 'INIT_FAILED',
    message: error instanceof Error ? error.message : String(error),
  };
}

export function runInit(args: string[], options: InitOptions = {}): CliResult {
  let force = false;

  for (const arg of args) {
    if (arg === '--force') {
      force = true;
      continue;
    }

    return {
      ok: false,
      command: 'init',
      code: 'USAGE_ERROR',
      message: `init does not accept '${arg}'`,
      hint: 'Usage: wt init [--force]',
    };
  }

  try {
    // Config is discovered at the repository root and nowhere else (ADR 0004),
    // so that is where the file goes however deep the caller is standing.
    const { repoRoot } = detectGitRepository({ repoPath: options.repoPath });
    const existing = discoverWorktreeConfigFile(repoRoot);

    if (existing !== null && !force) {
      return {
        ok: false,
        command: 'init',
        code: 'CONFIG_ALREADY_EXISTS',
        message: `Configuration already exists at ${existing}.`,
        filePath: existing,
        hint: 'Pass --force to overwrite it.',
      };
    }

    // --force rewrites the discovered file, so a repo holding worktree.yml
    // keeps one config rather than gaining a second one that shadows it.
    const filePath = existing ?? resolve(repoRoot, 'worktree.yaml');
    writeFileSync(filePath, WORKTREE_CONFIG_TEMPLATE, 'utf8');

    const result: InitCliSuccessResult = {
      ok: true,
      command: 'init',
      message: `Wrote ${filePath}. Every section is commented out, so behaviour is unchanged until you uncomment one.`,
      repoRoot,
      filePath,
      overwritten: existing !== null,
    };

    return result;
  } catch (error) {
    return toErrorResult(error);
  }
}
