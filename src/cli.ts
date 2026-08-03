#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCreate } from './commands/create.js';
import { runInit } from './commands/init.js';
import { runList } from './commands/list.js';
import { runRemove } from './commands/remove.js';
import { runSetup } from './commands/setup.js';
import {
  printHelp,
  printResult,
  type CliErrorResult,
  type CliResult,
} from './output/result.js';

type CommandInvocation = {
  kind: 'command';
  json: boolean;
  repoPath?: string;
  command: 'init' | 'create' | 'setup' | 'list' | 'remove';
  args: string[];
};

type Invocation =
  | { kind: 'help'; json: boolean }
  | CommandInvocation
  | { kind: 'error'; json: boolean; result: CliErrorResult };

// Spellings a user reaches for when they mean `remove`. Hinting `create` at
// these would point the opposite way from the intent (ADR 0003). They are
// hints only: none of them is an alias, and none of them ever runs.
const REMOVE_NEAR_MISSES: Record<string, true> = {
  delete: true,
  del: true,
  rm: true,
  d: true,
};

function buildUnknownVerbHint(
  first: string,
  rest: string[],
  repoPath: string | undefined,
): string {
  const repo = repoPath === undefined ? '' : ` --repo ${repoPath}`;

  if (REMOVE_NEAR_MISSES[first] === true) {
    return rest.length === 0
      ? `wt remove${repo}`
      : `wt remove${repo} ${rest.join(' ')}`;
  }

  return `wt create${repo} ${first}${rest.length === 0 ? '' : ` ${rest.join(' ')}`}`;
}

export function parseInvocation(argv: string[]): Invocation {
  let json = false;
  let help = false;
  let repoPath: string | undefined;
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--json') {
      json = true;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }

    if (arg === '--repo') {
      const value = argv[index + 1];
      if (value !== undefined && !value.startsWith('--')) {
        repoPath = value;
        index += 1;
        continue;
      }
    }

    if (arg.startsWith('--repo=')) {
      repoPath = arg.slice('--repo='.length);
      continue;
    }

    positionals.push(arg);
  }

  if (help || positionals.length === 0) {
    return { kind: 'help', json };
  }

  const [first, ...rest] = positionals;

  switch (first) {
    case 'init':
      return {
        kind: 'command',
        json,
        command: 'init',
        args: rest,
        repoPath,
      };
    case 'create':
    case 'c':
      return {
        kind: 'command',
        json,
        command: 'create',
        args: rest,
        repoPath,
      };
    case 'setup':
    case 's':
      return {
        kind: 'command',
        json,
        command: 'setup',
        args: rest,
        repoPath,
      };
    case 'list':
    case 'ls':
      return {
        kind: 'command',
        json,
        command: 'list',
        args: rest,
        repoPath,
      };
    case 'remove':
      return {
        kind: 'command',
        json,
        command: 'remove',
        args: rest,
        repoPath,
      };
    default:
      return {
        kind: 'error',
        json,
        result: {
          ok: false,
          code: 'UNKNOWN_COMMAND',
          message: `Unknown command '${first}'. Valid commands: init, create, setup, list, remove.`,
          hint: buildUnknownVerbHint(first, rest, repoPath),
        },
      };
  }
}

async function dispatch(invocation: CommandInvocation): Promise<CliResult> {
  switch (invocation.command) {
    case 'init':
      return runInit(invocation.args, { repoPath: invocation.repoPath });
    case 'create':
      return runCreate(invocation.args, { repoPath: invocation.repoPath });
    case 'setup':
      return runSetup(invocation.args, { repoPath: invocation.repoPath });
    case 'list':
      return runList(invocation.args, { repoPath: invocation.repoPath });
    case 'remove':
      return runRemove(invocation.args, {
        repoPath: invocation.repoPath,
        json: invocation.json,
      });
  }
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const invocation = parseInvocation(argv);
  if (invocation.kind === 'help') {
    printHelp();
    return 0;
  }

  if (invocation.kind === 'error') {
    return printResult(invocation.result, invocation.json);
  }

  return printResult(await dispatch(invocation), invocation.json);
}

const isDirectExecution = (() => {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }

  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(resolve(entry))
    );
  } catch {
    return import.meta.url === pathToFileURL(resolve(entry)).href;
  }
})();

if (isDirectExecution) {
  void main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`${message}\n`);
      process.exitCode = 1;
    });
}
