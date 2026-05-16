import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, resolve } from 'node:path';
import { parseDocument } from 'yaml';
import { ConfigError } from './errors.js';
import type {
  CopyConfig,
  GitConfig,
  LocationConfig,
  ResolveWorktreeConfigPathsContext,
  ResolvedCopyConfig,
  ResolvedSetupConfig,
  ResolvedWorktreeConfig,
  SetupConfig,
  WorktreeConfig,
  WorktreeConfigLoadResult,
} from './types.js';

const TOP_LEVEL_KEYS = ['git', 'location', 'branch', 'copy', 'setup'] as const;
const GIT_KEYS = ['remote', 'baseBranch'] as const;
const LOCATION_KEYS = ['root'] as const;
const BRANCH_KEYS = ['prefix'] as const;
const COPY_KEYS = ['from', 'to', 'optional', 'overwrite', 'exclude'] as const;
const SETUP_KEYS = [
  'name',
  'run',
  'command',
  'args',
  'optional',
  'cwd',
  'env',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ensureString(
  value: unknown,
  path: string,
  filePath: string | null,
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ConfigError(
      'CONFIG_INVALID_VALUE',
      `Expected ${path} to be a non-empty string.`,
      { filePath: filePath ?? undefined, path },
    );
  }
  return value;
}

function ensureOptionalString(
  value: unknown,
  path: string,
  filePath: string | null,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return ensureString(value, path, filePath);
}

function ensureBoolean(
  value: unknown,
  path: string,
  filePath: string | null,
): boolean {
  if (typeof value !== 'boolean') {
    throw new ConfigError(
      'CONFIG_INVALID_VALUE',
      `Expected ${path} to be a boolean.`,
      { filePath: filePath ?? undefined, path },
    );
  }
  return value;
}

function ensureStringArray(
  value: unknown,
  path: string,
  filePath: string | null,
): string[] {
  if (!Array.isArray(value)) {
    throw new ConfigError(
      'CONFIG_INVALID_VALUE',
      `Expected ${path} to be an array of strings.`,
      { filePath: filePath ?? undefined, path },
    );
  }

  return value.map((item, index) =>
    ensureString(item, `${path}[${index}]`, filePath),
  );
}

function ensurePlainObject(
  value: unknown,
  path: string,
  filePath: string | null,
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ConfigError(
      'CONFIG_INVALID_VALUE',
      `Expected ${path} to be an object.`,
      { filePath: filePath ?? undefined, path },
    );
  }
  return value;
}

function unknownKeyMessage(
  path: string,
  key: string,
  filePath: string | null,
): never {
  throw new ConfigError(
    'CONFIG_UNKNOWN_KEY',
    `Unknown configuration key '${path ? `${path}.` : ''}${key}' in ${
      filePath ? basename(filePath) : 'worktree configuration'
    }.`,
    { filePath: filePath ?? undefined, path: path ? `${path}.${key}` : key },
  );
}

function assertOnlyKeys(
  value: Record<string, unknown>,
  allowedKeys: readonly string[],
  path: string,
  filePath: string | null,
): void {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.includes(key)) {
      unknownKeyMessage(path, key, filePath);
    }
  }
}

function defaultWorktreeRoot(repoRoot: string): string {
  const absoluteRepoRoot = resolve(repoRoot);
  return resolve(
    dirname(absoluteRepoRoot),
    `${basename(absoluteRepoRoot)}-worktrees`,
  );
}

function normalizeGitConfig(
  value: unknown,
  filePath: string | null,
): GitConfig {
  if (value === undefined) {
    return {};
  }

  const object = ensurePlainObject(value, 'git', filePath);
  assertOnlyKeys(object, GIT_KEYS, 'git', filePath);

  const git: GitConfig = {};
  const remote = ensureOptionalString(object.remote, 'git.remote', filePath);
  const baseBranch = ensureOptionalString(
    object.baseBranch,
    'git.baseBranch',
    filePath,
  );

  if (remote !== undefined) {
    git.remote = remote;
  }
  if (baseBranch !== undefined) {
    git.baseBranch = baseBranch;
  }

  return git;
}

function normalizeLocationConfig(
  value: unknown,
  filePath: string | null,
): LocationConfig {
  if (value === undefined) {
    return {};
  }

  const object = ensurePlainObject(value, 'location', filePath);
  assertOnlyKeys(object, LOCATION_KEYS, 'location', filePath);

  const root = ensureOptionalString(object.root, 'location.root', filePath);
  return root === undefined ? {} : { root };
}

