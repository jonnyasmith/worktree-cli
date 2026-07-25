# Solution Wide Instructions

## Routing — read only what the task needs, when it needs it

### This context

- Solution-wide vocabulary → docs/agents/domain.md
- System-wide decisions → docs/adr/
- CLI JSON envelopes and error codes → docs/agents/output-contract.md
- `worktree.yaml` schema and normalisation → docs/agents/config-schema.md
- Issue tracker (issues live in GitHub Issues, via the `gh` CLI) → docs/agents/issue-tracker.md
- Triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) → docs/agents/triage-labels.md

This repo uses **pnpm**.

## While working

Prefer **file-specific** checks when you change a small area:

- Format: `pnpm exec prettier --check <files>` or `pnpm exec prettier --write <files>`
- Lint: `pnpm exec eslint <files>`
- Type check: `pnpm run typecheck`
- Tests: run the smallest relevant test command first when possible

## Before finishing

Run the full verification gate:

- `pnpm verify`

That should be the final check before handing off changes.

## Notes

- Keep `--json` stdout machine-safe.
- Use `pnpm`, not `npm`.
- Do not add `package-lock.json`.
