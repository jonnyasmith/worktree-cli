export type CommandName = 'create' | 'setup' | 'list';

export type ListWorktreeResult = {
  current: boolean;
  primary: boolean;
  type: 'primary' | 'linked';
  name: string;
  branch: string;
  dirty: boolean;
  path: string;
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

export type CliResult = CliSuccessResult | CliErrorResult;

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
    worktree.path,
  ]);
  const widths = rows.reduce(
    (accumulator, row) =>
      row.map((value, index) =>
        Math.max(accumulator[index] ?? 0, value.length),
      ),
    ['CURRENT', 'TYPE', 'NAME', 'BRANCH', 'DIRTY', 'PATH'].map(
      (value) => value.length,
    ),
  );

  const header = ['CURRENT', 'TYPE', 'NAME', 'BRANCH', 'DIRTY', 'PATH']
    .map((value, index) => padRight(value, widths[index] ?? value.length))
    .join('  ');
  const lines = rows.map((row) =>
    row
      .map((value, index) => padRight(value, widths[index] ?? value.length))
      .join('  '),
  );

  return [header, ...lines].join('\n');
}

export function printResult(result: CliResult, json: boolean): number {
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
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
    `Usage: wt [options] <command> [args]\n\nCommands:\n  create (c)  Create a new worktree\n  setup (s)   Re-run copy/setup against the current worktree\n  list (ls)   List worktrees\n\nOptions:\n  --repo <path>  Target a repository path\n  --json         Emit machine-readable JSON\n  --help         Show this help\n`,
  );
}
