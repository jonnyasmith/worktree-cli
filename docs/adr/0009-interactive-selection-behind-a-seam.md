# Interactive selection is a client of the commands, not a mode inside them

`wt remove` with no targets and an interactive stdin opens a multi-select of the worktrees eligible for removal; Enter prices the selection up as a plan and `y` commits it. That picker only produces a selection, which it hands to the same code path a named target uses, so removal logic is never reachable only through a terminal. With no TTY, or under `--json`, a missing target is a `USAGE_ERROR` — the picker can never write to stdout and cannot break the one-JSON-object contract of ADR 0002.

`@inquirer/prompts` draws it, loaded by dynamic `import()` on the interactive path so non-interactive runs never pay for it. Hand-rolling raw-mode rendering was rejected on the destructive command specifically: a redraw bug that misrepresents which row is ticked is a data-loss bug, and terminal resize, scroll windows, and SIGINT restoration are liability rather than craft here.

## Consequences

The repository takes on its second runtime dependency and its first with a transitive tree, against a standing preference for very few. The seam is the mitigation: the library sits behind selection, so swapping it or hand-rolling later touches no removal logic.

The picker is untestable in the existing harness, which drives the built CLI through `spawnSync` with no TTY. That is accepted because the seam leaves nothing behind the terminal worth testing — every rule about what may be removed, what happens to the branch, and how partial failures are reported is exercised through named targets.
