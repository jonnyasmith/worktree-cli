export type GitErrorCode =
  | 'GIT_NOT_REPOSITORY'
  | 'GIT_COMMAND_FAILED'
  | 'REMOTE_NOT_FOUND'
  | 'REMOTE_AMBIGUOUS'
  | 'BASE_REF_NOT_FOUND';

export class GitError extends Error {
  readonly code: GitErrorCode;
  readonly repoRoot?: string;
  readonly hint?: string;

  constructor(
    code: GitErrorCode,
    message: string,
    options?: { repoRoot?: string; hint?: string; cause?: unknown },
  ) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'GitError';
    this.code = code;
    this.repoRoot = options?.repoRoot;
    this.hint = options?.hint;
  }
}
