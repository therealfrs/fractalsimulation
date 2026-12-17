#!/usr/bin/env python3
"""Update the number_spheres value in an MSTM input file."""

import argparse
from pathlib import Path
import re
import sys

NUMBER_SPHERES_PATTERN = re.compile(
    r"^([ \t]*number_spheres[ \t]*\r?\n)[ \t]*\d*[ \t]*(\r?\n|$)",
    re.MULTILINE,
)


def positive_int(value):
    """Parse a strictly positive integer CLI argument."""
    ivalue = int(value)
    if ivalue <= 0:
        raise argparse.ArgumentTypeError("num_spheres must be a positive integer")
    return ivalue


def update_number_spheres(filepath, num_spheres):
    """Update the number_spheres field in an MSTM input file in place.

    Preserves existing line endings (LF or CRLF) and raises ValueError if
    num_spheres is invalid or the 'number_spheres' key is missing.
    """
    if isinstance(num_spheres, bool) or not isinstance(num_spheres, int) or num_spheres <= 0:
        raise ValueError("num_spheres must be a positive integer")

    path = Path(filepath)
    with open(path, "r", encoding="utf-8", newline="") as f:
        content = f.read()

    if not NUMBER_SPHERES_PATTERN.search(content):
        raise ValueError(f"Could not find 'number_spheres' entry in '{path}'")

    updated = NUMBER_SPHERES_PATTERN.sub(
        lambda m: f"{m.group(1)}{num_spheres}{m.group(2)}",
        content,
        count=1,
    )

    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(updated)
    return updated


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Update the number_spheres parameter in an MSTM input file."
    )
    parser.add_argument("input_file", help="Path to MSTM input file (e.g. mstm.inp)")
    parser.add_argument(
        "num_spheres",
        type=positive_int,
        help="Positive integer sphere count to write",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    try:
        update_number_spheres(args.input_file, args.num_spheres)
    except (OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
