# `worktree.yaml` configuration schema

The CLI loads `worktree.yaml` from the canonical repository root, falling back to `worktree.yml`. If neither exists, every section uses its default.

Unknown keys are errors. Strings documented as paths may be absolute or relative.

`wt init` writes a starting file at the repository root: every section commented out, with a worked example of each. `src/config/template.ts` holds it and must move with this document.

## Canonical shape

```yaml
git:
  remote: origin
  baseBranch: origin/main

location:
  root: ../repo-worktrees

branch:
  prefix: jonny/

copy:
  - from:
      - .env
      - .env.example
    to: .env
    optional: true
    overwrite: false
    exclude:
      - cache/**

setup:
  - name: install
    run: pnpm install
    optional: false
    cwd: apps/web
    env:
      NODE_ENV: development
  - name: build
    command: pnpm
    args: [build]
    optional: false
```

Top-level fields:

- `git.remote`: optional non-empty remote name.
- `git.baseBranch`: optional non-empty base ref.
- `location.root`: optional worktree root. The default is a sibling directory named `<repo>-worktrees`.
- `branch.prefix`: static prefix added to branch names only, never directory names. The default is an empty string.
- `copy`: ordered copy entries. The default is `[]`.
- `setup`: ordered setup entries. The default is `[]`.

A canonical copy entry has:

- `from`: one or more source paths, tried in order.
- `to`: required target path.
- `optional`: whether a missing source is allowed; default `false`.
- `overwrite`: whether an existing target may be replaced; default `false`.
- `exclude`: glob patterns omitted while copying; default `[]`.

A canonical setup entry uses exactly one execution form:

- shell form: required `run` string; or
- argv form: required `command` string and `args` string array, defaulting to `[]`.

Both forms accept optional `name`, `cwd`, and string-to-string `env`, plus `optional`, which defaults to `false`.

## Shorthand and normalisation

Copy string shorthand:

```yaml
copy:
  - .env.example
```

normalises to:

```yaml
copy:
  - from: [.env.example]
    to: .env.example
    optional: false
    overwrite: false
    exclude: []
```

For object entries, a single `from` string normalises to a one-item array. `from` must not be empty.

Setup string shorthand:

```yaml
setup:
  - pnpm install
```

normalises to:

```yaml
setup:
  - run: pnpm install
    optional: false
```

Omitted sections normalise to empty/default objects. A setup entry cannot combine `run` with `command` or `args`.

## Relative path resolution

- `location.root` resolves from the canonical repository root.
- `copy.from` resolves from the source worktree root used by the command.
- `copy.to` resolves from the target worktree root.
- setup `cwd` resolves from the target worktree root.
- Absolute paths remain absolute.
