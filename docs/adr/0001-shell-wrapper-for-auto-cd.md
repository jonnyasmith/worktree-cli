# Auto-`cd` happens in a thin shell wrapper, not the CLI

A child process cannot change its parent shell's working directory, so `wt` alone can never leave the user inside the worktree it just created. The `worktree` command is therefore a thin zsh/bash/PowerShell function that runs `wt … --json`, reads `createdPath`, and `cd`s there itself; `wt` stays a plain portable Node binary that only prints where it went.

Only `create` auto-`cd`s — the other commands have no destination to move to.

## Considered Options

- **No auto-`cd`** — the honest option, but the daily flow is "make a worktree and start working in it", and making every user paste a `cd` defeats the point of the tool.
- **`eval $(wt …)`** — avoids shipping a wrapper, but makes the CLI emit shell code, which is unportable across the three target shells and hostile to anyone who runs the command without `eval`.
- **Implement the whole tool in shell** — gets `cd` for free, at the cost of cross-platform support, which is a hard requirement.

## Consequences

The wrapper is a published interface living in users' shell rc files, so `createdPath` and the JSON envelope are effectively frozen once distributed — see [0002](0002-json-on-stdout-logs-on-stderr.md). A branch prefix must never leak into the folder path, or the wrapper would `cd` somewhere the user did not name.
