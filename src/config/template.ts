/**
 * The file `wt init` writes. Every section is commented out, so a freshly
 * initialised repo behaves exactly as it did with no config at all — the file
 * is documentation you edit, not behaviour you inherit. Uncommenting a block
 * must leave valid YAML, so the examples carry real indentation behind `# `.
 *
 * Keep in sync with docs/agents/config-schema.md.
 */
export const WORKTREE_CONFIG_TEMPLATE = `# worktree.yaml — configuration for the wt worktree CLI.
#
# Read from the repository root only, and committed, so the whole team shares it.
# Every section below is optional and shown with its default; uncomment what you
# need. Unknown keys are errors, so a typo fails loudly rather than silently.

# --- git -------------------------------------------------------------------
# Which remote to fetch from, and which ref new branches start at.
# Defaults: 'origin' if it exists, otherwise the only remote; and that remote's
# HEAD. Set these when the repo has several remotes, or when you branch off
# something other than the default branch.
#
# git:
#   remote: origin
#   baseBranch: origin/main

# --- location --------------------------------------------------------------
# Where linked worktrees are created. Relative paths resolve from the repo root.
# Default: a sibling directory named <repo>-worktrees.
#
# location:
#   root: ../my-repo-worktrees

# --- branch ----------------------------------------------------------------
# A static prefix added to branch names only — directory names are unaffected.
# With the prefix below, \`wt create login form\` makes the branch
# jonny/login-form in the directory login-form. Default: no prefix.
#
# branch:
#   prefix: jonny/

# --- copy ------------------------------------------------------------------
# Files carried from the worktree you run \`wt create\` in into the new one:
# the untracked things a checkout needs but Git does not hold, such as secrets.
# Sources resolve from the source worktree, targets from the new worktree.
# Default: nothing is copied.
#
# copy:
#   # String shorthand: copy this path to the same path.
#   - .env.example
#
#   # First source that exists wins, so a personal .env beats the template.
#   # optional: true tolerates every source being absent.
#   - from:
#       - .env
#       - .env.example
#     to: .env
#     optional: true
#
#   # Directories copy recursively. overwrite: true replaces an existing target
#   # (the default refuses). exclude drops paths matching a glob, matched
#   # against the path relative to the copied directory: '*' stops at a '/',
#   # '**' crosses one.
#   - from: config/local
#     to: config/local
#     overwrite: true
#     exclude:
#       - "*.tmp"
#       - cache/**

# --- setup -----------------------------------------------------------------
# Commands run in the new worktree after the copy step, in order. Re-runnable
# at any time with \`wt setup\`. A step that fails aborts the rest unless it is
# marked optional. Default: nothing is run.
#
# setup:
#   # String shorthand: run this through a shell.
#   - pnpm install
#
#   # Shell form, named so failures point at the right step. Shell syntax —
#   # pipes, &&, redirection — works here.
#   - name: generate
#     run: pnpm run codegen && pnpm run build
#
#   # Argv form: no shell, so arguments need no quoting. Prefer it for
#   # anything taking user-shaped input.
#   - name: migrate
#     command: pnpm
#     args: [prisma, migrate, dev]
#
#   # cwd resolves from the new worktree; env adds to the inherited environment;
#   # optional: true lets the step fail without failing the run.
#   - name: install web deps
#     run: pnpm install
#     cwd: apps/web
#     env:
#       NODE_ENV: development
#     optional: true
`;
