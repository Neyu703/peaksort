"""The visitor's own sort."""

from array import array

import pytest

from peaksort import own
from peaksort.engine import Job, prepare

BUBBLE = """
def sort(a):
    for end in range(len(a) - 1, 0, -1):
        for i in range(end):
            if a.less(i + 1, i):
                a.swap(i, i + 1)
"""


class Quiet:
  def start(self) -> None:
    pass

  def due(self) -> bool:
    return False

  def frame(self, columns: "array[int]", comparisons: int, writes: int) -> None:
    pass

  def elapsed(self) -> float:
    return 1.0


def job(source: str, descending: bool = False) -> Job:
  return prepare("own", 16, "random", 1, descending, source)


def test_sorts_and_counts_like_the_built_in_one() -> None:
  mine = job(BUBBLE).run(Quiet(), 0)
  theirs = prepare("bubble", 16, "random", 1).run(Quiet(), 0)
  # The built-in one stops early when nothing moved, the example does not.
  assert (mine[0], mine[1], mine[4]) == (120, theirs[1], 1)
  assert len(job(BUBBLE).trace()) > 0


def test_reads_and_writes_by_position() -> None:
  source = """
def sort(a):
    values = sorted((a[i] for i in range(len(a))), reverse=True)
    for i, value in enumerate(values):
        a[i] = value
"""
  comparisons, writes, _, _, ordered = job(source, descending=True).run(Quiet(), 0)
  assert (comparisons, writes, ordered) == (0, 16, 1)


def test_made_up_values_do_not_pass() -> None:
  result = job("def sort(a):\n    for i in range(len(a)):\n        a[i] = i").run(Quiet(), 0)
  assert result[4] == 0


@pytest.mark.parametrize(
  ("source", "message"),
  [
    ("def sort(a:", "line 1: SyntaxError"),
    ("x = 1", "function called sort"),
    ("nothing()", "line 1: NameError"),
    ("raise SystemExit", "line 1: SystemExit"),
  ],
)
def test_says_why_code_cannot_be_used(source: str, message: str) -> None:
  with pytest.raises(ValueError, match=message):
    job(source)


@pytest.mark.parametrize(
  ("line", "message"),
  [
    ("a[-1]", "line 2: IndexError: position -1"),
    ("a.swap(0, 16)", "position 16 is outside"),
    ("a.less(99, 0)", "position 99 is outside"),
    ("a[0] = -1", "-1 is not a value"),
    ("sort(a)", "line 2: RecursionError"),
    ("import sys; sys.exit()", "line 2: SystemExit"),
  ],
)
def test_says_where_a_run_went_wrong(line: str, message: str) -> None:
  with pytest.raises(ValueError, match=message):
    job(f"def sort(a):\n    {line}").run(Quiet(), 0)


def test_stops_recording_a_sort_that_never_ends(monkeypatch: pytest.MonkeyPatch) -> None:
  monkeypatch.setattr(own, "EVENT_LIMIT", 10)
  with pytest.raises(ValueError, match="ever finish"):
    job("def sort(a):\n    while True:\n        a.less(0, 1)").trace()
