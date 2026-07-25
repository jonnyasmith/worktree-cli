# wt worktree CLI spike

## Requirements

- **Node >= 20** (`engines.node`). Verified on v24.
- **git** on `PATH` — every command shells out to it.
- **pnpm 11.1.1** (`packageManager`). If `pnpm` is missing, `corepack enable pnpm` installs the shim.
  Plain `corepack pnpm ...` is not enough: `pnpm test` shells out to a nested `pnpm run build`,
  which fails with `sh: 1: pnpm: not found` unless a real `pnpm` is on `PATH`.
- A POSIX shell for string-form `setup:` steps (they run via `spawn(..., { shell: true })`).

No native or compiled dependencies; the only runtime dependency is `yaml`. Windows-only
branches in the source are case-insensitivity guards behind `process.platform === 'win32'`.

## Quick start

```sh
pnpm install
pnpm build
pnpm exec wt --help
```

## Install globally

Run `pnpm setup` first, or the link fails with
`The configured global bin directory ... is not in PATH`. It appends `PNPM_HOME` and a `PATH`
guard to your shell rc, so restart the shell before continuing:

```sh
pnpm setup
exec $SHELL
```

Then, from the repo:

```sh
pnpm install && pnpm build
pnpm link --global .        # the trailing "." is required on pnpm 11
```

This installs `wt` and `worktree` as shims pointing straight at `dist/cli.js`, so
`pnpm build` updates the installed CLI with no reinstall.

Two side effects of `pnpm link --global .` worth cleaning up:

1. It writes a self-reference into the repo — `"wt-worktree-cli": "link:"` in
   `package.json`, a matching `overrides` block in a new `pnpm-workspace.yaml`, and a
   lockfile entry. None of it is needed; revert it:

   ```sh
   git checkout -- package.json pnpm-lock.yaml && rm -f pnpm-workspace.yaml
   ```

   The shims are `cmd-shim`s resolved independently of the manifest, so `wt` keeps working.

2. It exposes this package's devDependency bins (`tsc`, `tsserver`, `eslint`, `prettier`,
   `acorn`, `yaml`) in `$PNPM_HOME/bin`. Because `pnpm setup` _prepends_ that directory to
   `PATH`, they shadow project-local toolchains everywhere else. Delete them:

   ```sh
   (cd "$PNPM_HOME/bin" && rm -f acorn eslint prettier tsc tsserver yaml)
   ```

To uninstall, delete the shims. `pnpm uninstall --global wt-worktree-cli` does **not** work —
a linked package is not tracked as a global package, and `pnpm list --global` reports
`No global packages found`:

```sh
rm -f "$PNPM_HOME/bin/wt" "$PNPM_HOME/bin/worktree"
```

## Common flows

```sh
wt c my new worktree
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

A bare `wt create` cannot change your shell's directory — only the shell can do that. Source a
wrapper from `examples/wrappers/` (`bash.sh`, `zsh.sh`, `powershell.ps1`) to make `wt create ...`
and `wt c ...` auto-`cd` after a successful create, while keeping `help`, `list`, and `setup`
output unchanged.

For zsh, add this to `~/.zshrc` _after_ the `pnpm` block that `pnpm setup` wrote:

```zsh
# wt worktree CLI: auto-cd after a successful create
[ -f ~/dev/worktree-cli/examples/wrappers/zsh.sh ] && source ~/dev/worktree-cli/examples/wrappers/zsh.sh
```

The `[ -f ]` guard keeps the shell from erroring if the checkout moves — worth having if the
rc file is shared across machines. Adjust the path to your clone.

The wrapper defines `wt` as a shell function, so `whence -w wt` reports `function` while
`whence -p wt` still resolves the shim. It passes `--help`, `list`, `ls`, and `setup` straight
through, and only parses JSON on create.
