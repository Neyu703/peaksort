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
  "binary",
  "merge-up",
  "odd-even",
  "cycle",
  "pancake",
  "bucket",
  "dual-pivot",
  "intro",
  "tim",
  "radix-msd",
  "bitonic",
  "stooge",
  "stalin",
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


def _bogo(t: Tracker, seed: int) -> None:
  """Shuffles until sorted. Seeded, so that both sides need the same number of attempts."""
  rng = Rng(seed ^ 0x5EED_B060)
  while not _is_sorted(t):
    for i in range(len(t.values) - 1, 0, -1):
      t.swap(i, rng.below(i + 1))

def _binary_insertion(t: Tracker, low: int, start: int, high: int) -> None:
  values = t.values
  for i in range(max(start, low + 1), high):
    t.mark(RANGE, low, i + 1)
    t.mark(SELECT, i)
    key = values[i]
    left, right = low, i
    while left < right:
      middle = (left + right) // 2
      if t.less(key, values[middle], i, middle):
        right = middle
      else:
        left = middle + 1
    for j in range(i - 1, left - 1, -1):
      t.write(j + 1, values[j])
    if left != i:
      t.write(left, key)


def _merge_bottom_up(t: Tracker) -> None:
  length = len(t.values)
  buffer = [0] * length
  width = 1
  while width < length:
    for low in range(0, length - width, 2 * width):
      high = min(low + 2 * width, length)
      _join(t, buffer, low, low + width, high)
    width *= 2


def _join(t: Tracker, buffer: list[int], low: int, middle: int, high: int) -> None:
  """Merges two neighbouring sorted parts through the buffer."""
  if not t.less_at(middle, middle - 1):
    return
  values = t.values
  t.mark(RANGE, low, high)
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


def _odd_even(t: Tracker) -> None:
  swapped = True
  while swapped:
    swapped = False
    for start in (1, 0):
      for i in range(start, len(t.values) - 1, 2):
        if t.less_at(i + 1, i):
          t.swap(i, i + 1)
          swapped = True


def _rank(t: Tracker, value: int, start: int) -> int:
  """Where `value` belongs, counted from `start`."""
  position = start
  for i in range(start + 1, len(t.values)):
    if t.less(t.values[i], value, i, start):
      position += 1
  return position


def _place(t: Tracker, value: int, position: int) -> int:
  """Writes `value` behind any equals at `position` and returns what was there."""
  while t.values[position] == value:
    position += 1
  taken = t.values[position]
  t.write(position, value)
  return taken


def _cycle(t: Tracker) -> None:
  for start in range(len(t.values) - 1):
    t.mark(SELECT, start)
    value = t.values[start]
    position = _rank(t, value, start)
    if position == start:
      continue
    value = _place(t, value, position)
    while position != start:
      position = _rank(t, value, start)
      value = _place(t, value, position)
    t.mark(SORTED, start, start + 1)


def _flip(t: Tracker, low: int, high: int) -> None:
  while low < high:
    t.swap(low, high)
    low += 1
    high -= 1


def _pancake(t: Tracker) -> None:
  for end in range(len(t.values) - 1, 0, -1):
    t.mark(RANGE, 0, end + 1)
    last = 0
    for i in range(1, end + 1):
      if t.less_at(last, i):
        last = i
        t.mark(SELECT, last)
    if last != end:
      _flip(t, 0, last)
      _flip(t, 0, end)
    t.mark(SORTED, end, end + 1)


