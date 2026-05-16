# Agent Instructions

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
