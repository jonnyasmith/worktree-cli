# The branch verdict is a default the user overrides per branch, not a proof the tool improves

A branch that landed by squash merge is not provably merged (ADR 0008), so `remove` retains it and the user is left to delete it by hand — routinely, since squash merging is the normal way work lands here. Rather than widen the proof, the interactive removal workflow shows the branch verdict for every worktree being removed and lets the user override it one branch at a time, in either direction: delete a branch the tool retained, or keep a branch the tool would have deleted. The person running the command already knows whether the work landed; the tool does not and cannot cheaply learn.

Smarter merge detection is therefore a deliberate non-goal: no content-equivalence trick that replays the branch tree onto the merge base, no `git fetch --prune` to read an upstream marked `[gone]`, no forge lookup through `gh`. Each of those buys probability where the workflow now has an answer, and the last two add a network dependency, an auth failure mode, and a GitHub-shaped concept to a forge-agnostic tool.

## Considered Options

Baking the override into the picker's plan directly was rejected: overrides are input to `planRemoveWorktrees`, carried per target on the request, so the plan stays derived and never edited and ADR 0009's rule holds — every rule about what happens to a branch is exercisable through a constructed request with no terminal attached.

## Consequences

The interactive path can express a per-branch decision that no combination of command-line flags can; `--force-branch` and `--keep-branch` stay invocation-wide. That asymmetry is accepted rather than closed with per-branch flag syntax, which nobody has needed yet.

Overrides are recorded in the result, so a branch deleted against the verdict is distinguishable in JSON from one deleted because it was proven merged — a destructive command's audit trail should say who decided.
