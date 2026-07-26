# worktree CLI

A repo-scoped command line tool that creates, configures, and removes Git worktrees for a single repository.

## Language

### Grammar

**Verb**:
The word a user types first to say what they want done. It is always the first bare word of an invocation, and it may be typed in full or as an alias.
_Avoid_: Subcommand, action word

**Command**:
The canonical action a verb names, once any alias has been resolved to it. Every result reports the command, never the verb the user happened to type.
_Avoid_: Operation, task

**Alias**:
A shorter spelling of a verb that means exactly the command that verb means. A command may have no alias at all.
_Avoid_: Shortcut, abbreviation

### Worktrees

**Worktree**:
A checked-out working directory backed by the repository. Exactly one is primary; the rest are linked.
_Avoid_: Workspace, checkout, clone

**Primary worktree**:
The repository's original working directory, the one Git itself calls the main working tree. It is never a candidate for removal.
_Avoid_: Main worktree, root worktree

**Linked worktree**:
Any worktree other than the primary one. Only linked worktrees are ever removed by the tool.
_Avoid_: Secondary worktree, child worktree

**Current worktree**:
The worktree containing the working directory the command was invoked from. It may be the primary or a linked one.
_Avoid_: Active worktree, this worktree

**Worktree root**:
The directory that holds a repository's linked worktrees, by default a sibling directory named after the repo.
_Avoid_: Worktree home, worktrees folder

**Label**:
The free-text words a user names a new worktree with. The tool derives the directory name and branch name from it.
_Avoid_: Title, description

### Removal

**Remove**:
What happens to a worktree: its working directory goes, and Git's registration of it goes with it. Only linked worktrees are ever removed.
_Avoid_: Delete a worktree, drop, prune

**Delete**:
What happens to a branch. The `remove` verb removes a worktree and deletes the branch it held, so one invocation covers both acts.
_Avoid_: Remove a branch, kill

**Base ref**:
The commit-ish a worktree's branch was created from, such as `origin/main`. It is also the yardstick for judging whether that branch's work has landed.
_Avoid_: Parent branch, source branch, upstream

**Provably merged**:
A branch whose commits are demonstrably contained in its base ref. The judgement is deliberately conservative: a branch that landed by squash or rebase is not provably merged even though its work is upstream.
_Avoid_: Merged, stale, done

**Branch verdict**:
The tool's own judgement about what should happen to a selected worktree's branch, derived from whether the branch is provably merged. It is a default, not a decision.
_Avoid_: Branch status, recommendation

**Branch override**:
The user's replacement of a branch verdict, in either direction, made one branch at a time while working through a removal interactively.
_Avoid_: Force, exception, opt-out

**Retained branch**:
A branch left in place when its worktree was removed, either because it was not provably merged or because the user chose to keep it.
_Avoid_: Orphaned branch, leftover branch

**Plan**:
A description of what an invocation will do, decided before anything is changed. Every command forms one, and a destructive command shows it to the user before acting.
_Avoid_: Preview, dry run, diff

**Outcome**:
What actually became of one worktree once a plan was carried out — the resolved counterpart to the line the plan promised about it. A plan has one line per worktree; a run has one outcome per worktree.
_Avoid_: Result, status, report

**Selection**:
The set of worktrees a user has chosen to remove. It is only ever an intent; it becomes a plan before it becomes an outcome.
_Avoid_: Checked rows, marked worktrees

**Missing worktree**:
A worktree Git still has registered whose directory is no longer on disk. It is the one case where "no longer needed" is a fact rather than a judgement.
_Avoid_: Stale worktree, dead worktree, prunable
