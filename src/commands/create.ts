import { type CliResult } from '../output/result.js';

export function runCreate(args: string[]): CliResult {
  if (args.length === 0) {
    return {
      ok: false,
      command: 'create',
      code: 'USAGE_ERROR',
      message: 'create requires a label',
    };
  }

  const label = args.join(' ');
  return {
    ok: true,
    command: 'create',
    label,
    message: `create stub: ${label}`,
  };
}
