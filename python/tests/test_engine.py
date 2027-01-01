from array import array

import pytest

from peaksort.data import Rng, generate, is_distribution
from peaksort.engine import COLUMNS, columns, prepare
from peaksort.sorts import is_algorithm, sort
from peaksort.tracker import TICK, Tracker


class Recorder:
  """A host whose clock moves one millisecond per question."""

  def __init__(self, wanted: bool) -> None:
    self.wanted = wanted
    self.time = 0.0
    self.frames: list[tuple[int, int, int]] = []

  def start(self) -> None:
    self.time = 0.0

  def due(self) -> bool:
    return self.wanted

  def frame(self, columns: "array[int]", comparisons: int, writes: int) -> None:
    self.frames.append((len(columns), comparisons, writes))

  def elapsed(self) -> float:
    self.time += 1.0
    return self.time


def test_snapshots_come_every_tick_when_wanted() -> None:
  host = Recorder(wanted=True)
  job = prepare("insertion", 1000, "reversed", 1)
  comparisons, writes, *_ = job.run(host, 0)
  ticks = int(comparisons + writes) // TICK
  assert len(host.frames) == ticks + 1 > 1


def test_no_snapshots_unless_wanted() -> None:
  host = Recorder(wanted=False)
  prepare("insertion", 1000, "reversed", 1).run(host, 0)
  assert len(host.frames) == 1


def test_measuring_repeats_until_the_budget_is_used() -> None:
  outcome = prepare("quick", 10, "random", 1).run(Recorder(wanted=False), 4)
  assert outcome[2:4] == [1.0, 4]


def test_a_job_hands_out_copies() -> None:
  job = prepare("quick", 5, "reversed", 1)
  assert job.values() == array("I", [5, 4, 3, 2, 1])
  assert job.columns() == array("I", [value for value in (5, 4, 3, 2, 1) for _ in range(3)])
  job.run(Recorder(wanted=False), 0)
  assert job.input == [5, 4, 3, 2, 1]


def test_columns_look_at_evenly_spaced_values_only() -> None:
  values = [0] * (COLUMNS * 100)
  # The second value of the first column is not looked at, the seventh is.
  values[1] = 9
  assert columns(values)[1] == 0
  values[6] = 9
  assert columns(values)[1] == 9


def test_columns_summarise_large_inputs() -> None:
  result = columns(list(range(10_000)))
  assert len(result) == 3 * COLUMNS
  assert (result[0], result[-2]) == (0, 9999)


@pytest.mark.parametrize("name", ["", "Quick"])
def test_unknown_names_are_refused(name: str) -> None:
  assert not is_algorithm(name)
  assert not is_distribution(name)
  with pytest.raises(ValueError, match="algorithm"):
    prepare(name, 1, "random", 1)
  with pytest.raises(ValueError, match="distribution"):
    prepare("quick", 1, name, 1)


def test_nothing_to_shuffle_is_fine() -> None:
  assert generate(0, "nearly", 1) == []
  assert Rng(-1).draw() == Rng(0xFFFF_FFFF).draw()


def test_a_tracker_ticks_on_every_kind_of_step(monkeypatch: pytest.MonkeyPatch) -> None:
  monkeypatch.setattr("peaksort.tracker.TICK", 1)
  seen: list[tuple[int, int]] = []
  tracker = Tracker([2, 1], lambda _, comparisons, writes: seen.append((comparisons, writes)))
  tracker.less_at(0, 1)
  tracker.write(0, 1)
  tracker.store([0], 0, 1, 0)
  assert seen == [(1, 0), (1, 1), (1, 2)]
  quiet = Tracker([1])
  quiet.less_at(0, 0)
  quiet.write(0, 1)
  assert (quiet.comparisons, quiet.writes) == (1, 1)


def test_the_builtin_sort_bypasses_the_tracker() -> None:
  tracker = Tracker([2, 1])
  sort("builtin", tracker, 1)
  assert tracker.values == [2, 1]


def test_rounds_sort_back_to_back_and_report_between_them() -> None:
  host = Recorder(wanted=True)
  comparisons, _, _, runs, ok = prepare("quick", 64, "random", 1).run(host, 0, 2**30, 3)
  assert (runs, ok) == (3, 1)
  # Once after each sort, the last one with the final picture.
  assert len(host.frames) == 3
  assert host.frames[-1][1] == comparisons
