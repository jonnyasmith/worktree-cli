import { type CliResult } from '../output/result.js';

export function runList(args: string[]): CliResult {
  if (args.length > 0) {
    return {
      ok: false,
      command: 'list',
      code: 'USAGE_ERROR',
      message: 'list does not take positional arguments',
    };
  }

  return {
    ok: true,
    command: 'list',
    message: 'list stub',
  };
}
