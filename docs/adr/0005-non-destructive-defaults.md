# Every default is non-destructive, and partial failures keep the worktree

The tool bootstraps working directories that hold uncommitted local files such as `.env`, so every default is chosen to never lose or clobber work: copies do not overwrite an existing destination, a colliding branch or path fails rather than reusing what is there, and the tool never fetches unless `--fetch` is passed. Overwriting and fetching are opt-in, per copy entry or per invocation.

Symlinked copy sources are dereferenced by default, so the new worktree gets its own file rather than a link back into the source worktree.

## Consequences

The most surprising case is deliberate: when the worktree is created but copy or setup then fails, the worktree stays on disk. The command reports partial success, exits non-zero, and still prints the path — rolling back would delete a directory the user may already have work in, and a half-configured worktree they can finish by hand beats one silently removed.
