export type ConfigErrorCode =
  | 'CONFIG_PARSE_ERROR'
  | 'CONFIG_UNKNOWN_KEY'
  | 'CONFIG_INVALID_VALUE';

export class ConfigError extends Error {
  readonly code: ConfigErrorCode;
  readonly filePath?: string;
  readonly path?: string;

  constructor(
    code: ConfigErrorCode,
    message: string,
    options?: { filePath?: string; path?: string; cause?: unknown },
  ) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'ConfigError';
    this.code = code;
    this.filePath = options?.filePath;
    this.path = options?.path;
  }
}
