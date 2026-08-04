# wt — a worktree CLI

`wt` makes Git worktrees a one-line operation for a single repository. `wt create my new
feature` picks the directory, creates the branch off your base ref, copies the untracked
files a fresh checkout needs (`.env`, local config), and runs your setup steps. `wt remove`
takes the worktree away again and deletes the branch it held — but only when that branch is
provably merged.

Behaviour is driven by an optional `worktree.yaml` at the repo root. Without one, `create`,
`list`, `setup`, and `remove` all still work.

## Requirements

- **Node >= 20**
- **git** on `PATH` — every command shells out to it
- **pnpm 11.1.1** for working on the tool itself (`corepack enable pnpm` if missing)
- A POSIX shell for string-form `setup:` steps

Runtime dependencies are `yaml` and `@inquirer/prompts` (the latter only on the interactive
`wt remove` path). Nothing native or compiled.

## Install

```sh
pnpm install
pnpm build
pnpm exec wt --help
```

To get `wt` and `worktree` on your `PATH`, link the package globally:

```sh
pnpm setup && exec $SHELL   # once, so $PNPM_HOME/bin exists and is on PATH
pnpm link --global .        # the trailing "." is required on pnpm 11
```

The shims point straight at `dist/cli.js`, so `pnpm build` updates the installed CLI with
no reinstall. Two things to clean up afterwards:

```sh
# 1. pnpm writes a self-reference into the repo. None of it is needed.
git checkout -- package.json pnpm-lock.yaml && rm -f pnpm-workspace.yaml

# 2. pnpm exposes this package's devDependency bins, which then shadow
#    project-local toolchains everywhere ($PNPM_HOME/bin is *prepended* to PATH).
(cd "$PNPM_HOME/bin" && rm -f acorn eslint prettier tsc tsserver yaml)
```

Uninstall by deleting the shims — `pnpm uninstall --global wt-worktree-cli` does not work,
because a linked package is not tracked as a global package:

```sh
rm -f "$PNPM_HOME/bin/wt" "$PNPM_HOME/bin/worktree"
```

## Commands

```sh
wt init                        # write a commented worktree.yaml at the repo root
wt create my new worktree      # alias: wt c
wt setup                       # alias: wt s — re-run copy + setup here
wt list                        # alias: wt ls
wt remove                      # interactive picker
wt remove my-worktree .        # named targets, or "." for the one you are in
```

Global options: `--repo <path>` to target another repository, `--json` for machine-readable
output, `--help`.

| Command  | Options                                                                             |
| -------- | ----------------------------------------------------------------------------------- |
| `init`   | `--force`                                                                           |
| `create` | `--base <ref>` `--remote <name>` `--fetch` `--no-setup` `--auto-suffix` `--dry-run` |
| `remove` | `--force` `--force-branch` `--keep-branch` `--dry-run`                              |

`create` takes a free-text label and slugifies it: `wt create my new worktree` yields the
directory `my-new-worktree` and the branch `my-new-worktree` (plus any configured branch
prefix). `--auto-suffix` appends `-1`, `-2`, … instead of failing when that name is taken.

### Removing worktrees

`wt remove` removes a worktree and deletes the branch it held, in one act. With no arguments
in a terminal it runs four steps: a multi-select picker with nothing pre-ticked, a checkbox
listing the branch verdict reached for each selected worktree, the plan for exactly what will
happen, and `y` to commit. Named targets are fully scriptable and honour `--json`.

- The primary worktree is never removable.
- A worktree with uncommitted changes is refused unless you pass `--force`.
- The branch is deleted only when it is provably merged into its base ref. A branch that
  landed by squash or rebase is _not_ provably merged; the worktree is still removed, the
  branch is kept and reported, and the command exits `0`. Pass `--force-branch` when you are
  certain, or `--keep-branch` to always keep it.
- The interactive branch step is pre-ticked to those verdicts, so Enter changes nothing.
  Ticking or unticking overrides the verdict for that branch alone, and the plan reflects it.
- `--force` and `--force-branch` are separate on purpose: one flag never bins both unsaved
  files and unreachable commits.
- Registrations whose directory was deleted by hand show up as missing; removing them clears
  the leftover registration.

## Configuration

`wt init` writes `worktree.yaml` at the repo root — wherever in the repo you run it — with
every section commented out and a worked example of each, so nothing changes until you
uncomment something. It refuses to clobber an existing config unless you pass `--force`, and
`--force` rewrites the file that is already there, so a repo holding `worktree.yml` does not
end up with a `worktree.yaml` shadowing it.

Config is read from the repo root and nowhere else. A filled-in file looks like:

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

Unknown keys are errors, so a typo fails loudly rather than being ignored. Full schema:
[docs/agents/config-schema.md](docs/agents/config-schema.md).

## Shell wrapper for auto-`cd`

A bare `wt create` cannot change your shell's directory — only the shell can do that. Source a
wrapper from [`examples/wrappers/`](examples/wrappers/) (`bash.sh`, `zsh.sh`,
`powershell.ps1`) to make `wt create ...` auto-`cd` after a successful create, and `wt remove`
return you to the repo root when it removes the worktree you were standing in.

For zsh, add this to `~/.zshrc` _after_ the `pnpm` block that `pnpm setup` wrote:

```zsh
# wt worktree CLI: auto-cd after a successful create
[ -f ~/dev/worktree-cli/examples/wrappers/zsh.sh ] && source ~/dev/worktree-cli/examples/wrappers/zsh.sh
```

The `[ -f ]` guard keeps the shell from erroring if the checkout moves. Adjust the path to
your clone.

The wrapper defines `wt` as a shell function, so `whence -w wt` reports `function` while
`whence -p wt` still resolves the shim. It passes `--help`, `list`, `ls`, and `setup` straight
through, and parses JSON on create and on remove with named targets. A bare `wt remove` passes
through with inherited stdio — capturing stdout is exactly what would stop the interactive
picker from drawing.

## JSON output

`--json` writes exactly one JSON object to stdout; human-readable diagnostics go to stderr.
`wt create --json` returns a stable `createdPath`; `wt remove <target> --json` returns
`returnPath` (the repo root) plus one outcome per target. Envelopes, error codes, and exit
codes: [docs/agents/output-contract.md](docs/agents/output-contract.md).

## Development

```sh
pnpm build       # tsc -> dist/
pnpm test        # builds, then runs the node:test suite
pnpm typecheck
pnpm lint
pnpm format
pnpm verify      # format:check + typecheck + lint + test — the gate before handing off
```

Source lives in `src/`, split by concern: `commands/` (argument parsing and result shaping),
`worktree/` (plan and execute), `git/`, `config/`, `copy/`, `setup/`, `output/`. Tests are in
`test/`, one file per command or module.

Design decisions are recorded as ADRs in [docs/adr/](docs/adr/); the shared vocabulary the
code and docs use is in [docs/agents/domain.md](docs/agents/domain.md). Issues are tracked in
GitHub Issues.
