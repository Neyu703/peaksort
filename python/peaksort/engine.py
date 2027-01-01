"""Timed runs and traces. The interface matches the Wasm `Job` of the Rust side."""

from array import array
from dataclasses import dataclass
from typing import Final, Literal, Protocol

from peaksort.data import Distribution, generate, is_distribution
from peaksort.own import UserSort, compile_sort
from peaksort.sorts import Algorithm, is_algorithm, sort
from peaksort.tracker import Tracker

# Step mode records every operation, which only fits small inputs.
TRACE_LIMIT: Final = 1024
# Width of a snapshot: more columns than a phone or a laptop lane can show are wasted.
COLUMNS: Final = 4096
# Values looked at per column: looking at every one of a million made each picture slow.
SAMPLES: Final = 16


class Host(Protocol):
  """The browser's side of a run: it owns the clock and shows the snapshots."""

  def start(self) -> None: ...

  def due(self) -> bool:
    """Whether a snapshot is wanted. Answering yes stops the clock until `frame` returns."""
    ...

  def frame(self, columns: "array[int]", comparisons: int, writes: int) -> None: ...

  def elapsed(self) -> float:
    """Milliseconds of sorting since `start`."""
    ...


def columns(values: list[int]) -> "array[int]":
  """Smallest, largest (both of evenly spaced values) and a sample value of each of at most `COLUMNS` equal slices, flattened."""
  length = len(values)
  if length <= COLUMNS:
    # Every value is its own slice: no need to look for the smallest of one.
    result = array("I", bytes(12 * length))
    whole = array("I", values)
    result[0::3] = whole
    result[1::3] = whole
    result[2::3] = whole
    return result
  count = COLUMNS
  result = array("I")
  for column in range(count):
    start, end = column * length // count, (column + 1) * length // count
    part = values[start : end : max(1, (end - start) // SAMPLES)]
    result.append(min(part))
    result.append(max(part))
    result.append(values[start + (end - start) // 2])
  return result


@dataclass(frozen=True, slots=True)
class Job:
  """One prepared input, so that the data exists before either side starts its clock."""

  algorithm: Algorithm | Literal["own"]
  seed: int
  descending: bool
  input: list[int]
  # The visitor's sort, compiled, when the algorithm is their own.
  own: UserSort | None = None

  def _sort(self, tracker: Tracker) -> None:
    tracker.descending = self.descending
    if self.algorithm == "own":
      assert self.own is not None
      self.own(tracker)
    else:
      sort(self.algorithm, tracker, self.seed)

  def values(self) -> "array[int]":
    return array("I", self.input)

  def columns(self) -> "array[int]":
    return columns(self.input)

  def run(self, host: Host, budget: float, tick: int = 0, rounds: int = 0) -> list[float]:
    """Sorts fresh copies until `budget` milliseconds have passed, at least once.

    With `rounds` it sorts exactly that often instead, back to back, and offers a snapshot between
    two sorts: sorts started one by one after a pause are measured slower than they are.

    Returns `[comparisons, writes, elapsed, runs, sorted]`, with counts of -1 for the built-in sort.
    """

    def observe(values: list[int], comparisons: int, writes: int) -> None:
      if host.due():
        host.frame(columns(values), comparisons, writes)

    comparisons, writes, runs = -1, -1, 0
    host.start()
    while True:
      values = self.input.copy()
      if self.algorithm == "builtin":
        values.sort(reverse=self.descending)
      else:
        tracker = Tracker(values, observe, tick)
        self._sort(tracker)
        comparisons, writes = tracker.comparisons, tracker.writes
      runs += 1
      elapsed = host.elapsed()
      if runs >= rounds if rounds else elapsed >= budget:
        break
      if rounds and host.due():
        host.frame(columns(values), max(comparisons, 0), max(writes, 0))
    host.frame(columns(values), max(comparisons, 0), max(writes, 0))
    # Stalin sort leaves zeros where it removed values: only what is left has to be in order.
    kept = [v for v in values if v] if self.algorithm == "stalin" else values
    ordered = kept == sorted(kept, reverse=self.descending)
    # A visitor's sort could also make values up: the same ones have to come out.
    if self.algorithm == "own":
      ordered = values == sorted(self.input, reverse=self.descending)
    return [comparisons, writes, elapsed / runs, runs, int(ordered)]

  def trace(self) -> "array[int]":
    """Every operation of one run as events."""
    if len(self.input) > TRACE_LIMIT or self.algorithm == "builtin":
      raise ValueError("this input cannot be traced")
    tracker = Tracker(self.input.copy())
    tracker.trace = []
    self._sort(tracker)
    return array("i", tracker.trace)


def prepare(
  algorithm: str,
  length: int,
  distribution: str,
  seed: int,
  descending: bool = False,
  source: str = "",
) -> Job:
  name: Algorithm | Literal["own"]
  if algorithm == "own":
    name = "own"
  elif is_algorithm(algorithm):
    name = algorithm
  else:
    raise ValueError("unknown algorithm")
  if not is_distribution(distribution):
    raise ValueError("unknown distribution")
  checked: Distribution = distribution
  own = compile_sort(source) if name == "own" else None
  return Job(name, seed, descending, generate(length, checked, seed), own)
