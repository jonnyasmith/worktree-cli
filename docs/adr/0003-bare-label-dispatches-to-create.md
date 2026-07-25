# A bare `wt <label>` dispatches to `create`, joining unquoted arguments

Creating a worktree is overwhelmingly the most common action, so `wt my new worktree` is treated as `wt create my new worktree`, with trailing positional arguments joined into one label to spare the user quoting it. Any argument that is not a known subcommand starts a label.

## Consequences

The subcommand namespace and the label namespace are the same namespace. Every command added later — `delete`, `init`, and `open` are all deferred, not abandoned — permanently claims a word that users can no longer begin a label with, and doing so silently changes the meaning of a command that used to work. Adding subcommands is therefore a compatibility decision, not a routine feature.
