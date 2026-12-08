#!/usr/bin/env python3
"""Pass CSV from stdin to stdout unchanged and write the number of data records to a file.

A line break ends a record only when it is outside quotes; in Postgres CSV a quote inside a
quoted field is doubled, so "outside quotes" is simply "an even number of quote characters so
far". The first record is the header and is not counted.

Usage: csvcount.py COUNT_FILE
"""
import sys


def main() -> int:
    count_file = sys.argv[1]
    out = sys.stdout.buffer
    records = 0
    open_quote = 0
    for line in sys.stdin.buffer:
        out.write(line)
        open_quote ^= line.count(b'"') & 1
        if not open_quote:
            records += 1
    out.flush()
    if open_quote:
        sys.stderr.write("csvcount: input ended inside a quoted field (truncated export?)\n")
        return 1
    with open(count_file, "w", encoding="ascii") as fh:
        fh.write(f"{max(records - 1, 0)}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
