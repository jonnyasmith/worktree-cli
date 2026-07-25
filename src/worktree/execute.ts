import { mkdirSync } from 'node:fs';
import { copyResolvedWorktreeConfig } from '../copy/index.js';
import { runGit } from '../git/index.js';
import { runResolvedSetupSteps } from '../setup/index.js';
import type { CreateWorktreePlan, SetupWorktreePlan } from './plan.js';

export type CreateWorktreeExecutionResult = {
  repoRoot: string;
  label: string;
  branch: string;
  createdPath: string;
  baseRef: string;
  dryRun: boolean;
};

export type SetupWorktreeExecutionResult = {
  repoRoot: string;
  worktreePath: string;
};

export async function executeCreateWorktree(
  plan: CreateWorktreePlan,
): Promise<CreateWorktreeExecutionResult> {
  if (plan.request.dryRun) {
    copyResolvedWorktreeConfig(plan.resolvedConfig, { dryRun: true });
    return {
      repoRoot: plan.repo.repoRoot,
      label: plan.request.label,
      branch: plan.branch,
      createdPath: plan.createdPath,
      baseRef: plan.baseRef,
      dryRun: true,
    };
  }

  mkdirSync(plan.targetRoot, { recursive: true });
  runGit(
    [
      'worktree',
      'add',
      '--no-track',
      '-b',
      plan.branch,
      plan.createdPath,
      plan.baseRef,
    ],
    plan.repo.repoRoot,
    { repoRoot: plan.repo.repoRoot },
  );

  copyResolvedWorktreeConfig(plan.resolvedConfig, { dryRun: false });

  if (!plan.request.noSetup && plan.resolvedConfig.setup.length > 0) {
    await runResolvedSetupSteps(plan.resolvedConfig, plan.createdPath);
  }

  return {
    repoRoot: plan.repo.repoRoot,
    label: plan.request.label,
    branch: plan.branch,
    createdPath: plan.createdPath,
    baseRef: plan.baseRef,
    dryRun: false,
  };
}

export async function executeSetupWorktree(
  plan: SetupWorktreePlan,
): Promise<SetupWorktreeExecutionResult> {
  copyResolvedWorktreeConfig(plan.resolvedConfig, { dryRun: false });
  await runResolvedSetupSteps(plan.resolvedConfig, plan.targetWorktreeRoot);

  return {
    repoRoot: plan.repo.repoRoot,
    worktreePath: plan.targetWorktreeRoot,
  };
}
