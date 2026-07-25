# In `--json` mode, stdout carries only JSON and logs go to stderr

The shell wrapper ([0001](0001-shell-wrapper-for-auto-cd.md)) parses stdout to find `createdPath`, so a single stray progress line — including output from user-configured setup steps — would corrupt the parse and break auto-`cd`. In `--json` mode stdout therefore holds exactly one machine-readable object and every human-readable message is redirected to stderr, including on success.

Errors use the same discipline: a failure still prints a well-formed `{ ok: false, code, message, hint }` object on stdout rather than bare text.

## Consequences

Users piping `wt --json` to `jq` see progress output on their terminal and cannot silence it with `2>/dev/null` without also losing error detail. That is the accepted cost of a stdout stream that never lies.
