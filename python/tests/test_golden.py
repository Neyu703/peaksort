"""The same table the Rust tests write: equal data, counts and traces mean equal work."""

import struct
from array import array
from collections.abc import Iterable
from pathlib import Path

import pytest

from peaksort.engine import TRACE_LIMIT, prepare
from peaksort.sorts import ALGORITHMS
from peaksort.tracker import EVENT

GOLDEN = Path(__file__).parents[2] / "golden" / "golden.tsv"


class Quiet:
  def start(self) -> None:
    pass

  def due(self) -> bool:
    return False

  def frame(self, columns: "array[int]", comparisons: int, writes: int) -> None:
    pass

  def elapsed(self) -> float:
    return 0.0


def digest(values: Iterable[int]) -> str:
  result = 0xCBF2_9CE4_8422_2325
  for value in values:
    for byte in struct.pack("<I", value & 0xFFFF_FFFF):
      result = ((result ^ byte) * 0x0100_0000_01B3) & 0xFFFF_FFFF_FFFF_FFFF
  return f"{result:016x}"


ROWS = [line.split("\t") for line in GOLDEN.read_text(encoding="utf-8").splitlines()[1:]]


def test_table_covers_every_algorithm() -> None:
  assert {row[0] for row in ROWS} == set(ALGORITHMS)


@pytest.mark.parametrize("row", ROWS, ids=lambda row: "-".join(row[:5]))
def test_row_matches_rust(row: list[str]) -> None:
  algorithm, distribution, length, seed, descending, data, comparisons, writes, traced, trace = row
  job = prepare(algorithm, int(length), distribution, int(seed), descending == "1")
  assert digest(job.input) == data
  outcome = job.run(Quiet(), 0)
  assert outcome[:2] == [int(comparisons), int(writes)]
  assert outcome[4] == 1
  if algorithm == "builtin" or int(length) > TRACE_LIMIT:
    with pytest.raises(ValueError):
      job.trace()
    assert traced == "-1"
  elif traced != "-1":
    events = job.trace()
    assert len(events) // EVENT == int(traced)
    assert digest(v for i, v in enumerate(events) if i % EVENT != 1) == trace
