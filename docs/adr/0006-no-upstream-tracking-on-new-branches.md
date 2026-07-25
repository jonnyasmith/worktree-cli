# New branches are created without upstream tracking

`create` makes a local branch from the resolved base ref and deliberately does not set an upstream, even though the base is usually a remote ref such as `origin/main`. Inheriting tracking from the base would leave a fresh branch pointed at a shared branch, where a reflexive `git push` targets `main` rather than the new branch.

The user sets the upstream themselves on first push, which is where they will be thinking about where the work should land.

## Consequences

`git status` on a new worktree reports no upstream and shows no ahead/behind count until the first `git push -u`. That noise is accepted as the cost of never pushing to a shared branch by accident.
