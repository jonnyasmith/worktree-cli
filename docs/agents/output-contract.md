# CLI output contract

`--json` writes exactly one JSON object to stdout. Human-readable diagnostics go to stderr. Success exits `0`; errors exit non-zero.

Aliases are normalised before dispatch, so result `command` values are always canonical: `create`, `setup`, or `list`.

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
      "path": "/abs/repo"
    }
  ]
}
```

Each worktree has `type` equal to `primary` or `linked`. `current` identifies the worktree containing the command's working directory; `primary` identifies Git's primary worktree.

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

An unknown verb returns `UNKNOWN_COMMAND`, lists the valid verbs in `message`, and reconstructs the likely `wt create ...` invocation in `hint`. It creates nothing and cannot trigger wrapper auto-`cd` because `command` is absent.

## Error codes

| Code                           | Meaning                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| `UNKNOWN_COMMAND`              | The first positional is not a verb or documented alias.      |
| `USAGE_ERROR`                  | A recognised command's arguments are invalid.                |
| `CONFIG_PARSE_ERROR`           | `worktree.yaml` or `worktree.yml` is not valid YAML.         |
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
