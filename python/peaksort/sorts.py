"""The algorithms, written out by hand. They mirror `rust/src/sorts.rs` line by line:
a change there needs the same change here, and `golden/golden.tsv` checks that it was made.
"""

from collections.abc import Callable
from typing import Final, Literal, TypeGuard, get_args

from peaksort.data import Rng
from peaksort.tracker import PIVOT, RANGE, SELECT, SORTED, Tracker

Algorithm = Literal[
  "bubble",
  "cocktail",
  "insertion",
  "selection",
  "gnome",
  "shell",
  "comb",
  "merge",
  "quick",
  "heap",
  "counting",
  "radix",
  "bogo",
  "builtin",
]
ALGORITHMS: Final[tuple[Algorithm, ...]] = get_args(Algorithm)


def is_algorithm(name: str) -> TypeGuard[Algorithm]:
  return name in ALGORITHMS


def _bubble(t: Tracker) -> None:
  for end in range(len(t.values) - 1, 0, -1):
    t.mark(RANGE, 0, end + 1)
    swapped = False
    for i in range(end):
      if t.less_at(i + 1, i):
        t.swap(i, i + 1)
        swapped = True
    if not swapped:
      break
    t.mark(SORTED, end, end + 1)


def _cocktail(t: Tracker) -> None:
  low = 0
  high = max(len(t.values) - 1, 0)
  while low < high:
    t.mark(RANGE, low, high + 1)
    last = low
    for i in range(low, high):
      if t.less_at(i + 1, i):
        t.swap(i, i + 1)
        last = i
    t.mark(SORTED, last + 1, high + 1)
    high = last
    if low >= high:
      break
    last = high
    for i in range(high - 1, low - 1, -1):
      if t.less_at(i + 1, i):
        t.swap(i, i + 1)
        last = i + 1
    t.mark(SORTED, low, last)
    low = last


def _gapped_insertion(t: Tracker, gap: int) -> None:
  values = t.values
  for i in range(gap, len(values)):
    t.mark(RANGE, 0, i + 1)
    t.mark(SELECT, i)
    key = values[i]
    j = i
    while j >= gap and t.less(key, values[j - gap], j, j - gap):
      t.write(j, values[j - gap])
      j -= gap
    if j != i:
      t.write(j, key)


def _insertion(t: Tracker) -> None:
  _gapped_insertion(t, 1)


def _selection(t: Tracker) -> None:
  length = len(t.values)
  for i in range(length - 1):
    smallest = i
    t.mark(SELECT, smallest)
    for j in range(i + 1, length):
      if t.less_at(j, smallest):
        smallest = j
        t.mark(SELECT, smallest)
    t.swap(i, smallest)
    t.mark(SORTED, i, i + 1)


def _gnome(t: Tracker) -> None:
  i = 1
  while i < len(t.values):
    if i > 0 and t.less_at(i, i - 1):
      t.swap(i, i - 1)
      i -= 1
    else:
      i += 1


def _shell(t: Tracker) -> None:
  gap = 1
  while gap < len(t.values) // 3:
    gap = 3 * gap + 1
  while gap > 0:
    _gapped_insertion(t, gap)
    gap //= 3


