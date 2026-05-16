# Worktree CLI Spike Plan

Spec reference: `docs/worktree-cli/spec.md`

This plan splits the spike into 6 focused phases sized for AI implementation sessions: each phase owns one main contract surface, one test cluster, and a reviewable rollback boundary.

## Shared decisions

- Build a cross-platform Node CLI named `wt`.
- Use TypeScript and Node 20+.
- Optimize for the create/bootstrap flow first.
- Defer `delete`, `init`, `open`, global config, prompts, and extra metadata.
- Keep stdout stable in `--json` mode; send human logs to stderr.
- Use `pnpm verify` as the local preflight gate: Prettier check, typecheck, ESLint, then tests.
- Prefer temp-repo integration tests for Git behavior.

---

## Phase 1 — Repo bootstrap and CLI skeleton

### Goal

Create a runnable Node/TypeScript CLI foundation for `wt` with command parsing, output modes, and test tooling.

### Context

Later phases depend on a stable CLI entrypoint, package layout, and test harness. This phase should not implement real Git or config behavior beyond placeholders.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `package.json`
- `tsconfig.json`
- `src/cli.ts`
- `src/commands/*`
- `src/output/*`
- test runner config

### Proposed approach

- Initialize the repo as a Node package suitable for `npx` use.
- Add TypeScript build and dev scripts.
- Add a CLI entry with subcommands: `create`, `setup`, `list`.
- Support `ls` as an alias for `list`.
- Support smart create dispatch at the parser level, even if command handlers are stubbed.
- Add `--json` plumbing and a shared result/error output utility.
- Add a test runner and one smoke test per command path.

### Acceptance criteria

- `wt --help` works locally.
- `wt list`, `wt ls`, `wt setup`, and `wt create foo` reach distinct handlers.
- `wt my new worktree` dispatches to create mode.
- `--json` mode emits valid JSON for stubbed success/error responses.
- The project can run tests in CI/local without extra setup.

### Verify

- `pnpm verify` for full local checks, plus `pnpm test` or equivalent configured test command
- `node dist/cli.js --help` after build
- `node dist/cli.js my new worktree --json`

### Out of scope

- Real Git operations
- Real config parsing
- Copy/setup implementation

---

## Phase 2 — Config loading, validation, and normalization

### Goal

Implement strict `worktree.yaml` discovery, parsing, validation, and normalization into a typed internal config model.

### Context

The tool is config-driven. This is the highest-leverage place to remove ambiguity before Git mutations are introduced.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `src/config/*`
- test fixtures under `test/fixtures/config` or similar

### Proposed approach

- Discover `worktree.yaml` and `worktree.yml` at repo root only.
- Parse standard YAML only.
- Validate strictly and fail on unknown keys.
- Support shorthand forms for `copy` and `setup`.
- Normalize to a richer internal schema.
- Implement path resolution rules for `location.root`, `copy.from`, `copy.to`, and setup `cwd`.
- Ensure `copy.from` resolves from the resolved source worktree root, including when `--repo` is used.

### Acceptance criteria

- Config is optional; absence returns a valid default config object.
- `worktree.yaml` is preferred over `worktree.yml` when both exist.
- Unknown keys fail validation with a useful error.
- Shorthand config normalizes predictably.
- Relative path semantics match the spec exactly.

### Verify

- Run unit tests for valid and invalid config cases
- Add fixture-based tests for shorthand normalization and path resolution

### Out of scope

- Invoking Git
- Executing copy or setup steps

---

## Phase 3 — Git repo detection and `list`

### Goal

Implement read-only Git integration: repo detection, worktree discovery, remote/base helpers, and the `list` command.

### Context

This is the safest first real Git slice and establishes the repository/worktree model used by later phases.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `src/git/*`
- `src/commands/list.ts`
- temp repo integration tests

### Proposed approach

- Resolve current worktree root and canonical git common dir.
- Support `--repo <path>` override.
- Enumerate worktrees including the primary checkout.
- Mark current and primary worktrees clearly.
- Add human-readable and JSON list output.
- Implement remote selection and base-ref helper functions needed later by create.

### Acceptance criteria

- `wt list` and `wt ls` work from repo root, nested directories, and linked worktrees.
- `wt list --json` returns a parseable stable shape.
- Primary checkout is included and clearly marked.
- Remote selection precedence is implemented in reusable helpers.

### Verify

- Integration tests against temp repos with at least one linked worktree
- Manual check: run `wt list` from root and from a subdirectory

### Out of scope

- Creating branches/worktrees
- Copy/setup behavior

---

## Phase 4 — `create` happy path and validating dry-run

