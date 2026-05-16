import { strict as assert } from 'node:assert';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  cleanup,
  commitFile,
  createLinkedWorktree,
  initGitRepo,
  makeTempDir,
  parseJson,
  prepareOriginRemote,
  runCli,
} from './helpers.js';

function shellQuote(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}

function writeSetupScript(baseDir: string): string {
  const scriptPath = join(baseDir, 'setup-step.mjs');
  writeFileSync(
    scriptPath,
    [
      "import { appendFileSync, mkdirSync } from 'node:fs';",
      "import { dirname } from 'node:path';",
      "const logFile = process.env.SETUP_LOG_FILE ?? 'setup.log';",
      'mkdirSync(dirname(logFile), { recursive: true });',
      "appendFileSync(logFile, `${process.env.STEP_MARKER ?? 'step'}:${process.env.STEP_VALUE ?? ''}:${process.cwd()}\\n`);",
      "const failCode = Number(process.env.FAIL_CODE ?? '0');",
      'if (failCode !== 0) {',
      '  process.exit(failCode);',
      '}',
    ].join('\n'),
  );

  return scriptPath;
}

function expectedWorktreePath(repoRoot: string, slug: string): string {
  const canonicalRepoRoot = realpathSync(repoRoot);
  return join(
    dirname(canonicalRepoRoot),
    `${basename(canonicalRepoRoot)}-worktrees`,
    slug,
  );
}

test('wt create runs setup steps automatically and --no-setup skips them', () => {
  const repoRoot = makeTempDir('wt-setup-create-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const scriptPath = writeSetupScript(repoRoot);
    const shellCommand = `${shellQuote(process.execPath)} ${shellQuote(
      scriptPath,
    )}`;

    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      [
        'setup:',
        `  - run: ${JSON.stringify(shellCommand)}`,
        '    env:',
        '      STEP_MARKER: shell',
        '      STEP_VALUE: first',
        '      SETUP_LOG_FILE: setup.log',
        `  - command: ${JSON.stringify(process.execPath)}`,
        '    args:',
        `      - ${JSON.stringify(scriptPath)}`,
        '    optional: true',
        '    env:',
        '      STEP_MARKER: optional',
        '      STEP_VALUE: middle',
        '      FAIL_CODE: "3"',
        '      SETUP_LOG_FILE: setup.log',
        `  - command: ${JSON.stringify(process.execPath)}`,
        '    args:',
        `      - ${JSON.stringify(scriptPath)}`,
        '    env:',
        '      STEP_MARKER: argv',
        '      STEP_VALUE: last',
        '      SETUP_LOG_FILE: setup.log',
      ].join('\n'),
    );

    const created = runCli(['create', 'auto', 'setup', '--json'], repoRoot);

    assert.equal(created.status, 0, created.stderr);
    assert.match(created.stderr, /warning:/i);
    assert.match(created.stderr, /optional/i);
    const createdJson = parseJson(created.stdout) as {
      ok: boolean;
      createdPath: string;
      branch: string;
    };

    const createdPath = expectedWorktreePath(repoRoot, 'auto-setup');

    assert.equal(createdJson.ok, true);
    assert.equal(createdJson.createdPath, createdPath);
    assert.equal(createdJson.branch, 'auto-setup');
    assert.equal(
      readFileSync(join(createdPath, 'setup.log'), 'utf8'),
      [
        `shell:first:${createdPath}`,
        `optional:middle:${createdPath}`,
        `argv:last:${createdPath}`,
        '',
      ].join('\n'),
    );

    const skipped = runCli(
      ['create', 'skip', 'setup', '--no-setup', '--json'],
      repoRoot,
    );

    assert.equal(skipped.status, 0, skipped.stderr);
    const skippedJson = parseJson(skipped.stdout) as { createdPath: string };
    assert.equal(existsSync(join(skippedJson.createdPath, 'setup.log')), false);
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});

test('wt setup reruns copy and setup in the current linked worktree', () => {
  const repoRoot = makeTempDir('wt-setup-linked-root-');
  const linkedRoot = makeTempDir('wt-setup-linked-worktree-');

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    createLinkedWorktree(repoRoot, linkedRoot, 'feature');

    const scriptPath = writeSetupScript(linkedRoot);
    mkdirSync(join(linkedRoot, 'tools'), { recursive: true });
    writeFileSync(join(linkedRoot, 'source.txt'), 'linked source\n');
    writeFileSync(
      join(linkedRoot, 'worktree.yaml'),
      [
        'copy:',
        '  - from: source.txt',
        '    to: copied.txt',
        'setup:',
        `  - command: ${JSON.stringify(process.execPath)}`,
        '    args:',
        `      - ${JSON.stringify(scriptPath)}`,
        '    cwd: tools',
        '    env:',
        '      STEP_MARKER: cwd',
        '      STEP_VALUE: linked',
        '      SETUP_LOG_FILE: setup.log',
      ].join('\n'),
    );

    const result = runCli(['setup', '--json'], linkedRoot);

    assert.equal(result.status, 0, result.stderr);
    const parsed = parseJson(result.stdout) as { ok: boolean; command: string };

    assert.equal(parsed.ok, true);
    assert.equal(parsed.command, 'setup');
    assert.equal(
      readFileSync(join(linkedRoot, 'copied.txt'), 'utf8'),
      'linked source\n',
    );
    const canonicalLinkedRoot = realpathSync(linkedRoot);
    assert.equal(
      readFileSync(join(linkedRoot, 'tools', 'setup.log'), 'utf8'),
      `cwd:linked:${join(canonicalLinkedRoot, 'tools')}\n`,
    );
  } finally {
    cleanup([repoRoot, linkedRoot]);
  }
});

test('wt create keeps the created worktree when a required setup step fails', () => {
  const repoRoot = makeTempDir('wt-setup-required-failure-');
  let remotePath = '';

  try {
    initGitRepo(repoRoot, 'main');
    commitFile(repoRoot, 'README.md', '# repo\n', 'initial commit');
    remotePath = prepareOriginRemote(repoRoot, { fetch: true });

    const scriptPath = writeSetupScript(repoRoot);
    writeFileSync(
      join(repoRoot, 'worktree.yaml'),
      [
        'setup:',
        '  - name: fail',
        `    command: ${JSON.stringify(process.execPath)}`,
        '    args:',
        `      - ${JSON.stringify(scriptPath)}`,
        '    env:',
        '      STEP_MARKER: fail',
        '      FAIL_CODE: "7"',
        '      SETUP_LOG_FILE: setup.log',
      ].join('\n'),
    );

    const result = runCli(['create', 'broken', 'setup', '--json'], repoRoot);

    assert.equal(result.status, 1, result.stderr);
    const parsed = parseJson(result.stdout) as {
      ok: boolean;
      command: string;
      code: string;
      worktreePath: string;
    };

    const createdPath = expectedWorktreePath(repoRoot, 'broken-setup');

    assert.equal(parsed.ok, false);
    assert.equal(parsed.command, 'create');
    assert.equal(parsed.code, 'SETUP_STEP_FAILED');
    assert.equal(parsed.worktreePath, createdPath);
    assert.equal(existsSync(createdPath), true);
  } finally {
    cleanup([repoRoot, remotePath]);
  }
});
