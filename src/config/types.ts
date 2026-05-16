export type GitConfig = {
  remote?: string;
  baseBranch?: string;
};

export type LocationConfig = {
  root?: string;
};

export type BranchConfig = {
  prefix: string;
};

export type CopyConfig = {
  from: string[];
  to: string;
  optional: boolean;
  overwrite: boolean;
  exclude: string[];
};

export type SetupBaseConfig = {
  name?: string;
  optional: boolean;
  cwd?: string;
  env?: Record<string, string>;
};

export type SetupRunConfig = SetupBaseConfig & {
  run: string;
  command?: never;
  args?: never;
};

export type SetupArgvConfig = SetupBaseConfig & {
  command: string;
  args: string[];
  run?: never;
};

export type SetupConfig = SetupRunConfig | SetupArgvConfig;

export type WorktreeConfig = {
  git: GitConfig;
  location: LocationConfig;
  branch: BranchConfig;
  copy: CopyConfig[];
  setup: SetupConfig[];
};

export type ResolvedCopyConfig = CopyConfig & {
  resolvedFrom: string[];
  resolvedTo: string;
};

export type ResolvedSetupConfig = SetupConfig & {
  resolvedCwd?: string;
};

export type ResolvedWorktreeConfig = {
  git: GitConfig;
  location: { root: string };
  branch: BranchConfig;
  copy: ResolvedCopyConfig[];
  setup: ResolvedSetupConfig[];
};

export type WorktreeConfigLoadResult = {
  configPath: string | null;
  config: WorktreeConfig;
};

export type ResolveWorktreeConfigPathsContext = {
  repoRoot: string;
  sourceWorktreeRoot?: string;
  targetWorktreeRoot?: string;
};
