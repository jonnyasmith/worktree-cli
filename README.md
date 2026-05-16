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

Put `worktree.yaml` at the repo root. The spike supports repo-local config, copy entries, and setup steps.

## JSON / wrapper contract

`wt create ... --json` returns a stable `createdPath` field for shell wrappers.

Source a wrapper from `examples/wrappers/` to make `wt ...` auto-`cd` after create, while keeping `help`, `list`, and `setup` output unchanged.
