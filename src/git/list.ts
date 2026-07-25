import { existsSync, realpathSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { detectGitRepository } from './repo.js';
import { runGit, tryRunGit } from './exec.js';

export type GitWorktreeSummary = {
  current: boolean;
  primary: boolean;
  type: 'primary' | 'linked';
  name: string;
  branch: string;
  dirty: boolean;
  missing: boolean;
  path: string;
};

type WorktreeRecord = {
  path: string;
  branch?: string;
  detached?: boolean;
  bare?: boolean;
  prunable?: boolean;
};

function samePath(left: string, right: string): boolean {
  const normalizedLeft = resolve(left);
  const normalizedRight = resolve(right);

  if (process.platform === 'win32') {
    return normalizedLeft.toLowerCase() === normalizedRight.toLowerCase();
  }

  return normalizedLeft === normalizedRight;
}

function parseWorktreeRecords(output: string): WorktreeRecord[] {
  const records: WorktreeRecord[] = [];
  let current: WorktreeRecord | null = null;

  for (const line of output.split(/\r?\n/u)) {
    if (line.length === 0) {
      if (current) {
        records.push(current);
        current = null;
      }
      continue;
    }

    if (line.startsWith('worktree ')) {
      if (current) {
        records.push(current);
      }
      current = { path: line.slice('worktree '.length) };
      continue;
    }

    if (!current) {
      continue;
    }

    if (line.startsWith('branch ')) {
      current.branch = line.slice('branch '.length);
    } else if (line === 'detached') {
      current.detached = true;
    } else if (line === 'bare') {
      current.bare = true;
    } else if (line === 'prunable' || line.startsWith('prunable ')) {
      current.prunable = true;
    }
  }

  if (current) {
    records.push(current);
  }

  return records;
}

function getDirtyStatus(path: string): boolean {
  const status = tryRunGit(['status', '--porcelain'], path);
  return status !== null && status.length > 0;
}

function normalizeBranch(record: WorktreeRecord): string {
  if (record.detached) {
    return 'detached';
  }

  if (!record.branch || record.branch === 'HEAD') {
    return 'detached';
  }

  if (record.branch.startsWith('refs/heads/')) {
    return record.branch.slice('refs/heads/'.length);
  }

  return record.branch;
}

export function listGitWorktrees(
  options: {
    cwd?: string;
    repoPath?: string;
  } = {},
): GitWorktreeSummary[] {
  const repo = detectGitRepository(options);
  const commandCwd = repo.repoRoot;
  const raw = runGit(['worktree', 'list', '--porcelain'], commandCwd, {
    repoRoot: repo.repoRoot,
  });
  const records = parseWorktreeRecords(raw);

  return records.map((record, index) => {
    const resolvedPath = resolve(commandCwd, record.path);
    const path = (() => {
      try {
        return realpathSync(resolvedPath);
      } catch {
        return resolvedPath;
      }
    })();
    const current = samePath(path, repo.currentWorktreeRoot);
    const primary = index === 0;
    const missing = record.prunable === true || !existsSync(path);

    return {
      current,
      primary,
      type: primary ? 'primary' : 'linked',
      name: basename(path),
      branch: normalizeBranch(record),
      dirty: missing ? false : getDirtyStatus(path),
      missing,
      path,
    };
  });
}
