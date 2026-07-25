# Configuration is repo-local only, with no global config and no state file

All repo-specific behaviour comes from `worktree.yaml` at the repo root, discovered there and nowhere else. There is no global user config and no metadata or state file outside Git: everything the tool needs is either committed alongside the repo or derivable from Git itself.

Config is optional throughout — `create` and `list` must work in a repo that has never heard of this tool.

## Considered Options

- **Global user config merged with repo config** — rejected because the merge immediately demands precedence rules, and because bootstrap instructions that live in the repo work for the whole team, while a user's home directory helps only that user.
- **A state file tracking created worktrees** — rejected because Git already knows what worktrees exist; a parallel record would be a second source of truth that can drift.

## Consequences

Per-user preferences (a personal branch prefix, a preferred worktree location) have nowhere to live except a committed file shared with everyone. Adding global config later means designing the precedence rules this decision avoided.
