import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { resolveWorktreeConfigPaths } from '../config/index.js';
import type {
  ResolveWorktreeConfigPathsContext,
  ResolvedSetupConfig,
  ResolvedWorktreeConfig,
  WorktreeConfig,
} from '../config/types.js';
import { SetupError } from './errors.js';

function describeStep(step: ResolvedSetupConfig): string {
  if (step.name) {
    return step.name;
  }

  if (typeof step.command === 'string') {
    return [step.command, ...(step.args ?? [])].join(' ');
  }

  return step.run;
}

function mergeEnv(
  stepEnv: Record<string, string> | undefined,
): Record<string, string | undefined> {
  return {
    ...process.env,
    ...(stepEnv ?? {}),
  };
}

async function executeStep(
  step: ResolvedSetupConfig,
  targetWorktreeRoot: string,
): Promise<void> {
  const cwd = step.resolvedCwd ?? targetWorktreeRoot;
  const env = mergeEnv(step.env);
  const child =
    typeof step.command === 'string'
      ? spawn(step.command, step.args, {
          cwd,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      : spawn(step.run, {
          cwd,
          env,
          shell: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

  let stderr = '';
  const appendStderr = (chunk: string): void => {
    if (chunk.length === 0) {
      return;
    }

    const maxLength = 8192;
    stderr = `${stderr}${chunk}`;
    if (stderr.length > maxLength) {
      stderr = stderr.slice(-maxLength);
    }
    process.stderr.write(chunk);
  };

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', appendStderr);
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', appendStderr);

  const stepName = describeStep(step);
  const result:
    { status: number | null; signal: string | null } | { error: Error } =
    await Promise.race([
      once(child, 'close').then(([status, signal]) => ({ status, signal })),
      once(child, 'error').then(([error]) => ({
        error: error instanceof Error ? error : new Error(String(error)),
      })),
    ]);

  if ('error' in result) {
    const failureMessage = result.error.message;
    if (step.optional) {
      process.stderr.write(
        `warning: optional setup step '${stepName}' failed with ${failureMessage}\n`,
      );
      return;
    }

    throw new SetupError(
      'SETUP_STEP_FAILED',
      `Setup step '${stepName}' failed with ${failureMessage}`,
      {
        worktreePath: targetWorktreeRoot,
        ...(stderr.trim().length > 0 ? { hint: stderr.trim() } : {}),
        cause: result.error,
      },
    );
  }

  const failed = result.status !== 0 || result.signal !== null;
  if (failed) {
    const failureMessage = result.signal
      ? `terminated by signal ${result.signal}.`
      : `exit code ${result.status ?? 1}.`;

    if (step.optional) {
      process.stderr.write(
        `warning: optional setup step '${stepName}' failed with ${failureMessage}\n`,
      );
      return;
    }

    throw new SetupError(
      'SETUP_STEP_FAILED',
      `Setup step '${stepName}' failed with ${failureMessage}`,
      {
        worktreePath: targetWorktreeRoot,
        ...(stderr.trim().length > 0 ? { hint: stderr.trim() } : {}),
      },
    );
  }
}

export async function runResolvedSetupSteps(
  resolvedConfig: ResolvedWorktreeConfig,
  targetWorktreeRoot: string,
): Promise<void> {
  const resolvedTargetWorktreeRoot = resolve(targetWorktreeRoot);

  for (const step of resolvedConfig.setup) {
    await executeStep(step, resolvedTargetWorktreeRoot);
  }
}

export async function runSetupSteps(
  config: WorktreeConfig,
  context: ResolveWorktreeConfigPathsContext,
): Promise<void> {
  const resolvedConfig = resolveWorktreeConfigPaths(config, context);
  const targetWorktreeRoot = resolve(
    context.targetWorktreeRoot ?? context.repoRoot,
  );

  await runResolvedSetupSteps(resolvedConfig, targetWorktreeRoot);
}
