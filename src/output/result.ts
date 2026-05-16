export type CommandName = 'create' | 'setup' | 'list';

export type CliSuccessResult = {
  ok: true;
  command: CommandName;
  message: string;
  label?: string;
};

export type CliErrorResult = {
  ok: false;
  command: CommandName | 'unknown';
  code: string;
  message: string;
  hint?: string;
};

export type CliResult = CliSuccessResult | CliErrorResult;

export function printResult(result: CliResult, json: boolean): number {
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return result.ok ? 0 : 1;
  }

  if (result.ok) {
    process.stdout.write(`${result.message}\n`);
    return 0;
  }

  process.stderr.write(`error [${result.code}]: ${result.message}\n`);
  if (result.hint) {
    process.stderr.write(`hint: ${result.hint}\n`);
  }
  return 1;
}

export function printHelp(): void {
  process.stdout.write(
    `Usage: wt [options] [command] [label]\n\nCommands:\n  create   Create a new worktree\n  setup    Re-run copy/setup against the current worktree\n  list     List worktrees\n  ls       Alias for list\n\nOptions:\n  --json   Emit machine-readable JSON\n  --help   Show this help\n`,
  );
}
