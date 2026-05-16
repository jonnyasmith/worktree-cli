import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { resolveWorktreeConfigPaths } from '../config/index.js';
import type {
  ResolveWorktreeConfigPathsContext,
  ResolvedCopyConfig,
  ResolvedWorktreeConfig,
  WorktreeConfig,
} from '../config/types.js';
import { CopyError } from './errors.js';

function normalizeRelativePath(value: string): string {
  return value.split(/\\/u).join('/');
}

function globToRegExp(pattern: string): RegExp {
  let expression = '^';

  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];

    if (character === '*') {
      if (pattern[index + 1] === '*') {
        expression += '.*';
        index += 1;
      } else {
        expression += '[^/]*';
      }
      continue;
    }

    if (character === '?') {
      expression += '[^/]';
      continue;
    }

    if ('\\^$+?.()|{}[]'.includes(character)) {
      expression += `\\${character}`;
      continue;
    }

    expression += character;
  }

  expression += '$';
  return new RegExp(expression);
}

function createExcludeMatcher(patterns: string[]): (value: string) => boolean {
  const matchers = patterns.map((pattern) =>
    globToRegExp(normalizeRelativePath(pattern)),
  );
  return (value: string) => {
    const normalized = normalizeRelativePath(value);
    return matchers.some((matcher) => matcher.test(normalized));
  };
}

function samePath(left: string, right: string): boolean {
  const normalizedLeft = resolve(left);
  const normalizedRight = resolve(right);

  if (process.platform === 'win32') {
    return normalizedLeft.toLowerCase() === normalizedRight.toLowerCase();
  }

  return normalizedLeft === normalizedRight;
}

function ensureParentDirectory(path: string): void {
  mkdirSync(dirname(path), { recursive: true });
}

function selectSource(entry: ResolvedCopyConfig): string | null {
  for (const candidate of entry.resolvedFrom) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function copyFileEntry(options: {
  source: string;
  target: string;
  overwrite: boolean;
  dryRun: boolean;
}): void {
  if (samePath(options.source, options.target)) {
    return;
  }

  if (existsSync(options.target)) {
    const destinationStats = statSync(options.target);
    if (destinationStats.isDirectory()) {
      if (!options.overwrite) {
        throw new CopyError(
          'COPY_TARGET_CONFLICT',
          `Cannot copy file '${options.source}' into directory '${options.target}'.`,
        );
      }

      if (!options.dryRun) {
        rmSync(options.target, { recursive: true, force: true });
      }
    } else if (!options.overwrite) {
      return;
    } else if (!options.dryRun) {
      rmSync(options.target, { force: true });
    }
  }

  if (!options.dryRun) {
    ensureParentDirectory(options.target);
    copyFileSync(options.source, options.target);
  }
}

function resolveRealDirectoryPath(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    throw new CopyError(
      'COPY_FAILED',
      `Failed to resolve copy source '${path}'.`,
      {
        cause: error,
      },
    );
  }
}

function isSameOrNestedPath(candidate: string, root: string): boolean {
  const normalizedCandidate = resolve(candidate);
  const normalizedRoot = resolve(root);

  if (process.platform === 'win32') {
    const candidateLower = normalizedCandidate.toLowerCase();
    const rootLower = normalizedRoot.toLowerCase();
    return (
      candidateLower === rootLower ||
      candidateLower.startsWith(`${rootLower}${sep}`)
    );
  }

  return (
    normalizedCandidate === normalizedRoot ||
    normalizedCandidate.startsWith(`${normalizedRoot}${sep}`)
  );
}

