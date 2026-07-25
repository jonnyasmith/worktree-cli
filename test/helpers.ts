import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';

export function makeTempDir(prefix: string) {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: Record<string, string | undefined> } = {},
) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    encoding: 'utf8',
  });

  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

export function runGit(args: string[], cwd: string) {
  const result = runCommand('git', args, { cwd });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed:\n${result.stderr}`);
  }
  return result.stdout;
}

export function runCli(args: string[], cwd?: string) {
  const cliPath = fileURLToPath(new URL('../cli.js', import.meta.url));
  return runCommand(process.execPath, [cliPath, ...args], { cwd });
}

export function initBareGitRepo(repoPath: string) {
  const initResult = runCommand('git', ['init', '--bare', repoPath]);
  assert.equal(initResult.status, 0, initResult.stderr);
}

export function prepareOriginRemote(
  repoPath: string,
  options: { branch?: string; fetch?: boolean } = {},
) {
  const branch = options.branch ?? 'main';
  const remotePath = makeTempDir('wt-origin-');
  initBareGitRepo(remotePath);
  runGit(['remote', 'add', 'origin', remotePath], repoPath);
  runGit(['push', 'origin', branch], repoPath);

  if (options.fetch ?? true) {
    runGit(['fetch', 'origin'], repoPath);
  } else {
    runCommand('git', ['update-ref', '-d', `refs/remotes/origin/${branch}`], {
      cwd: repoPath,
    });
  }

  return remotePath;
}

export function parseJson(stdout: string) {
  return JSON.parse(stdout.trim()) as unknown;
}

export function initGitRepo(repoPath: string, branch = 'main') {
  const initResult = runCommand('git', ['init', '-b', branch, repoPath]);
  if (initResult.status !== 0) {
    const fallback = runCommand('git', ['init', repoPath]);
    assert.equal(fallback.status, 0, fallback.stderr);
    runGit(['checkout', '-b', branch], repoPath);
  }

  runGit(['config', 'user.name', 'Worktree CLI Test'], repoPath);
  runGit(['config', 'user.email', 'test@example.com'], repoPath);
}

export function commitFile(
  repoPath: string,
  relativePath: string,
  content: string,
  message: string,
) {
  const absolutePath = join(repoPath, relativePath);
  const parentDir = dirname(absolutePath);
  if (!existsSync(parentDir)) {
    mkdirSync(parentDir, { recursive: true });
  }
  writeFileSync(absolutePath, content);
  runGit(['add', relativePath], repoPath);
  runGit(['commit', '-m', message], repoPath);
}

export function createLinkedWorktree(
  repoPath: string,
  worktreePath: string,
  branch = 'feature',
) {
  runGit(['worktree', 'add', '-b', branch, worktreePath, 'HEAD'], repoPath);
}

/** A repo with one commit, plus an empty sibling root to add worktrees under. */
export function setupRemovalRepo(prefix: string) {
  const repoRoot = makeTempDir(`${prefix}-repo-`);
  const worktreeRoot = makeTempDir(`${prefix}-wt-`);
  initGitRepo(repoRoot, 'main');
  commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
  return {
    repoRoot,
    worktreeRoot,
    canonicalRepoRoot: realpathSync(repoRoot),
  };
}

export function branchExists(repoPath: string, branch: string): boolean {
  try {
    runGit(
      ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`],
      repoPath,
    );
    return true;
  } catch {
    return false;
  }
}

export function cleanup(paths: string[]) {
  for (const path of paths) {
    rmSync(path, { recursive: true, force: true });
  }
}
