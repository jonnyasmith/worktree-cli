# CLI output contract

`--json` writes exactly one JSON object to stdout. Human-readable diagnostics go to stderr. Success exits `0`; errors exit non-zero.

Human-readable stdout is never padded at its edges: no leading or trailing blank lines, so redirects and pipes get exactly the content. Blank lines that separate the stages of an interactive run are written to stderr by the stage that just ended. Blank lines _within_ a stdout block — such as the one before a removal's tally — are structure, not padding, and are allowed.

Aliases are normalised before dispatch, so result `command` values are always canonical: `init`, `create`, `setup`, `list`, or `remove`.

## Init success

```json
{
  "ok": true,
  "command": "init",
  "message": "Wrote /abs/repo/worktree.yaml. Every section is commented out, so behaviour is unchanged until you uncomment one.",
  "repoRoot": "/abs/repo",
  "filePath": "/abs/repo/worktree.yaml",
  "overwritten": false
}
```

`filePath` is where the config was written: always the canonical repository root, whatever directory the command ran in. `overwritten` is `true` only when `--force` replaced an existing config; that config keeps its own name, so a repo holding `worktree.yml` is rewritten in place rather than gaining a `worktree.yaml` that shadows it.

## Create success

```json
{
  "ok": true,
  "command": "create",
  "message": "Created worktree at /abs/repo-worktrees/my-worktree on branch my-worktree from origin/main.",
  "label": "my worktree",
  "repoRoot": "/abs/repo",
  "worktreePath": "/abs/repo-worktrees/my-worktree",
  "createdPath": "/abs/repo-worktrees/my-worktree",
  "branch": "my-worktree",
  "baseRef": "origin/main"
}
```

`createdPath` is the stable field shell wrappers use for auto-`cd`. `worktreePath` identifies the same path. A dry run has the same shape, but its message begins `Dry run: would create` and no worktree is created.

## Setup success

```json
{
  "ok": true,
  "command": "setup",
  "message": "setup complete"
}
```

## List success

```json
{
  "ok": true,
  "command": "list",
  "worktrees": [
    {
      "current": true,
      "primary": true,
      "type": "primary",
      "name": "repo",
      "branch": "main",
      "dirty": false,
      "missing": false,
      "path": "/abs/repo"
    }
  ]
}
```

Each worktree has `type` equal to `primary` or `linked`. `current` identifies the worktree containing the command's working directory; `primary` identifies Git's primary worktree. `missing` is `true` when Git still has the worktree registered but its directory is no longer on disk; dirty checks are skipped for missing worktrees and `dirty` is reported as `false`.

## Remove

`remove` reports per-target outcomes rather than a single message. The envelope is the same for full success, partial failure, dry run, and an empty batch; `ok` is `false` — and the exit code non-zero — only when a worktree the caller asked to remove survived. A retained branch is a fact, not a failure.

```json
{
  "ok": true,
  "command": "remove",
  "message": "Removed 2 of 2 worktree(s); 1 branch(es) retained.",
  "repoRoot": "/abs/repo",
  "returnPath": "/abs/repo",
  "dryRun": false,
  "outcomes": [
    {
      "name": "done",
      "path": "/abs/repo-worktrees/done",
      "branch": "done",
      "removed": true,
      "branchDeleted": true
    },
    {
      "name": "wip",
      "path": "/abs/repo-worktrees/wip",
      "branch": "wip",
      "removed": false,
      "branchDeleted": false,
      "code": "WORKTREE_DIRTY",
      "message": "Worktree 'wip' has uncommitted changes. Pass --force to remove it anyway."
    }
  ]
}
```

Fields:

- `returnPath`: the repo root, the stable field shell wrappers `cd` to when the removed worktree contained the shell's working directory. It is distinct from `createdPath`, which is frozen for `create`.
- `dryRun`: `true` when `--dry-run` was passed. A dry run has the same shape, its `message` begins `Dry run:`, and nothing is changed.
- `outcomes[].branch`: the branch the worktree held, or `null` for a detached worktree.
- `outcomes[].removed` / `outcomes[].branchDeleted`: what actually happened (or, under `--dry-run`, what would happen).
- `outcomes[].branchOverridden`: present and `true` only when the user replaced the tool's branch verdict for that target while removing interactively. It says the decision was the user's, in whichever direction; `branchDeleted` and `code` still say what happened.
- `outcomes[].code`: absent on a fully clean outcome. Failure codes and retention reasons share one namespace — see the table below.
- When `ok` is `false`, the top-level `code` is the first surviving target's code.

An empty batch — no linked worktrees, or an interactive session where nothing was ticked — is an ordinary result: the same envelope with `outcomes: []` and exit `0`.

`wt remove` with no targets and either `--json` or a non-interactive stdin is a `USAGE_ERROR`; the interactive picker only opens in a terminal and never writes to stdout.

### Per-target codes

