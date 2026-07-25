# Auto-`cd` happens in a thin shell wrapper, not the CLI

A child process cannot change its parent shell's working directory, so `wt` alone can never leave the user inside the worktree it just created. The `worktree` command is therefore a thin zsh/bash/PowerShell function that runs `wt … --json`, reads `createdPath`, and `cd`s there itself; `wt` stays a plain portable Node binary that only prints where it went.

`create` and `remove` are the only commands with a destination. `create` reports `createdPath`; `remove` reports `returnPath`, the repo root, so a shell standing in a worktree that no longer exists is moved somewhere that does. `returnPath` is a separate field rather than a reuse of `createdPath` because nothing was created and the older field is already frozen in users' rc files.

The wrapper intercepts `remove` only when targets are named. Reading the JSON requires capturing stdout and passing `--json`, which is precisely what makes the interactive picker impossible to draw, so a bare `wt remove` must pass through with inherited stdio instead. Nothing is lost: the picker cannot select the current worktree, so the interactive path never has a destination to move to.

## Considered Options

- **No auto-`cd`** — the honest option, but the daily flow is "make a worktree and start working in it", and making every user paste a `cd` defeats the point of the tool.
- **`eval $(wt …)`** — avoids shipping a wrapper, but makes the CLI emit shell code, which is unportable across the three target shells and hostile to anyone who runs the command without `eval`.
- **Implement the whole tool in shell** — gets `cd` for free, at the cost of cross-platform support, which is a hard requirement.

## Consequences

The wrapper is a published interface living in users' shell rc files, so `createdPath`, `returnPath`, and the JSON envelope are effectively frozen once distributed — see [0002](0002-json-on-stdout-logs-on-stderr.md). A branch prefix must never leak into the folder path, or the wrapper would `cd` somewhere the user did not name.

`wt remove .` under the wrapper moves the user; the same removal chosen from the picker cannot happen at all. That asymmetry is deliberate — explicitly naming the worktree you are standing in is intent that a keystroke in a list is not.
