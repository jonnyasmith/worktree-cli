import { formatColumns } from './columns.js';

/**
 * Which tense a block of removal lines speaks in. A plan promises, a dry run
 * supposes, and a report records; nothing else about the lines differs.
 */
export type LineTense = 'will' | 'would' | 'did';

/**
 * The state a removal line describes, whether it is still a promise or
 * already a fact. Plans and outcomes carry this same shape under different
 * field names, so each caller narrows to it before rendering.
 */
export type RemoveLineState = {
  /** The word this line leads with, e.g. `remove`, `removed`, `blocked`. */
  verb: string;
  name: string;
  branch: string | null;
  /** Whether the worktree goes, or went. */
  removed: boolean;
  /** Whether the branch goes with it. */
  branchDeleted: boolean;
  /** Why the branch stays, when it stays. */
  branchCode?: string;
  branchOverridden: boolean;
  /** Why a worktree is not going, or did not go. */
  detail?: string;
};

function branchNote(line: RemoveLineState, tense: LineTense): string {
  if (line.branch === null) {
    return 'detached; no branch to delete';
  }
  if (!line.removed) {
    return `branch '${line.branch}' untouched`;
  }
  if (line.branchDeleted) {
    const deleted =
      tense === 'will'
        ? 'will be deleted'
        : tense === 'would'
          ? 'would be deleted'
          : 'deleted';

    return `branch '${line.branch}' ${deleted}${
      line.branchOverridden ? ' (your override)' : ''
    }`;
  }

  const kept =
    tense === 'will'
      ? 'will be kept'
      : tense === 'would'
        ? 'would be kept'
        : 'kept';

  return `branch '${line.branch}' ${kept} (${line.branchCode})`;
}

/**
 * Render one block of removal lines as aligned columns: verb, worktree,
 * branch note. A plan and the report of that plan share this grammar so a
 * reader can diff what was promised against what happened; only the tense,
 * and the verbs the caller chose, tell them apart.
 */
export function formatRemoveLines(
  lines: readonly RemoveLineState[],
  tense: LineTense,
): string[] {
  return formatColumns(
    lines.map((line) => [
      line.verb,
      line.name,
      `${branchNote(line, tense)}${line.detail === undefined ? '' : ` — ${line.detail}`}`,
    ]),
  );
}
