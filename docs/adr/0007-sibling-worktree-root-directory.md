# Worktrees default to a sibling `<repo-name>-worktrees` directory

New worktrees are created under `<repo-parent>/<repo-name>-worktrees/<slug>`, a directory beside the repo rather than inside it, created automatically when missing. Nesting worktrees inside the repo would put them in the path of every tool that walks the working tree — Git status, file watchers, test globs, editor indexing — and require a gitignore entry in a repo that may not want one.

`location.root` overrides this per repo, resolved relative to the canonical repo root.

## Consequences

The tool writes outside the repo directory it was invoked from, which is unexpected for a repo-scoped command and means a repo cannot be relocated without stranding its worktrees.
