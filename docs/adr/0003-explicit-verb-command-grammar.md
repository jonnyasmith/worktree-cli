# An explicit verb begins every command

Every invocation uses the grammar `wt <verb> [args]`. The recognised verbs are `create` (`c`), `setup` (`s`), and `list` (`ls`). A first positional that is not a recognised verb or alias is an error; the CLI never falls through to `create`.

Everything after `create` or `c` remains label input, so multi-word labels work unquoted and words that may become future verbs have no special meaning inside a label.

Aliases are added only after usage proves them worthwhile. Adding a verb or alias is non-breaking because it gives meaning only to an invocation that previously failed. Removing or repurposing either is breaking.

## Consequences

Callers pay the small cost of an explicit verb, usually the single-letter `c`, in exchange for stable command meaning. New verbs such as `init`, `open`, or `remove` can be added without changing an invocation that previously created a worktree.

Destructive verbs never receive a single-letter alias. The destructive verb is `remove`, mirroring `git worktree remove`, and it takes no alias at all: not `d`, so that one keystroke never separates creating a worktree from destroying one, and not `rm`, which would borrow the muscle memory of a shell command that takes paths and asks nothing.

The parser and shell wrappers must use the same verb and alias set. Unknown verbs must remain non-destructive, return a machine-readable `UNKNOWN_COMMAND` error under `--json`, and omit the result `command` field.
