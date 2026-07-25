# Removing a worktree deletes its branch only when the branch is provably merged

`remove` takes away a worktree and deletes the branch checked out in it, because `create` makes the pair as one act and leaving branches behind is the clutter the command exists to clear. When the branch is not provably merged into its base ref, the worktree is still removed and the branch is retained: the removal reports the retention and exits `0` rather than failing.

The judgement is unavoidably conservative. A branch merged by squash — the default on GitHub — is not an ancestor of its base, so `git branch -d` refuses it, `git merge-base --is-ancestor` denies it, and `git cherry` only recognises it when the branch held a single commit. The signal that would settle it, an upstream marked `[gone]` after a prune, does not exist here because ADR 0006 sets no upstream on branches `create` makes. False "unmerged" verdicts are therefore normal, not exceptional.

## Considered Options

Failing the whole removal on an unmerged branch was rejected precisely because those verdicts are usually wrong: a command that fails routinely teaches the user to pass `--force-branch` by reflex, and a reflexive force flag on the destructive command is how someone loses work. Retention makes the failure mode cheap — a branch costs nothing to keep, and `git branch -D` remains one command away.

## Consequences

`delete` does not fully deliver "clean up the branches too" in squash-merge repositories, so retained branches accumulate. This is visible rather than silent: retained branches are named at the moment of removal and can be force-deleted deliberately.

Removing the worktree is never downgraded, only the branch deletion is. Uncommitted changes sit on the other side of that line — they exist nowhere but the working directory, so a dirty worktree is a hard refusal overridden by `--force`, kept separate from `--force-branch` so that one flag never bins both unsaved files and unreachable commits.