def _comb(t: Tracker) -> None:
  gap = len(t.values)
  swapped = True
  while gap > 1 or swapped:
    gap = max(gap * 10 // 13, 1)
    swapped = False
    for i in range(len(t.values) - gap):
      if t.less_at(i + gap, i):
        t.swap(i, i + gap)
        swapped = True


def _merge_range(t: Tracker, buffer: list[int], low: int, high: int) -> None:
  if high - low < 2:
    return
  middle = (low + high) // 2
  _merge_range(t, buffer, low, middle)
  _merge_range(t, buffer, middle, high)
  if not t.less_at(middle, middle - 1):
    return
  values = t.values
  t.mark(RANGE, low, high)
  # Only the left half needs a copy: the write position never overtakes the right half.
  for i in range(low, middle):
    t.store(buffer, i, values[i], i)
  left, right, target = low, middle, low
  while left < middle and right < high:
    if t.less(values[right], buffer[left], right, left):
      t.write(target, values[right])
      right += 1
    else:
      t.write(target, buffer[left])
      left += 1
    target += 1
  while left < middle:
    t.write(target, buffer[left])
    left += 1
    target += 1


def _merge(t: Tracker) -> None:
  _merge_range(t, [0] * len(t.values), 0, len(t.values))


def _median(t: Tracker, a: int, b: int, c: int) -> int:
  """Index of the median of three positions."""
  if t.less_at(a, b):
    if t.less_at(b, c):
      return b
    return c if t.less_at(a, c) else a
  if t.less_at(a, c):
    return a
  return c if t.less_at(b, c) else b


def _quick_range(t: Tracker, low: int, high: int) -> None:
  """Three-way quicksort, so that many equal values do not make it quadratic."""
  values = t.values
  while high - low > 1:
    middle = _median(t, low, (low + high) // 2, high - 1)
    t.mark(RANGE, low, high)
    t.mark(PIVOT, middle)
    pivot = values[middle]
    smaller, i, larger = low, low, high
    while i < larger:
      value = values[i]
      if t.less(value, pivot, i, smaller):
        t.swap(smaller, i)
        smaller += 1
        i += 1
      elif t.less(pivot, value, i, larger - 1):
        larger -= 1
        t.swap(i, larger)
      else:
        i += 1
    t.mark(SORTED, smaller, larger)
    # Recurse into the smaller part only, which keeps the stack shallow.
    if smaller - low < high - larger:
      _quick_range(t, low, smaller)
      low = larger
    else:
      _quick_range(t, larger, high)
      high = smaller


def _quick(t: Tracker) -> None:
  _quick_range(t, 0, len(t.values))


def _sift(t: Tracker, root: int, end: int) -> None:
  while 2 * root + 1 < end:
    child = 2 * root + 1
    if child + 1 < end and t.less_at(child, child + 1):
      child += 1
    if not t.less_at(root, child):
      return
    t.swap(root, child)
    root = child


def _heap(t: Tracker) -> None:
  length = len(t.values)
  t.mark(RANGE, 0, length)
  for root in range(length // 2 - 1, -1, -1):
    _sift(t, root, length)
  for end in range(length - 1, 0, -1):
    t.swap(0, end)
    t.mark(SORTED, end, end + 1)
    t.mark(RANGE, 0, end)
    _sift(t, 0, end)


def _largest(t: Tracker) -> int:
  best = 0
  for i in range(1, len(t.values)):
    larger = t.less_at(i, best) if t.descending else t.less_at(best, i)
    if larger:
      best = i
      t.mark(SELECT, best)
  return t.values[best] if t.values else 0


def _counting(t: Tracker) -> None:
  values = t.values
  counts = [0] * (_largest(t) + 1)
  for value in values:
    counts[value] += 1
  target = 0
  for step in range(len(counts)):
    value = len(counts) - 1 - step if t.descending else step
    for _ in range(counts[value]):
      t.write(target, value)
      t.mark(SORTED, target, target + 1)
      target += 1


def _radix(t: Tracker) -> None:
  values = t.values
  top = _largest(t)
  buffer = [0] * len(values)
  # Descending order counts the digits from the other end.
  flip = 255 if t.descending else 0
  shift = 0
  while shift < 32 and top >> shift > 0:
    starts = [0] * 256
    for value in values:
      starts[((value >> shift) & 255) ^ flip] += 1
    total = 0
    for digit in range(256):
      count = starts[digit]
      starts[digit] = total
      total += count
    for i, value in enumerate(values):
      digit = ((value >> shift) & 255) ^ flip
      t.store(buffer, starts[digit], value, i)
      starts[digit] += 1
    for i, value in enumerate(buffer):
      t.write(i, value)
    shift += 8


def _is_sorted(t: Tracker) -> bool:
  for i in range(1, len(t.values)):
    if t.less_at(i, i - 1):
      return False
  return True


_SORTS: Final[dict[Algorithm, Callable[[Tracker], None]]] = {
  "bubble": _bubble,
  "cocktail": _cocktail,
  "insertion": _insertion,
  "selection": _selection,
  "gnome": _gnome,
  "shell": _shell,
  "comb": _comb,
  "merge": _merge,
  "quick": _quick,
  "heap": _heap,
  "counting": _counting,
  "radix": _radix,
}


def _bogo(t: Tracker, seed: int) -> None:
  """Shuffles until sorted. Seeded, so that both sides need the same number of attempts."""
  rng = Rng(seed ^ 0x5EED_B060)
  while not _is_sorted(t):
    for i in range(len(t.values) - 1, 0, -1):
      t.swap(i, rng.below(i + 1))


def sort(algorithm: Algorithm, t: Tracker, seed: int) -> None:
  """Sorts through the tracker. `builtin` bypasses it and is run by the engine instead."""
  if algorithm == "bogo":
    _bogo(t, seed)
  elif algorithm != "builtin":
    _SORTS[algorithm](t)
