"""A sort the visitor typed in. It runs as it is, but reaches the array only through `Array`,
so that its work is counted and drawn like that of every other algorithm.
"""

import traceback
from collections.abc import Callable
from typing import Final

from peaksort.tracker import EVENT, Tracker

# The file name user code is compiled under, to find its lines in a traceback.
NAME: Final = "<your sort>"
# Step mode keeps every operation: a loop that never ends would fill the memory.
EVENT_LIMIT: Final = 1_500_000
LARGEST: Final = 2**32 - 1


class Array:
  """What `sort(a)` gets: read and write by position, compare and swap."""

  __slots__ = ("_tracker",)

  def __init__(self, tracker: Tracker) -> None:
    self._tracker = tracker

  def __len__(self) -> int:
    return len(self._tracker.values)

  def _check(self, index: int) -> None:
    trace = self._tracker.trace
    if trace is not None and len(trace) >= EVENT * EVENT_LIMIT:
      raise RuntimeError("too many steps to record: does the sort ever finish?")
    # Negative positions work on lists, but have no place in the picture.
    if not 0 <= index < len(self._tracker.values):
      raise IndexError(f"position {index} is outside the array")

  def __getitem__(self, index: int) -> int:
    self._check(index)
    return self._tracker.values[index]

  def __setitem__(self, index: int, value: int) -> None:
    self._check(index)
    if not 0 <= value <= LARGEST:
      raise ValueError(f"{value} is not a value the array can hold")
    self._tracker.write(index, int(value))

  def less(self, i: int, j: int) -> bool:
    """Whether the value at `i` belongs before the value at `j`, in the chosen order."""
    self._check(i)
    self._check(j)
    return self._tracker.less_at(i, j)

  def swap(self, i: int, j: int) -> None:
    self._check(i)
    self._check(j)
    self._tracker.swap(i, j)


UserSort = Callable[[Tracker], None]


def _explain(error: BaseException) -> ValueError:
  """One line that names the place in the visitor's code."""
  if isinstance(error, SyntaxError) and error.filename == NAME:
    return ValueError(f"line {error.lineno}: SyntaxError: {error.msg}")
  lines = [
    frame.lineno for frame in traceback.extract_tb(error.__traceback__) if frame.filename == NAME
  ]
  place = f"line {lines[-1]}: " if lines else ""
  return ValueError(f"{place}{type(error).__name__}: {error}")


def compile_sort(source: str) -> UserSort:
  """Runs the code once and hands back its `sort`, wrapped so that its errors read well."""
  namespace: dict[str, object] = {"__name__": "own"}
  try:
    exec(compile(source, NAME, "exec"), namespace)
  # Even `raise SystemExit` must not end the worker.
  except BaseException as error:
    raise _explain(error) from None
  found = namespace.get("sort")
  if not callable(found):
    raise ValueError("the code has to define a function called sort(a)")

  def run(tracker: Tracker) -> None:
    try:
      found(Array(tracker))
    except BaseException as error:
      raise _explain(error) from None

  return run