### Goal

Implement `create` without copy/setup execution: branch creation, worktree creation, collision checks, and `--dry-run`.

### Context

This is the core user value path. It should be usable and reviewable before file copying and setup commands are added.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `src/commands/create.ts`
- `src/git/*`
- `src/output/*`
- integration tests with temp repos

### Proposed approach

- Join trailing create args into one label.
- Slugify labels for default branch/folder names.
- Keep Phase 4 to the default label-driven branch/folder flow; do not add explicit branch/folder override flags or checkout modes.
- Resolve remote and base ref using agreed precedence.
- Support `--repo`, `--base`, `--remote`, `--fetch`, `--auto-suffix`, `--dry-run`.
- Compute default sibling worktree root and configurable overrides.
- Validate branch/path collisions and repo prerequisites.
- Create branch + worktree on the non-dry-run path.
- Emit stable JSON including `createdPath`.

### Acceptance criteria

- `wt my new worktree` creates a branch and worktree from the resolved base ref.
- `wt create my new worktree --dry-run` validates without changing Git state.
- Worktree root/path behavior matches the spec.
- Branch/path collisions fail clearly.
- JSON output includes `createdPath` for wrapper consumption.

### Verify

- Integration tests for create from repo root, nested dir, and existing linked worktree
- Tests for missing base ref with and without `--fetch`
- Manual smoke test: create a worktree and inspect branch/path

### Out of scope

- Config-driven copy behavior
- Setup command execution

---

## Phase 5 — Copy engine and `wt setup` copy phase

### Goal

Implement copy behavior and reuse it in both create and `wt setup`.

### Context

Copy semantics have many edge cases and should be isolated from process execution to keep failures understandable.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `src/copy/*`
- `src/commands/create.ts`
- `src/commands/setup.ts`
- integration tests with temp files/dirs

### Proposed approach

- Implement file and directory copy support.
- Support fallback `from` sources in order.
- Support exclude globs for directory copies.
- Default to non-overwriting destinations.
- Treat `optional: true` as suppressing missing-source errors only.
- Dereference symlinks by default.
- Add `wt setup` that reruns copy against the current worktree, whether primary or linked.

### Acceptance criteria

- Create copies configured files/directories before setup runs.
- `wt setup` reruns copy behavior against the current worktree only.
- Non-overwrite behavior is the default in both create and setup.
- Optional missing sources warn/skip; other copy failures still fail.
- Relative path behavior matches the spec.

### Verify

- Integration tests for file copy, directory copy, fallback source selection, excludes, optional missing source, overwrite behavior, and symlink dereference
- Manual smoke test with `.env` / `.env.example`

### Out of scope

- Running setup commands
- Wrapper integration

---

## Phase 6 — Setup execution, wrappers, and spike docs

### Goal

Implement setup step execution, complete `wt setup`, and provide shell wrapper examples and usage docs.

### Context

This phase completes the bootstrap workflow and locks down the wrapper contract needed for auto-`cd`.

### Relevant files or references

- `docs/worktree-cli/spec.md`
- `src/setup/*`
- `src/commands/create.ts`
- `src/commands/setup.ts`
- wrapper examples/scripts
- `README.md`

### Proposed approach

- Execute setup steps sequentially.
- Support string shell steps and structured `command` + `args` steps.
- Inherit parent env and apply per-step env overrides.
- Resolve per-step `cwd` from target worktree root.
- Honor optional setup steps by warning and continuing.
- Keep required-step failures fatal.
- Provide zsh, bash, and PowerShell wrapper examples that consume `--json` and `createdPath`.
- Document install/run flow for spike usage.

### Acceptance criteria

- Create runs setup automatically when configured unless `--no-setup` is used.
- `wt setup` reruns copy + setup successfully in the current worktree.
- Optional setup step failures warn and continue; required failures exit non-zero.
- Wrapper examples can auto-`cd` after create using `createdPath`.
- Basic usage is documented for a fresh reviewer/agent.

### Verify

- Integration tests for required vs optional setup failures, env overrides, and `cwd`
- Manual verification on at least one Unix shell wrapper and one PowerShell wrapper
- Manual smoke test of `worktree` wrapper auto-`cd`

### Out of scope

- `delete`
- `init`
- `open`
- prompts
- global config

---

## Suggested review gates

- After Phase 2: review config schema and normalization before mutating Git.
- After Phase 4: review core UX (`create`, `dry-run`, JSON contract) before adding copy/setup complexity.
- After Phase 6: decide whether the spike is sufficient or should proceed into a polished v1 with `delete` and `init`.
