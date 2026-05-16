export type CopyErrorCode =
  | 'COPY_SOURCE_NOT_FOUND'
  | 'COPY_TARGET_CONFLICT'
  | 'COPY_SYMLINK_CYCLE'
  | 'COPY_FAILED';

export class CopyError extends Error {
  readonly code: CopyErrorCode;
  readonly hint?: string;

  constructor(
    code: CopyErrorCode,
    message: string,
    options?: { hint?: string; cause?: unknown },
  ) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'CopyError';
    this.code = code;
    this.hint = options?.hint;
  }
}
