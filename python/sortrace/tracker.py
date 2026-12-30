"""The only way the algorithms touch the data: every comparison and every write is counted here."""

from collections.abc import Callable
from typing import Final

# Counted operations between two calls of the observer, the same as in Rust.
TICK: Final = 100_000

# Kinds of trace events, three numbers each.
COMPARE: Final = 0
WRITE: Final = 1
SCRATCH: Final = 2

Observer = Callable[[list[int], int, int], None]


def silent(values: list[int], comparisons: int, writes: int) -> None:
  """Observes nothing."""


class Tracker:
  __slots__ = ("_countdown", "_observer", "comparisons", "trace", "values", "writes")

  def __init__(self, values: list[int], observer: Observer = silent) -> None:
    self.values = values
    self.comparisons = 0
    self.writes = 0
    self.trace: list[int] | None = None
    self._observer = observer
    self._countdown = TICK

  def less(self, x: int, y: int, i: int, j: int) -> bool:
    """Whether `x < y`. `i` and `j` only say which positions to highlight."""
    self.comparisons += 1
    if self.trace is not None:
      self.trace.extend((COMPARE, i, j))
    self._countdown -= 1
    if not self._countdown:
      self._tick()
    return x < y

  def less_at(self, i: int, j: int) -> bool:
    """Whether the value at `i` is smaller than the value at `j`."""
    values = self.values
    return self.less(values[i], values[j], i, j)

  def write(self, index: int, value: int) -> None:
    self.values[index] = value
    self.writes += 1
    if self.trace is not None:
      self.trace.extend((WRITE, index, value))
    self._countdown -= 1
    if not self._countdown:
      self._tick()

  def swap(self, i: int, j: int) -> None:
    if i != j:
      values = self.values
      first, second = values[i], values[j]
      self.write(i, second)
      self.write(j, first)

  def store(self, buffer: list[int], index: int, value: int, at: int) -> None:
    """A write into a helper buffer of the algorithm, highlighted at position `at`."""
    buffer[index] = value
    self.writes += 1
    if self.trace is not None:
      self.trace.extend((SCRATCH, at, 0))
    self._countdown -= 1
    if not self._countdown:
      self._tick()

  def _tick(self) -> None:
    self._countdown = TICK
    self._observer(self.values, self.comparisons, self.writes)
