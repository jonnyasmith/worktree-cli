import { type CliResult } from '../output/result.js';

export function runSetup(args: string[]): CliResult {
  if (args.length > 0) {
    return {
      ok: false,
      command: 'setup',
      code: 'USAGE_ERROR',
      message: 'setup does not take positional arguments',
    };
  }

  return {
    ok: true,
    command: 'setup',
    message: 'setup stub',
  };
}
