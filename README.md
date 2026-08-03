# wt worktree CLI spike

## Requirements

- **Node >= 20** (`engines.node`). Verified on v24.
- **git** on `PATH` — every command shells out to it.
- **pnpm 11.1.1** (`packageManager`). If `pnpm` is missing, `corepack enable pnpm` installs the shim.
  Plain `corepack pnpm ...` is not enough: `pnpm test` shells out to a nested `pnpm run build`,
  which fails with `sh: 1: pnpm: not found` unless a real `pnpm` is on `PATH`.
- A POSIX shell for string-form `setup:` steps (they run via `spawn(..., { shell: true })`).

No native or compiled dependencies; the runtime dependencies are `yaml` and
`@inquirer/prompts` (the latter loaded only on the interactive `wt remove` path).
Windows-only branches in the source are case-insensitivity guards behind
`process.platform === 'win32'`.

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
wt init             # write a commented worktree.yaml at the repo root
wt c my new worktree
wt create my new worktree --no-setup
wt setup
wt list
wt ls
wt remove            # interactive: tick worktrees, decide each branch, review the plan, confirm
wt remove my-worktree other-worktree
wt remove .          # remove the worktree you are standing in
wt remove my-worktree --dry-run --json
```

## Removing worktrees

`wt remove` takes away a worktree and deletes the branch it held, in one act. With no
arguments in a terminal it runs four steps: a multi-select picker with nothing pre-ticked,
a second checkbox listing the branch verdict reached for each selected worktree that holds
one, the plan for exactly what will happen, and `y` to commit. Named targets (a name as
`wt list` reports it, or a path) are fully scriptable and honour `--json`.

The rules:

- The primary worktree is never removable.
- A worktree with uncommitted changes is refused unless you pass `--force`.
- The branch is deleted only when it is provably merged into its base ref. A branch that
  landed by squash or rebase is _not_ provably merged; the worktree is still removed and
  the branch is kept, reported, and exits `0`. Pass `--force-branch` when you are certain,
  or `--keep-branch` to always keep it.
- The interactive branch step is pre-ticked to those verdicts — including whatever
  `--force-branch` or `--keep-branch` set them to — so Enter changes nothing. Ticking or
  unticking a branch overrides the verdict for that branch alone, and the plan printed
  next reflects the override.
- `--force` and `--force-branch` are separate on purpose: one flag never bins both
  unsaved files and unreachable commits.
- Registrations whose directory was deleted by hand show up in `wt list` (and the picker)
  as missing, and removing them clears the leftover registration.

## Config

`wt init` writes `worktree.yaml` at the repo root — wherever in the repo you run it — with
every section commented out and a worked example of each, so nothing changes until you
uncomment something. It refuses to clobber an existing config unless you pass `--force`,
and `--force` rewrites the file that is already there, so a repo holding `worktree.yml`
does not end up with a `worktree.yaml` shadowing it.

```sh
wt init
```

Config is read from the repo root and nowhere else, and is optional throughout: `create`,
`list`, and `remove` all work in a repo that has never heard of this tool. A filled-in file
looks like:

```yaml
git:
  remote: origin # default: origin, else the only remote
  baseBranch: origin/main # default: that remote's HEAD

location:
  root: ../my-repo-worktrees # default: a sibling <repo>-worktrees

branch:
  prefix: jonny/ # branch names only; directory names never get it

copy: # from the worktree you ran create in, into the new one
  - .env.example # shorthand: same path either side
  - from: # first source that exists wins
      - .env
      - .env.local
    to: .env
    optional: true # tolerate every source being absent
  - from: config/local # directories copy recursively
    to: config/local
    overwrite: true # default refuses to replace an existing target
    exclude:
      - '*.tmp'
      - cache/**

setup: # run in the new worktree, in order; re-runnable with `wt setup`
  - pnpm install # shorthand: run through a shell
  - name: generate # shell form: pipes, &&, redirection all work
    run: pnpm run codegen && pnpm run build
  - name: migrate # argv form: no shell, so no quoting
    command: pnpm
    args: [prisma, migrate, dev]
  - name: install web deps
    run: pnpm install
    cwd: apps/web # resolves from the new worktree
    env:
      NODE_ENV: development
    optional: true # may fail without failing the run
```

Unknown keys are errors, so a typo fails loudly rather than being ignored.

## JSON / wrapper contract

`wt create ... --json` returns a stable `createdPath` field for shell wrappers.
`wt remove <target> ... --json` returns `returnPath` — the repo root — so a wrapper can move
a shell standing in a worktree that no longer exists somewhere that does.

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
through, and parses JSON on create and on remove with named targets. A bare `wt remove`
passes through with inherited stdio — capturing stdout is exactly what would stop the
interactive picker from drawing.