function normalizeBranchConfig(
  value: unknown,
  filePath: string | null,
): { prefix: string } {
  if (value === undefined) {
    return { prefix: '' };
  }

  const object = ensurePlainObject(value, 'branch', filePath);
  assertOnlyKeys(object, BRANCH_KEYS, 'branch', filePath);

  return {
    prefix:
      ensureOptionalString(object.prefix, 'branch.prefix', filePath) ?? '',
  };
}

function normalizeCopyEntry(
  value: unknown,
  index: number,
  filePath: string | null,
): CopyConfig {
  if (typeof value === 'string') {
    const from = ensureString(value, `copy[${index}]`, filePath);
    return {
      from: [from],
      to: basename(from),
      optional: false,
      overwrite: false,
      exclude: [],
    };
  }

  const object = ensurePlainObject(value, `copy[${index}]`, filePath);
  assertOnlyKeys(object, COPY_KEYS, `copy[${index}]`, filePath);

  const fromValue = object.from;
  const from = Array.isArray(fromValue)
    ? fromValue.map((item, fromIndex) =>
        ensureString(item, `copy[${index}].from[${fromIndex}]`, filePath),
      )
    : typeof fromValue === 'string'
      ? [ensureString(fromValue, `copy[${index}].from`, filePath)]
      : null;

  if (!from || from.length === 0) {
    throw new ConfigError(
      'CONFIG_INVALID_VALUE',
      `Expected copy[${index}].from to be a non-empty string or array of strings.`,
      { filePath: filePath ?? undefined, path: `copy[${index}].from` },
    );
  }

  const to = ensureString(object.to, `copy[${index}].to`, filePath);

  return {
    from,
    to,
    optional:
      object.optional === undefined
        ? false
        : ensureBoolean(object.optional, `copy[${index}].optional`, filePath),
    overwrite:
      object.overwrite === undefined
        ? false
        : ensureBoolean(object.overwrite, `copy[${index}].overwrite`, filePath),
    exclude:
      object.exclude === undefined
        ? []
        : ensureStringArray(object.exclude, `copy[${index}].exclude`, filePath),
  };
}

function normalizeEnv(
  value: unknown,
  path: string,
  filePath: string | null,
): Record<string, string> {
  const object = ensurePlainObject(value, path, filePath);
  const env: Record<string, string> = {};
  for (const [key, item] of Object.entries(object)) {
    if (typeof item !== 'string') {
      throw new ConfigError(
        'CONFIG_INVALID_VALUE',
        `Expected ${path}.${key} to be a string.`,
        { filePath: filePath ?? undefined, path: `${path}.${key}` },
      );
    }
    env[key] = item;
  }
  return env;
}

function normalizeSetupEntry(
  value: unknown,
  index: number,
  filePath: string | null,
): SetupConfig {
  if (typeof value === 'string') {
    return {
      run: ensureString(value, `setup[${index}]`, filePath),
      optional: false,
    };
  }

  const object = ensurePlainObject(value, `setup[${index}]`, filePath);
  assertOnlyKeys(object, SETUP_KEYS, `setup[${index}]`, filePath);

  const optional =
    object.optional === undefined
      ? false
      : ensureBoolean(object.optional, `setup[${index}].optional`, filePath);
  const common: {
    name?: string;
    optional: boolean;
    cwd?: string;
    env?: Record<string, string>;
  } = {
    optional,
  };
  const name = ensureOptionalString(
    object.name,
    `setup[${index}].name`,
    filePath,
  );
  const cwd = ensureOptionalString(object.cwd, `setup[${index}].cwd`, filePath);
  const env =
    object.env === undefined
      ? undefined
      : normalizeEnv(object.env, `setup[${index}].env`, filePath);

  if (name !== undefined) {
    common.name = name;
  }
  if (cwd !== undefined) {
    common.cwd = cwd;
  }
  if (env !== undefined) {
    common.env = env;
  }

  if (object.run !== undefined) {
    if (object.command !== undefined || object.args !== undefined) {
      throw new ConfigError(
        'CONFIG_INVALID_VALUE',
        `Expected setup[${index}] to use either run or command/args, not both.`,
        { filePath: filePath ?? undefined, path: `setup[${index}]` },
      );
    }

    return {
      ...common,
      run: ensureString(object.run, `setup[${index}].run`, filePath),
    } as SetupConfig;
  }

  const command = ensureString(
    object.command,
    `setup[${index}].command`,
    filePath,
  );
  const args =
    object.args === undefined
      ? []
      : ensureStringArray(object.args, `setup[${index}].args`, filePath);

  return {
    ...common,
    command,
    args,
  } as SetupConfig;
}

