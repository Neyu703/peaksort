"""The only way the algorithms touch the data: every comparison and every write is counted here.
While tracing, each call also records the line it was made on, for the code view.
"""

import sys
from collections.abc import Callable
from typing import Final

# Counted operations between two calls of the observer, the same as in Rust.
TICK: Final = 100_000

# A trace event is `[kind, line, a, b, x, y]`.
EVENT: Final = 6

# Counted: these are the steps of step mode.
COMPARE: Final = 0
WRITE: Final = 1
SCRATCH: Final = 2
SWAP: Final = 3
# Marks only explain what is going on: they are not counted.
PIVOT: Final = 4
RANGE: Final = 5
SORTED: Final = 6
SELECT: Final = 7

Observer = Callable[[list[int], int, int], None]


def _caller_line() -> int:
  """The line that called the tracker. Only asked while tracing."""
  # The one dependable way to read it, which CPython marks as private.
  return sys._getframe(2).f_lineno  # pyright: ignore[reportPrivateUsage]


def silent(values: list[int], comparisons: int, writes: int) -> None:
  """Observes nothing."""


class Tracker:
  __slots__ = (
    "_countdown",
    "_interval",
    "_observer",
    "comparisons",
    "descending",
    "trace",
    "values",
    "writes",
  )

  def __init__(self, values: list[int], observer: Observer = silent, interval: int = 0) -> None:
    self.values = values
    self.descending = False
    self.comparisons = 0
    self.writes = 0
    self.trace: list[int] | None = None
    self._observer = observer
    # 0 means `TICK`; read here so that a test can change it.
    self._interval = interval or TICK
    self._countdown = self._interval

  def less(self, x: int, y: int, i: int, j: int) -> bool:
    """Whether `x` belongs before `y`. `i` and `j` only say which positions to highlight."""
    self.comparisons += 1
    if self.trace is not None:
      self.trace.extend((COMPARE, _caller_line(), i, j, x, y))
    self._countdown -= 1
    if self._countdown <= 0:
      self._tick()
    return y < x if self.descending else x < y

  def less_at(self, i: int, j: int) -> bool:
    """Whether the value at `i` belongs before the value at `j`."""
    values = self.values
    x, y = values[i], values[j]
    self.comparisons += 1
    if self.trace is not None:
      self.trace.extend((COMPARE, _caller_line(), i, j, x, y))
    self._countdown -= 1
    if self._countdown <= 0:
      self._tick()
    return y < x if self.descending else x < y

  def write(self, index: int, value: int) -> None:
    self.values[index] = value
    self.writes += 1
    if self.trace is not None:
      self.trace.extend((WRITE, _caller_line(), index, value, 0, 0))
    self._countdown -= 1
    if self._countdown <= 0:
      self._tick()

  def swap(self, i: int, j: int) -> None:
    """Two writes."""
    if i != j:
      values = self.values
      values[i], values[j] = values[j], values[i]
      self.writes += 2
      if self.trace is not None:
        self.trace.extend((SWAP, _caller_line(), i, j, 0, 0))
      self._countdown -= 2
      if self._countdown <= 0:
        self._tick()

  def store(self, buffer: list[int], index: int, value: int, at: int) -> None:
    """A write into a helper buffer of the algorithm, highlighted at position `at`."""
    buffer[index] = value
    self.writes += 1
    if self.trace is not None:
      self.trace.extend((SCRATCH, _caller_line(), at, value, 0, 0))
    self._countdown -= 1
    if self._countdown <= 0:
      self._tick()

  def mark(self, kind: int, a: int, b: int = 0) -> None:
    if self.trace is not None:
      self.trace.extend((kind, _caller_line(), a, b, 0, 0))

  def _tick(self) -> None:
    self._countdown += self._interval
    self._observer(self.values, self.comparisons, self.writes)
