import { formatColumns } from './columns.js';
import { formatRemoveLines } from './remove-lines.js';

export type CommandName = 'init' | 'create' | 'setup' | 'list' | 'remove';

export type ListWorktreeResult = {
  current: boolean;
  primary: boolean;
  type: 'primary' | 'linked';
  name: string;
  branch: string;
  dirty: boolean;
  missing: boolean;
  path: string;
};

export type RemoveOutcomeResult = {
  name: string;
  path: string;
  branch: string | null;
  removed: boolean;
  branchDeleted: boolean;
  branchOverridden?: true;
  code?: string;
  message?: string;
};

export type RemoveCliResult = {
  ok: boolean;
  command: 'remove';
  code?: string;
  message: string;
  repoRoot: string;
  returnPath: string;
  dryRun: boolean;
  outcomes: RemoveOutcomeResult[];
};

export type CreateCliSuccessResult = {
  ok: true;
  command: 'create';
  message: string;
  label: string;
  repoRoot: string;
  worktreePath: string;
  createdPath: string;
  branch: string;
  baseRef: string;
};

export type SetupCliSuccessResult = {
  ok: true;
  command: 'setup';
  message: string;
};

export type InitCliSuccessResult = {
  ok: true;
  command: 'init';
  message: string;
  repoRoot: string;
  filePath: string;
  overwritten: boolean;
};

export type ListCliSuccessResult = {
  ok: true;
  command: 'list';
  worktrees: ListWorktreeResult[];
};

export type CliSuccessResult =
  | InitCliSuccessResult
  | CreateCliSuccessResult
  | SetupCliSuccessResult
  | ListCliSuccessResult;

type CliErrorDetails = {
  ok: false;
  message: string;
  hint?: string;
  worktreePath?: string;
  filePath?: string;
  path?: string;
};

export type CliErrorResult = CliErrorDetails &
  (
    | { command: CommandName; code: string }
    | { command?: never; code: 'UNKNOWN_COMMAND' }
  );

export type CliResult = CliSuccessResult | CliErrorResult | RemoveCliResult;

function formatListResult(worktrees: ListWorktreeResult[]): string {
  const header = [
    'CURRENT',
    'TYPE',
    'NAME',
    'BRANCH',
    'DIRTY',
    'MISSING',
    'PATH',
  ];
  const rows = worktrees.map((worktree) => [
    worktree.current ? '*' : ' ',
    worktree.type,
    worktree.name,
    worktree.branch,
    worktree.dirty ? 'dirty' : 'clean',
    worktree.missing ? 'missing' : '',
    worktree.path,
  ]);

  return formatColumns([header, ...rows]).join('\n');
}

function formatRemoveResult(result: RemoveCliResult): string {
  if (result.outcomes.length === 0) {
    return result.message;
  }

  const lines = formatRemoveLines(
    result.outcomes.map((outcome) => ({
      verb: outcome.removed
        ? result.dryRun
          ? 'would remove'
          : 'removed'
        : outcome.code === 'WORKTREE_DIRTY'
          ? 'blocked'
          : 'failed',
      name: outcome.name,
      branch: outcome.branch,
      removed: outcome.removed,
      branchDeleted: outcome.branchDeleted,
      branchCode: outcome.code,
      branchOverridden: outcome.branchOverridden ?? false,
      // A removed detached worktree's message only restates the branch
      // note, so the line would say the same thing twice. A failure
      // message is a different fact and always shows.
      detail:
        outcome.branch === null && outcome.removed
          ? undefined
          : outcome.message,
    })),
    result.dryRun ? 'would' : 'did',
  );

  // The tally counts the block above it, so it detaches from it. The blank
  // is interior structure; stdout is never padded at its edges.
  return [...lines, '', result.message].join('\n');
}

export function printResult(result: CliResult, json: boolean): number {
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return result.ok ? 0 : 1;
  }

  if ('outcomes' in result) {
    process.stdout.write(`${formatRemoveResult(result)}\n`);
    return result.ok ? 0 : 1;
  }

  if (result.ok) {
    if (result.command === 'list') {
      process.stdout.write(`${formatListResult(result.worktrees)}\n`);
      return 0;
    }

    process.stdout.write(`${result.message}\n`);
    return 0;
  }

  process.stderr.write(`error [${result.code}]: ${result.message}\n`);
  if (result.worktreePath) {
    process.stderr.write(`path: ${result.worktreePath}\n`);
  }
  if (result.filePath) {
    process.stderr.write(`file: ${result.filePath}\n`);
  }
  if (result.path) {
    process.stderr.write(`config path: ${result.path}\n`);
  }
  if (result.hint) {
    process.stderr.write(`hint: ${result.hint}\n`);
  }
  return 1;
}

export function printHelp(): void {
  process.stdout.write(
    `Usage: wt [options] <command> [args]\n\nCommands:\n  init        Write a commented worktree.yaml at the repo root\n  create (c)  Create a new worktree\n  setup (s)   Re-run copy/setup against the current worktree\n  list (ls)   List worktrees\n  remove      Remove worktrees and delete their branches\n\nOptions:\n  --repo <path>  Target a repository path\n  --json         Emit machine-readable JSON\n  --help         Show this help\n\nInit options:\n  --force         Overwrite an existing worktree.yaml\n\nRemove options:\n  --dry-run       Report what would happen without changing anything\n  --force         Remove a worktree even with uncommitted changes\n  --force-branch  Delete the branch even when it is not provably merged\n  --keep-branch   Never delete the branch\n`,
  );
}
