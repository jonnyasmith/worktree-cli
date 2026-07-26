/**
 * Lay rows out as two-space-separated columns, each padded to the widest
 * cell in its column.
 *
 * Widths are computed per call, so every block aligns against itself and
 * never against another block it cannot see. The final cell of a row is
 * never padded, and an empty one is trimmed away, so no line ever carries
 * trailing whitespace.
 */
export function formatColumns(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows) {
    for (let index = 0; index < row.length; index += 1) {
      const cell = row[index] ?? '';
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    }
  }

  return rows.map((row) =>
    row
      .map((cell, index) =>
        index === row.length - 1 ? cell : cell.padEnd(widths[index] ?? 0, ' '),
      )
      .join('  ')
      .trimEnd(),
  );
}
