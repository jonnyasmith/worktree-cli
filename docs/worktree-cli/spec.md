# Worktree CLI Spike Spec

## What

Build a cross-platform Node CLI named `wt` that makes Git worktrees easier to create and bootstrap. The spike should optimize for the common daily flow:

- create a new worktree from inside any repo worktree
- create a new branch from a sensible base branch
- copy repo-specific local files into the new worktree
- run repo-specific setup commands
- optionally auto-`cd` into the new worktree via a thin shell wrapper

This is a spike, not a polished full product. Prioritize `create`, `setup`, `list`, config parsing, dry-run, and shell wrapper contracts. Defer destructive and lower-value features.

## Context

Desired UX:

- `wt my new worktree`
- `wt create my new worktree`
- `wt list`
- shell wrapper command like `worktree "my new worktree"` that auto-`cd`s after successful create

Repo-specific behavior comes from `worktree.yaml` at the repo root. Typical uses:

- copy `.env`, `.env.local`, `.vscode/`, or fallback from `.env.example`
- run `pnpm install`, `dotnet build`, etc.
- choose a custom base branch, remote, worktree root, or branch prefix

The tool must work on macOS, Linux, and Windows. Use Node 20+ and TypeScript.

## Requirements

### Core commands in spike

- `wt <label>`: smart default to `create`
- `wt create <label>`
- in create mode, join trailing positional args into one label so `wt my new worktree` and `wt create my new worktree` work without quotes
- `wt setup`
- `wt list`
- `wt ls` as an alias for `wt list`

### Deferred from spike

Do not implement in the spike unless needed for architecture:

- `delete`
- `init`
- `open`
- global user config
- metadata/state files outside Git
- interactive prompts

### Repo detection

- Support invocation from any worktree of a repo.
- Support `--repo <path>` override.
- Resolve:
  - current worktree root via `git rev-parse --show-toplevel`
  - shared repo identity via `git rev-parse --git-common-dir`

### Config discovery

- Config is optional.
- Discover at repo root only.
- Accept `worktree.yaml` and `worktree.yml`; prefer `worktree.yaml`.
- Parse standard YAML only.
- Validate strictly and fail on unknown keys.

### Create behavior

- Input label defaults to a slugified branch/folder name.
- The spike only needs the default label-driven branch/folder flow.
- Explicit branch, folder-name, and checkout-mode overrides are deferred.
- Create a new local branch from a resolved base branch.
- Do not set an upstream for the new branch.
- Fail on branch/path collisions by default.
- Support `--auto-suffix`.
- Default worktree root is a sibling directory: `<repo-parent>/<repo-name>-worktrees`.
- Default created worktree path is `<worktree-root>/<slug>`.
- Allow config override for worktree root via relative or absolute path.
- Auto-create the worktree root directory if missing.

### Base branch resolution precedence

1. CLI flag `--base <ref>`
2. config `git.baseBranch`
3. remote HEAD for selected remote
4. `<selected-remote>/main`
5. `<selected-remote>/master`

Remote precedence:

1. CLI flag `--remote <name>`
2. config `git.remote`
3. `origin`
4. if `origin` missing and exactly one remote exists, use it
5. otherwise fail clearly

Do not auto-fetch by default. Support `--fetch` to fetch and retry ref resolution if needed.

### Copy behavior

- Run after worktree creation, before setup.
- Default source base is the resolved source worktree root for the command: the current worktree root by default, or the provided `--repo` worktree/root when that override is used.
- Destination base is the new/current target worktree root.
- Support files and directories.
- Support fallback sources in order.
- Support exclude globs for directory copies.
- Default to non-overwriting copies.
- Missing sources are errors by default.
- Per-entry `optional: true` allows missing sources only.
- Other copy failures remain fatal unless a separate tolerance mechanism is added later.
- Default symlink behavior is dereference.

### Setup behavior

- If config contains setup steps, run them automatically on create unless `--no-setup`.
- `wt setup` reruns copy + setup against the current worktree only.
- `wt setup` works in the current worktree whether it is the primary checkout or a linked worktree.
- `wt setup` reuses the same copy semantics as create, including non-overwrite defaults, fallback source behavior, and explicit overwrite opt-in.
- Setup inherits the parent environment.
- Support per-step env overrides.
- Run sequentially and fail fast for required steps.
- Support optional setup steps that warn and continue on failure.
- Relative `cwd` resolves from the target worktree root.
- Support both string shell steps and structured argv steps.

### List behavior

- Show all worktrees for the repo, including primary checkout.
- Mark the primary checkout clearly.
- Default output should be human-friendly.
- Support `--json` for scripts.
- Default columns: current marker, type, name, branch, dirty status, path.
- `--verbose` may add config/setup presence.

### Wrapper contract

- Node CLI cannot change parent shell directories.
- Provide a thin wrapper for zsh, bash, and PowerShell.
- Only create should auto-`cd`.
- Wrapper should call `wt ... --json`, parse `createdPath`, and `cd` there.
- Human-readable logs should go to stderr when JSON mode is active.

### Dry run

- Support `--dry-run` in spike.
- Dry-run must validate as much as possible without changing state:
  - repo detection
  - config parsing
  - base branch resolution
  - branch/path collisions
  - copy source existence
  - setup step shape

## Design

### Proposed package shape

