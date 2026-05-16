export class WorktreeError extends Error {
  readonly code: string;
  readonly hint?: string;
  readonly worktreePath?: string;

  constructor(
    code: string,
    message: string,
    options?: { hint?: string; worktreePath?: string; cause?: unknown },
  ) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'WorktreeError';
    this.code = code;
    this.hint = options?.hint;
    this.worktreePath = options?.worktreePath;
  }
}