| Code                      | Kind   | Meaning                                                                |
| ------------------------- | ------ | ---------------------------------------------------------------------- |
| `WORKTREE_DIRTY`          | error  | Uncommitted or untracked changes and no `--force`.                     |
| `REMOVE_FAILED`           | error  | Removal failed outside a more specific case.                           |
| `BRANCH_DELETE_FAILED`    | error  | Worktree removed, branch deletion failed unexpectedly.                 |
| `BRANCH_NOT_MERGED`       | reason | Branch retained because it is not provably merged.                     |
| `BRANCH_DETACHED`         | reason | No branch to delete.                                                   |
| `BRANCH_PROTECTED`        | reason | Branch retained because it is the repository's base or primary branch. |
| `BRANCH_KEPT_BY_REQUEST`  | reason | Branch retained because `--keep-branch` was passed.                    |
| `BRANCH_KEPT_BY_OVERRIDE` | reason | Branch retained because the user overrode a verdict of delete.         |

## Error

```json
{
  "ok": false,
  "command": "create",
  "code": "BASE_REF_NOT_FOUND",
  "message": "Resolved base ref 'origin/main' does not exist locally.",
  "hint": "Run with --fetch or update worktree.yaml."
}
```

Fields:

- `ok`: always `false`.
- `code`: stable machine-readable error code.
- `message`: human-readable description.
- `command`: canonical command, when a verb was recognised. It is omitted for `UNKNOWN_COMMAND`.
- `hint`: optional recovery instruction. Hints are text only and are never executed.
- `worktreePath`: optional affected worktree, including partial create failures.
- `filePath`: optional configuration file containing an error.
- `path`: optional configuration key path containing an error.

An unknown verb returns `UNKNOWN_COMMAND`, lists the valid verbs in `message`, and reconstructs a likely invocation in `hint`. The reconstruction is `wt remove ...` when the unrecognised token is a destructive near-miss (`delete`, `del`, `rm`, `d`) and `wt create ...` otherwise. These spellings are hints only, never aliases: they still error. The invocation creates nothing and cannot trigger wrapper auto-`cd` because `command` is absent.

`remove` target-resolution failures — an unknown target, an ambiguous bare name, or the primary worktree — abort the whole invocation with this shape before anything is changed. Execution failures are instead reported per target inside the `remove` envelope above.

## Error codes

| Code                           | Meaning                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| `UNKNOWN_COMMAND`              | The first positional is not a verb or documented alias.      |
| `USAGE_ERROR`                  | A recognised command's arguments are invalid.                |
| `CONFIG_PARSE_ERROR`           | `worktree.yaml` or `worktree.yml` is not valid YAML.         |
| `CONFIG_ALREADY_EXISTS`        | `init` found a config and `--force` was not passed.          |
| `INIT_FAILED`                  | Writing the config file failed.                              |
| `CONFIG_UNKNOWN_KEY`           | Configuration contains an unsupported key.                   |
| `CONFIG_INVALID_VALUE`         | Configuration has a value of the wrong shape or type.        |
| `GIT_NOT_REPOSITORY`           | The selected path is not inside a Git repository.            |
| `GIT_COMMAND_FAILED`           | A Git subprocess failed.                                     |
| `REMOTE_NOT_FOUND`             | The requested or inferred remote does not exist.             |
| `REMOTE_AMBIGUOUS`             | More than one remote exists and none can be selected safely. |
| `BASE_REF_NOT_FOUND`           | The requested or inferred base ref does not exist locally.   |
| `BRANCH_ALREADY_EXISTS`        | Create would overwrite an existing branch.                   |
| `WORKTREE_PATH_ALREADY_EXISTS` | Create would use an occupied path.                           |
| `WORKTREE_ROOT_NOT_DIRECTORY`  | The configured worktree root exists but is not a directory.  |
| `COPY_SOURCE_NOT_FOUND`        | A required copy source does not exist.                       |
| `COPY_TARGET_CONFLICT`         | Source and target filesystem types conflict.                 |
| `COPY_SYMLINK_CYCLE`           | Copy encountered a cyclic symlink.                           |
| `COPY_FAILED`                  | Copy failed outside a more specific case.                    |
| `SETUP_STEP_FAILED`            | A required setup step failed.                                |
| `CREATE_FAILED`                | Create failed outside a more specific case.                  |
| `SETUP_FAILED`                 | Setup failed outside a more specific case.                   |
| `WORKTREE_NOT_FOUND`           | A remove target matches no worktree.                         |
| `WORKTREE_AMBIGUOUS`           | A bare remove target matches two linked worktrees.           |
| `WORKTREE_IS_PRIMARY`          | A remove target is the primary worktree.                     |
| `WORKTREE_DIRTY`               | Uncommitted or untracked changes and no `--force`.           |
| `REMOVE_FAILED`                | Removal failed outside a more specific case.                 |
| `BRANCH_DELETE_FAILED`         | Worktree removed, branch deletion failed unexpectedly.       |