function normalizeConfigDocument(
  raw: unknown,
  filePath: string | null,
): WorktreeConfig {
  if (raw === null || raw === undefined) {
    return {
      git: {},
      location: {},
      branch: { prefix: '' },
      copy: [],
      setup: [],
    };
  }

  const object = ensurePlainObject(raw, 'worktree config', filePath);
  assertOnlyKeys(object, TOP_LEVEL_KEYS, '', filePath);

  const copy =
    object.copy === undefined
      ? []
      : (() => {
          if (!Array.isArray(object.copy)) {
            throw new ConfigError(
              'CONFIG_INVALID_VALUE',
              'Expected copy to be an array.',
              { filePath: filePath ?? undefined, path: 'copy' },
            );
          }
          return object.copy.map((entry, index) =>
            normalizeCopyEntry(entry, index, filePath),
          );
        })();

  const setup =
    object.setup === undefined
      ? []
      : (() => {
          if (!Array.isArray(object.setup)) {
            throw new ConfigError(
              'CONFIG_INVALID_VALUE',
              'Expected setup to be an array.',
              { filePath: filePath ?? undefined, path: 'setup' },
            );
          }
          return object.setup.map((entry, index) =>
            normalizeSetupEntry(entry, index, filePath),
          );
        })();

  return {
    git: normalizeGitConfig(object.git, filePath),
    location: normalizeLocationConfig(object.location, filePath),
    branch: normalizeBranchConfig(object.branch, filePath),
    copy,
    setup,
  };
}

function parseYamlFile(filePath: string): unknown {
  const source = readFileSync(filePath, 'utf8');
  const document = parseDocument(source, { uniqueKeys: true });

  if (document.errors.length > 0) {
    const message = document.errors.map((error) => error.message).join('; ');
    throw new ConfigError(
      'CONFIG_PARSE_ERROR',
      `Failed to parse ${basename(filePath)}: ${message}`,
      {
        filePath,
      },
    );
  }

  return document.toJS({ mapAsMap: false });
}

export function discoverWorktreeConfigFile(repoRoot: string): string | null {
  const absoluteRepoRoot = resolve(repoRoot);
  const yamlPath = resolve(absoluteRepoRoot, 'worktree.yaml');
  if (existsSync(yamlPath)) {
    return yamlPath;
  }

  const ymlPath = resolve(absoluteRepoRoot, 'worktree.yml');
  if (existsSync(ymlPath)) {
    return ymlPath;
  }

  return null;
}

export function loadWorktreeConfig(repoRoot: string): WorktreeConfigLoadResult {
  const configPath = discoverWorktreeConfigFile(repoRoot);
  if (!configPath) {
    return {
      configPath: null,
      config: normalizeConfigDocument(null, null),
    };
  }

  return {
    configPath,
    config: normalizeConfigDocument(parseYamlFile(configPath), configPath),
  };
}

function resolveLocationRoot(config: WorktreeConfig, repoRoot: string): string {
  if (config.location.root === undefined) {
    return defaultWorktreeRoot(repoRoot);
  }

  return resolve(repoRoot, config.location.root);
}

function resolveRelativePath(baseRoot: string, value: string): string {
  return isAbsolute(value) ? value : resolve(baseRoot, value);
}

export function resolveWorktreeConfigPaths(
  config: WorktreeConfig,
  context: ResolveWorktreeConfigPathsContext,
): ResolvedWorktreeConfig {
  const repoRoot = resolve(context.repoRoot);
  const sourceWorktreeRoot = resolve(context.sourceWorktreeRoot ?? repoRoot);
  const targetWorktreeRoot = resolve(context.targetWorktreeRoot ?? repoRoot);

  return {
    git: { ...config.git },
    location: { root: resolveLocationRoot(config, repoRoot) },
    branch: { ...config.branch },
    copy: config.copy.map(
      (entry): ResolvedCopyConfig => ({
        ...entry,
        resolvedFrom: entry.from.map((from) =>
          resolveRelativePath(sourceWorktreeRoot, from),
        ),
        resolvedTo: resolveRelativePath(targetWorktreeRoot, entry.to),
      }),
    ),
    setup: config.setup.map(
      (entry): ResolvedSetupConfig => ({
        ...entry,
        ...(entry.cwd === undefined
          ? {}
          : {
              resolvedCwd: resolveRelativePath(targetWorktreeRoot, entry.cwd),
            }),
      }),
    ),
  };
}

export function createDefaultWorktreeConfig(): WorktreeConfig {
  return normalizeConfigDocument(null, null);
}
