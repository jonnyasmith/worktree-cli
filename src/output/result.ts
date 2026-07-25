export type CommandName = 'create' | 'setup' | 'list' | 'remove';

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

export type ListCliSuccessResult = {
  ok: true;
  command: 'list';
  worktrees: ListWorktreeResult[];
};

export type CliSuccessResult =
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

function padRight(value: string, width: number): string {
  return value.padEnd(width, ' ');
}

function formatListResult(worktrees: ListWorktreeResult[]): string {
  const rows = worktrees.map((worktree) => [
    worktree.current ? '*' : ' ',
    worktree.type,
    worktree.name,
    worktree.branch,
    worktree.dirty ? 'dirty' : 'clean',
    worktree.missing ? 'missing' : '',
    worktree.path,
  ]);
  const widths = rows.reduce(
    (accumulator, row) =>
      row.map((value, index) =>
        Math.max(accumulator[index] ?? 0, value.length),
      ),
    ['CURRENT', 'TYPE', 'NAME', 'BRANCH', 'DIRTY', 'MISSING', 'PATH'].map(
      (value) => value.length,
    ),
  );

  const header = [
    'CURRENT',
    'TYPE',
    'NAME',
    'BRANCH',
    'DIRTY',
    'MISSING',
    'PATH',
  ]
    .map((value, index) => padRight(value, widths[index] ?? value.length))
    .join('  ');
  const lines = rows.map((row) =>
    row
      .map((value, index) => padRight(value, widths[index] ?? value.length))
      .join('  '),
  );

  return [header, ...lines].join('\n');
}

function formatRemoveOutcomeLine(
  outcome: RemoveOutcomeResult,
  dryRun: boolean,
): string {
  const verb = outcome.removed
    ? dryRun
      ? 'would remove'
      : 'removed'
    : outcome.code === 'WORKTREE_DIRTY'
      ? 'blocked'
      : 'failed';
  const branchNote =
    outcome.branch === null
      ? 'detached'
      : outcome.branchDeleted
        ? dryRun
          ? `branch '${outcome.branch}' would be deleted`
          : `branch '${outcome.branch}' deleted`
        : outcome.removed
          ? `branch '${outcome.branch}' kept (${outcome.code})`
          : `branch '${outcome.branch}' untouched`;
  const detail = outcome.message === undefined ? '' : ` — ${outcome.message}`;

  return `${verb}  ${outcome.name}  ${branchNote}${detail}`;
}

function formatRemoveResult(result: RemoveCliResult): string {
  const lines = result.outcomes.map((outcome) =>
    formatRemoveOutcomeLine(outcome, result.dryRun),
  );

  return [...lines, result.message].join('\n');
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
    `Usage: wt [options] <command> [args]\n\nCommands:\n  create (c)  Create a new worktree\n  setup (s)   Re-run copy/setup against the current worktree\n  list (ls)   List worktrees\n  remove      Remove worktrees and delete their branches\n\nOptions:\n  --repo <path>  Target a repository path\n  --json         Emit machine-readable JSON\n  --help         Show this help\n\nRemove options:\n  --dry-run       Report what would happen without changing anything\n  --force         Remove a worktree even with uncommitted changes\n  --force-branch  Delete the branch even when it is not provably merged\n  --keep-branch   Never delete the branch\n`,
  );
}