def _bucket(t: Tracker) -> None:
  values = t.values
  length = len(values)
  if length < 2:
    return
  top = _largest(t) + 1
  count = max(length // 8, 1)

  def slot(value: int) -> int:
    index = value * count // top
    return count - 1 - index if t.descending else index

  starts = [0] * (count + 1)
  for value in values:
    starts[slot(value) + 1] += 1
  for index in range(1, count + 1):
    starts[index] += starts[index - 1]
  ends = starts.copy()
  buffer = [0] * length
  for i, value in enumerate(values):
    index = slot(value)
    t.store(buffer, ends[index], value, i)
    ends[index] += 1
  for i, value in enumerate(buffer):
    t.write(i, value)
  for index in range(count):
    _binary_insertion(t, starts[index], starts[index], starts[index + 1])


def _dual_pivot(t: Tracker, low: int, high: int) -> None:
  if high - low < 2:
    return
  values = t.values
  t.mark(RANGE, low, high)
  last = high - 1
  if t.less_at(last, low):
    t.swap(low, last)
  small, large = values[low], values[last]
  t.mark(PIVOT, low)
  lower, i, upper = low + 1, low + 1, last
  while i < upper:
    value = values[i]
    if t.less(value, small, i, low):
      t.swap(i, lower)
      lower += 1
      i += 1
    elif t.less(large, value, i, last):
      upper -= 1
      t.swap(i, upper)
    else:
      i += 1
  lower -= 1
  t.swap(low, lower)
  t.swap(last, upper)
  t.mark(SORTED, lower, lower + 1)
  t.mark(SORTED, upper, upper + 1)
  _dual_pivot(t, low, lower)
  # With equal pivots everything between them is equal too.
  if t.less(small, large, lower, upper):
    _dual_pivot(t, lower + 1, upper)
  _dual_pivot(t, upper + 1, high)


def _heap_part(t: Tracker, low: int, high: int) -> None:
  """Heapsort of one part, for when quicksort goes too deep."""
  length = high - low
  for root in range(length // 2 - 1, -1, -1):
    _sift_part(t, low, root, length)
  for end in range(length - 1, 0, -1):
    t.swap(low, low + end)
    _sift_part(t, low, 0, end)


def _sift_part(t: Tracker, low: int, root: int, end: int) -> None:
  while 2 * root + 1 < end:
    child = 2 * root + 1
    if child + 1 < end and t.less_at(low + child, low + child + 1):
      child += 1
    if not t.less_at(low + root, low + child):
      return
    t.swap(low + root, low + child)
    root = child


def _intro(t: Tracker, low: int, high: int, depth: int) -> None:
  values = t.values
  if high - low > 16:
    t.mark(RANGE, low, high)
    if depth == 0:
      _heap_part(t, low, high)
      return
    depth -= 1
    middle = _median(t, low, (low + high) // 2, high - 1)
    t.swap(low, middle)
    t.mark(PIVOT, low)
    pivot = values[low]
    i, j = low, high
    while True:
      i += 1
      while i < high and t.less(values[i], pivot, i, low):
        i += 1
      j -= 1
      while t.less(pivot, values[j], low, j):
        j -= 1
      if i >= j:
        break
      t.swap(i, j)
    t.swap(low, j)
    t.mark(SORTED, j, j + 1)
    _intro(t, j + 1, high, depth)
    _intro(t, low, j, depth)
    return
  _binary_insertion(t, low, low, high)
  t.mark(SORTED, low, high)


def _run_length(t: Tracker, low: int) -> int:
  """The length of the run starting at `low`; a falling one is turned round."""
  length = len(t.values)
  end = low + 1
  if end == length:
    return 1
  if t.less_at(end, low):
    while end + 1 < length and t.less_at(end + 1, end):
      end += 1
    _flip(t, low, end)
  else:
    while end + 1 < length and not t.less_at(end + 1, end):
      end += 1
  return end + 1 - low


def _minimum_run(length: int) -> int:
  """The shortest run worth merging, between 32 and 64."""
  rest = 0
  while length >= 64:
    rest |= length & 1
    length >>= 1
  return length + rest


def _tim(t: Tracker) -> None:
  """Timsort without galloping: natural runs, lengthened by insertion, merged while unbalanced."""
  total = len(t.values)
  shortest = _minimum_run(total)
  buffer = [0] * total
  runs: list[tuple[int, int]] = []
  low = 0
  while low < total:
    length = _run_length(t, low)
    wanted = min(shortest, total - low)
    if length < wanted:
      _binary_insertion(t, low, low + length, low + wanted)
      length = wanted
    runs.append((low, length))
    low += length
    while len(runs) > 1:
      last = len(runs) - 1
      unbalanced = runs[last - 1][1] <= runs[last][1] or (
        last > 1 and runs[last - 2][1] <= runs[last - 1][1] + runs[last][1]
      )
      if low < total and not unbalanced:
        break
      at = last - 2 if last > 1 and runs[last - 2][1] < runs[last][1] else last - 1
      start, first = runs[at]
      middle, second = runs[at + 1]
      _join(t, buffer, start, middle, middle + second)
      runs[at] = (start, first + second)
      del runs[at + 1]


def _radix_msd(t: Tracker, buffer: list[int], low: int, high: int, shift: int) -> None:
  values = t.values
  t.mark(RANGE, low, high)
  mask = 255 if t.descending else 0
  counts = [0] * 256
  for i in range(low, high):
    counts[((values[i] >> shift) & 255) ^ mask] += 1
  ends = [0] * 256
  total = low
  for index in range(256):
    ends[index] = total
    total += counts[index]
  for i in range(low, high):
    value = values[i]
    digit = ((value >> shift) & 255) ^ mask
    t.store(buffer, ends[digit], value, i)
    ends[digit] += 1
  for i in range(low, high):
    t.write(i, buffer[i])
  if shift == 0:
    t.mark(SORTED, low, high)
    return
  for index in range(256):
    if counts[index] > 1:
      _radix_msd(t, buffer, ends[index] - counts[index], ends[index], shift - 8)


def _half_power(length: int) -> int:
  """The largest power of two below `length`."""
  power = 1
  while power * 2 < length:
    power *= 2
  return power


def _bitonic_merge(t: Tracker, low: int, length: int, forwards: bool) -> None:
  if length < 2:
    return
  t.mark(RANGE, low, low + length)
  step = _half_power(length)
  for i in range(low, low + length - step):
    wrong = t.less_at(i + step, i) if forwards else t.less_at(i, i + step)
    if wrong:
      t.swap(i, i + step)
  _bitonic_merge(t, low, step, forwards)
  _bitonic_merge(t, low + step, length - step, forwards)


def _bitonic(t: Tracker, low: int, length: int, forwards: bool) -> None:
  if length < 2:
    return
  half = length // 2
  _bitonic(t, low, half, not forwards)
  _bitonic(t, low + half, length - half, forwards)
  _bitonic_merge(t, low, length, forwards)


def _stooge(t: Tracker, low: int, high: int) -> None:
  if high - low < 2:
    return
  if t.less_at(high - 1, low):
    t.swap(low, high - 1)
  if high - low > 2:
    third = (high - low) // 3
    t.mark(RANGE, low, high)
    _stooge(t, low, high - third)
    _stooge(t, low + third, high)
    _stooge(t, low, high - third)


def _stalin(t: Tracker) -> None:
  """Not a sort: whatever is out of line is removed, and the gap is filled with zeros."""
  values = t.values
  if not values:
    return
  last = values[0]
  kept = 1
  for i in range(1, len(values)):
    value = values[i]
    if not t.less(value, last, i, kept - 1):
      if kept != i:
        t.write(kept, value)
      last = value
      kept += 1
  t.mark(SORTED, 0, kept)
  for i in range(kept, len(values)):
    t.write(i, 0)


def _sort_msd(t: Tracker) -> None:
  top = _largest(t)
  if len(t.values) > 1:
    # The highest byte that any value uses.
    shift = 8 * ((max(top, 1).bit_length() - 1) // 8)
    _radix_msd(t, [0] * len(t.values), 0, len(t.values), shift)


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
  "binary": lambda t: _binary_insertion(t, 0, 0, len(t.values)),
  "merge-up": _merge_bottom_up,
  "odd-even": _odd_even,
  "cycle": _cycle,
  "pancake": _pancake,
  "bucket": _bucket,
  "dual-pivot": lambda t: _dual_pivot(t, 0, len(t.values)),
  "intro": lambda t: _intro(t, 0, len(t.values), 2 * (max(len(t.values), 1).bit_length() - 1)),
  "tim": _tim,
  "radix-msd": _sort_msd,
  "bitonic": lambda t: _bitonic(t, 0, len(t.values), True),
  "stooge": lambda t: _stooge(t, 0, len(t.values)),
  "stalin": _stalin,
}


def sort(algorithm: Algorithm, t: Tracker, seed: int) -> None:
  """Sorts through the tracker. `builtin` bypasses it and is run by the engine instead."""
  if algorithm == "bogo":
    _bogo(t, seed)
  elif algorithm != "builtin":
    _SORTS[algorithm](t)
