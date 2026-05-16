# wt worktree CLI spike

## Quick start

```sh
pnpm install
pnpm build
pnpm exec wt --help
```

## Common flows

```sh
wt my new worktree
wt create my new worktree --no-setup
wt setup
wt list
wt ls
```

## Config

Put `worktree.yaml` at the repo root. Create it manually, for example:

```sh
cat > worktree.yaml <<'YAML'
git:
  remote: origin
  baseBranch: origin/main

location:
  root: ../my-repo-worktrees

branch:
  prefix: ""

copy:
  - .env.example
  - from:
      - .env
      - .env.local
    to: .env
    optional: true

setup:
  - pnpm install
  - name: build
    command: pnpm
    args: [build]
YAML
```

Shorthand is allowed too:

```yaml
copy:
  - .env.example
setup:
  - pnpm install
```

## JSON / wrapper contract

`wt create ... --json` returns a stable `createdPath` field for shell wrappers.

Source a wrapper from `examples/wrappers/` to make `wt ...` auto-`cd` after create, while keeping `help`, `list`, and `setup` output unchanged.