function copyDirectoryEntry(options: {
  source: string;
  target: string;
  overwrite: boolean;
  exclude: string[];
  dryRun: boolean;
  relativePrefix: string;
  ancestorRealPaths: Set<string>;
  blockedPaths: Set<string>;
}): void {
  if (samePath(options.source, options.target)) {
    return;
  }

  const sourceRealPath = resolveRealDirectoryPath(options.source);
  if (options.ancestorRealPaths.has(sourceRealPath)) {
    throw new CopyError(
      'COPY_SYMLINK_CYCLE',
      `Detected a symlink cycle while copying directory '${options.source}'.`,
      {
        hint: 'Remove cyclic symlinks from the source tree.',
      },
    );
  }

  const ancestorRealPaths = new Set(options.ancestorRealPaths);
  ancestorRealPaths.add(sourceRealPath);

  const targetPath = resolve(options.target);
  const blockedPaths = new Set(options.blockedPaths);
  blockedPaths.add(targetPath);

  if (existsSync(options.target)) {
    const destinationStats = statSync(options.target);
    if (!destinationStats.isDirectory()) {
      if (!options.overwrite) {
        throw new CopyError(
          'COPY_TARGET_CONFLICT',
          `Cannot copy directory '${options.source}' into file '${options.target}'.`,
        );
      }

      if (!options.dryRun) {
        rmSync(options.target, { force: true });
      }
    }
  }

  if (!options.dryRun) {
    mkdirSync(options.target, { recursive: true });
  }

  const shouldExclude = createExcludeMatcher(options.exclude);
  for (const entry of readdirSync(options.source, { withFileTypes: true })) {
    const sourcePath = join(options.source, entry.name);
    const childTargetPath = join(options.target, entry.name);
    const relativePath = normalizeRelativePath(
      options.relativePrefix.length === 0
        ? entry.name
        : `${options.relativePrefix}/${entry.name}`,
    );

    if (shouldExclude(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      const sourceRealPath = resolveRealDirectoryPath(sourcePath);
      if (
        [...blockedPaths].some((blockedPath) =>
          isSameOrNestedPath(sourceRealPath, blockedPath),
        )
      ) {
        continue;
      }
    }

    const sourceStats = statSync(sourcePath);
    if (sourceStats.isDirectory()) {
      copyDirectoryEntry({
        source: sourcePath,
        target: childTargetPath,
        overwrite: options.overwrite,
        exclude: options.exclude,
        dryRun: options.dryRun,
        relativePrefix: relativePath,
        ancestorRealPaths,
        blockedPaths,
      });
      continue;
    }

    copyFileEntry({
      source: sourcePath,
      target: childTargetPath,
      overwrite: options.overwrite,
      dryRun: options.dryRun,
    });
  }
}

function copyResolvedEntryWithOptions(
  entry: ResolvedCopyConfig,
  options: { dryRun: boolean },
): void {
  const source = selectSource(entry);
  if (!source) {
    if (entry.optional) {
      process.stderr.write(
        `warning: skipping optional copy target '${entry.resolvedTo}' because no sources exist.\n`,
      );
      return;
    }

    throw new CopyError(
      'COPY_SOURCE_NOT_FOUND',
      `Copy source not found for '${entry.resolvedTo}'. Tried: ${entry.resolvedFrom.join(', ')}.`,
      {
        hint: 'Create the source file or mark the copy entry optional.',
      },
    );
  }

  let sourceStats;
  try {
    sourceStats = statSync(source);
  } catch (error) {
    throw new CopyError(
      'COPY_FAILED',
      `Failed to read copy source '${source}'.`,
      { cause: error },
    );
  }

  if (sourceStats.isDirectory()) {
    copyDirectoryEntry({
      source,
      target: entry.resolvedTo,
      overwrite: entry.overwrite,
      exclude: entry.exclude,
      dryRun: options.dryRun,
      relativePrefix: '',
      ancestorRealPaths: new Set(),
      blockedPaths: new Set(),
    });
    return;
  }

  copyFileEntry({
    source,
    target: entry.resolvedTo,
    overwrite: entry.overwrite,
    dryRun: options.dryRun,
  });
}

export function copyResolvedWorktreeConfig(
  resolvedConfig: ResolvedWorktreeConfig,
  options: { dryRun?: boolean } = {},
): void {
  for (const entry of resolvedConfig.copy) {
    copyResolvedEntryWithOptions(entry, { dryRun: options.dryRun ?? false });
  }
}

export function copyWorktreeConfig(
  config: WorktreeConfig,
  context: ResolveWorktreeConfigPathsContext,
  options: { dryRun?: boolean } = {},
): void {
  const resolvedConfig = resolveWorktreeConfigPaths(config, context);
  copyResolvedWorktreeConfig(resolvedConfig, options);
}
