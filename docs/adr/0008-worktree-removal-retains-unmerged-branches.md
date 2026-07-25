# Removing a worktree deletes its branch only when the branch is provably merged

`remove` takes away a worktree and deletes the branch checked out in it, because `create` makes the pair as one act and leaving branches behind is the clutter the command exists to clear. When the branch is not provably merged into its base ref, the worktree is still removed and the branch is retained: the removal reports the retention and exits `0` rather than failing.

The judgement is unavoidably conservative. A branch merged by squash — the default on GitHub — is not an ancestor of its base, so `git branch -d` refuses it, `git merge-base --is-ancestor` denies it, and `git cherry` only recognises it when the branch held a single commit. Signals that would settle it exist only off the machine or off the clock: the upstream marked `[gone]` after the forge deletes the merged remote branch needs a fetch with `--prune`, and even a true merge commit reads as unmerged while the local base ref predates the merge. `remove` touches no network, so false "unmerged" verdicts are normal, not exceptional.

## Considered Options

Failing the whole removal on an unmerged branch was rejected precisely because those verdicts are usually wrong: a command that fails routinely teaches the user to pass `--force-branch` by reflex, and a reflexive force flag on the destructive command is how someone loses work. Retention makes the failure mode cheap — a branch costs nothing to keep, and the interactive workflow offers a branch override per branch (ADR 0010) for the case the tool cannot prove.

## Consequences

`delete` does not fully deliver "clean up the branches too" in squash-merge repositories on the non-interactive path, so retained branches accumulate for anyone naming targets on the command line. This is visible rather than silent: retained branches are named at the moment of removal, `--force-branch` covers the whole invocation, and `git branch -D` remains one command away.

Removing the worktree is never downgraded, only the branch deletion is. Uncommitted changes sit on the other side of that line — they exist nowhere but the working directory, so a dirty worktree is a hard refusal overridden by `--force`, kept separate from `--force-branch` so that one flag never bins both unsaved files and unreachable commits.