- `src/cli.ts`: command entry
- `src/commands/create.ts`
- `src/commands/setup.ts`
- `src/commands/list.ts`
- `src/git/*`: repo detection, branch resolution, worktree creation, status helpers
- `src/config/*`: load, parse, validate, normalize
- `src/copy/*`: file and directory copy logic
- `src/setup/*`: setup step execution
- `src/output/*`: human and JSON output
- `src/wrappers/*` or `examples/wrappers/*`: zsh/bash/PowerShell wrapper snippets

### Suggested config schema

Support shorthand, but normalize internally to an explicit form.

Example canonical schema:

```yaml
git:
  remote: origin
  baseBranch: origin/main

location:
  root: ../my-repo-worktrees

branch:
  prefix: jonny/

copy:
  - from:
      - .env
      - .env.example
    to: .env
    optional: true
    overwrite: false
  - from: .vscode
    to: .vscode
    exclude:
      - workspaceStorage/**

setup:
  - name: install
    run: pnpm install
  - name: build
    command: dotnet
    args: [build]
    optional: true
  - name: app-setup
    run: pnpm install
    cwd: apps/web
    env:
      NODE_ENV: development
```

Supported shorthand examples:

```yaml
copy:
  - .env
setup:
  - pnpm install
```

Normalization rules:

- string `copy` entry -> `{ from: [value], to: basename(value), overwrite: false, optional: false }`
- string `setup` entry -> `{ run: value, optional: false }`
- single `from` string -> array internally
- branch prefix is a static string in the spike
- branch prefix affects branch name only, never folder path

### Path resolution rules

- `location.root` relative paths resolve from the canonical repo root.
- `copy.from` relative paths resolve from the resolved source worktree root for the command.
- `copy.to` relative paths resolve from the target worktree root.
- setup `cwd` relative paths resolve from the target worktree root.

### Create lifecycle

1. Resolve repo/worktree roots.
2. Load and validate config.
3. Resolve remote and base ref.
4. Slugify label.
5. Compute branch name and folder name.
6. Validate collisions and prerequisites.
7. Create branch + worktree.
8. Copy configured entries.
9. Run configured setup unless skipped.
10. Emit final result.
11. In JSON mode, print a stable object containing `createdPath`.

### Setup lifecycle

1. Resolve current worktree and repo roots.
2. Load and validate config.
3. Re-run copy phase against current worktree.
4. Re-run setup phase against current worktree.

### Output contracts

JSON create success shape:

```json
{
  "ok": true,
  "command": "create",
  "repoRoot": "/abs/repo",
  "worktreePath": "/abs/repo-worktrees/my-new-worktree",
  "createdPath": "/abs/repo-worktrees/my-new-worktree",
  "branch": "my-new-worktree",
  "baseRef": "origin/main"
}
```

JSON list success shape:

```json
{
  "ok": true,
  "command": "list",
  "worktrees": []
}
```

JSON error shape:

```json
{
  "ok": false,
  "command": "create",
  "code": "BASE_REF_NOT_FOUND",
  "message": "Resolved base ref 'origin/main' does not exist locally.",
  "hint": "Run with --fetch or update worktree.yaml."
}
```

### Error behavior

Fail clearly and non-destructively when possible.

Important error cases:

- not inside a repo and no `--repo`
- config parse/validation failure
- unknown config keys
- remote cannot be resolved
- base ref cannot be resolved
- branch already exists
- worktree path already exists
- copy source missing for non-optional entry
- setup required step exits non-zero

If worktree creation succeeds but copy/setup later fails:

- keep the worktree in place
- report partial success/failure clearly
- exit non-zero
- include the worktree path in the output

## Decisions

- Build a portable Node CLI with thin shell wrappers.
- Use TypeScript and Node 20+.
- Prefer repo-local config over global config.
- Use no metadata/state file in spike.
- Optimize for the create/bootstrap flow over full lifecycle management.
- Defer destructive commands until the create flow feels right.

## Invariants

- Never require config for basic create/list behavior.
- Never overwrite copied files unless explicitly configured.
- Never auto-fetch unless explicitly requested.
- Never auto-set branch upstream on create.
- Never derive folder paths from slashful branch prefixes.
- In JSON mode, machine-readable stdout must stay stable and logs must not corrupt it.

## Testing Strategy

Use automated tests around temp repos/worktrees.

### Unit tests

- label slugification
- config parsing and normalization
- config validation failure on unknown keys
- base branch and remote resolution precedence
- path resolution for repo root, worktree root, copy paths, and setup cwd
- collision detection

### Integration tests

Create temp git repos to verify:

- create without config
- create with `worktree.yaml`
- create from nested directory inside repo
- create from an existing linked worktree
- copy file, directory, fallback source, exclude globs, optional missing source
- setup success/failure/optional failure
- `--dry-run` validates without side effects
- `--json` output remains parseable
- list returns primary + linked worktrees
- wrappers can consume `createdPath` contract

### Manual verification

- macOS zsh wrapper
- Linux bash wrapper
- Windows PowerShell wrapper
- repo examples using `pnpm install` and `.env` copy flows

## Out of Scope

- delete/remove flows and branch safety policy implementation
- init/scaffolding command
- editor `open` command
- global config merging
- prompts and interactive confirmation
- explicit branch/folder override flags
- remote branch checkout mode
- custom folder naming templates
- persisted metadata like labels or notes
