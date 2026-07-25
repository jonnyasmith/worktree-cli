# An explicit verb begins every command

Every invocation uses the grammar `wt <verb> [args]`. The recognised verbs are `create` (`c`), `setup` (`s`), `list` (`ls`), and `remove` (no alias). A first positional that is not a recognised verb or alias is an error; the CLI never falls through to `create`.

Everything after `create` or `c` remains label input, so multi-word labels work unquoted and words that may become future verbs have no special meaning inside a label.

Aliases are added only after usage proves them worthwhile. Adding a verb or alias is non-breaking because it gives meaning only to an invocation that previously failed. Removing or repurposing either is breaking.

## Consequences

Callers pay the small cost of an explicit verb, usually the single-letter `c`, in exchange for stable command meaning. New verbs such as `init` or `open` can be added without changing an invocation that previously created a worktree.

Destructive verbs never receive a single-letter alias. The destructive verb is `remove`, mirroring `git worktree remove`, and it takes no alias at all: not `d`, so that one keystroke never separates creating a worktree from destroying one, and not `rm`, which would borrow the muscle memory of a shell command that takes paths and asks nothing.

`delete` is barred as a verb permanently. In this domain `delete` is what happens to a _branch_, and `remove` already deletes the branch it took the worktree from, so a `wt delete` would either duplicate `remove` or split one act across two commands. Leaving it unrecognised also keeps the safety test — a rejected invocation changes no worktrees — meaningful for the word users are likeliest to reach for.

The unknown-verb error hints the likely destructive intent rather than always reconstructing a create. `delete`, `del`, `rm`, and `d` hint `wt remove ...`; everything else still hints `wt create ...`. Guessing wrong on the destructive side is the only case where the hint could send a user the opposite way from what they meant, so it is the only case that gets a mapping — the error already lists every valid verb, which is the discovery path for an ordinary typo. Near-miss hints are printed, never executed, and they are not aliases: `wt rm` remains an error, and the mapping is not licence to promote one of these spellings to an alias later.

The parser and shell wrappers must use the same verb and alias set. Unknown verbs must remain non-destructive, return a machine-readable `UNKNOWN_COMMAND` error under `--json`, and omit the result `command` field.
