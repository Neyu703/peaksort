//! The algorithms, written out by hand. `python/peaksort/sorts.py` mirrors them line by line:
//! a change here needs the same change there, and `golden/golden.tsv` checks that it was made.

use crate::data::Rng;
use crate::tracker::{Observer, PIVOT, RANGE, SELECT, SORTED, Tracker};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Algorithm {
  Bubble,
  Cocktail,
  Insertion,
  Selection,
  Gnome,
  Shell,
  Comb,
  Merge,
  Quick,
  Heap,
  Counting,
  Radix,
  Bogo,
  BinaryInsertion,
  MergeUp,
  OddEven,
  Cycle,
  Pancake,
  Bucket,
  DualPivot,
  Intro,
  Tim,
  RadixMsd,
  Bitonic,
  Stooge,
  Stalin,
  Builtin,
}

impl Algorithm {
  pub const ALL: [Self; 27] = [
    Self::Bubble,
    Self::Cocktail,
    Self::Insertion,
    Self::Selection,
    Self::Gnome,
    Self::Shell,
    Self::Comb,
    Self::Merge,
    Self::Quick,
    Self::Heap,
    Self::Counting,
    Self::Radix,
    Self::Bogo,
    Self::BinaryInsertion,
    Self::MergeUp,
    Self::OddEven,
    Self::Cycle,
    Self::Pancake,
    Self::Bucket,
    Self::DualPivot,
    Self::Intro,
    Self::Tim,
    Self::RadixMsd,
    Self::Bitonic,
    Self::Stooge,
    Self::Stalin,
    Self::Builtin,
  ];

  pub fn name(self) -> &'static str {
    match self {
      Self::Bubble => "bubble",
      Self::Cocktail => "cocktail",
      Self::Insertion => "insertion",
      Self::Selection => "selection",
      Self::Gnome => "gnome",
      Self::Shell => "shell",
      Self::Comb => "comb",
      Self::Merge => "merge",
      Self::Quick => "quick",
      Self::Heap => "heap",
      Self::Counting => "counting",
      Self::Radix => "radix",
      Self::Bogo => "bogo",
      Self::BinaryInsertion => "binary",
      Self::MergeUp => "merge-up",
      Self::OddEven => "odd-even",
      Self::Cycle => "cycle",
      Self::Pancake => "pancake",
      Self::Bucket => "bucket",
      Self::DualPivot => "dual-pivot",
      Self::Intro => "intro",
      Self::Tim => "tim",
      Self::RadixMsd => "radix-msd",
      Self::Bitonic => "bitonic",
      Self::Stooge => "stooge",
      Self::Stalin => "stalin",
      Self::Builtin => "builtin",
    }
  }

  pub fn parse(name: &str) -> Option<Self> {
    Self::ALL.into_iter().find(|kind| kind.name() == name)
  }
}

/// Sorts through the tracker. `Builtin` bypasses it and is run by the engine instead.
pub fn sort<O: Observer>(algorithm: Algorithm, t: &mut Tracker<'_, O>, seed: u32) {
  match algorithm {
    Algorithm::Bubble => bubble(t),
    Algorithm::Cocktail => cocktail(t),
    Algorithm::Insertion => gapped_insertion(t, 1),
    Algorithm::Selection => selection(t),
    Algorithm::Gnome => gnome(t),
    Algorithm::Shell => shell(t),
    Algorithm::Comb => comb(t),
    Algorithm::Merge => {
      let mut buffer = vec![0; t.len()];
      merge(t, &mut buffer, 0, t.len());
    }
    Algorithm::Quick => quick(t, 0, t.len()),
    Algorithm::Heap => heap(t),
    Algorithm::Counting => counting(t),
    Algorithm::Radix => radix(t),
    Algorithm::Bogo => bogo(t, seed),
    Algorithm::BinaryInsertion => binary_insertion(t, 0, 0, t.len()),
    Algorithm::MergeUp => merge_bottom_up(t),
    Algorithm::OddEven => odd_even(t),
    Algorithm::Cycle => cycle(t),
    Algorithm::Pancake => pancake(t),
    Algorithm::Bucket => bucket(t),
    Algorithm::DualPivot => dual_pivot(t, 0, t.len()),
    Algorithm::Intro => {
      let depth = 2 * t.len().max(1).ilog2();
      intro(t, 0, t.len(), depth);
    }
    Algorithm::Tim => tim(t),
    Algorithm::RadixMsd => {
      let top = largest(t);
      if t.len() > 1 {
        let mut buffer = vec![0; t.len()];
        // The highest byte that any value uses.
        let shift = 8 * (top.max(1).ilog2() / 8);
        radix_msd(t, &mut buffer, 0, t.len(), shift);
      }
    }
    Algorithm::Bitonic => bitonic(t, 0, t.len(), true),
    Algorithm::Stooge => stooge(t, 0, t.len()),
    Algorithm::Stalin => stalin(t),
    Algorithm::Builtin => {}
  }
}

fn bubble<O: Observer>(t: &mut Tracker<'_, O>) {
  for end in (1..t.len()).rev() {
    t.mark(RANGE, 0, end + 1);
    let mut swapped = false;
    for i in 0..end {
      if t.less_at(i + 1, i) {
        t.swap(i, i + 1);
        swapped = true;
      }
    }
    if !swapped {
      break;
    }
    t.mark(SORTED, end, end + 1);
  }
}

fn cocktail<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut low = 0;
  let mut high = t.len().saturating_sub(1);
  while low < high {
    t.mark(RANGE, low, high + 1);
    let mut last = low;
    for i in low..high {
      if t.less_at(i + 1, i) {
        t.swap(i, i + 1);
        last = i;
      }
    }
    t.mark(SORTED, last + 1, high + 1);
    high = last;
    if low >= high {
      break;
    }
    last = high;
    for i in (low..high).rev() {
      if t.less_at(i + 1, i) {
        t.swap(i, i + 1);
        last = i + 1;
      }
    }
    t.mark(SORTED, low, last);
    low = last;
  }
}

fn gapped_insertion<O: Observer>(t: &mut Tracker<'_, O>, gap: usize) {
  for i in gap..t.len() {
    t.mark(RANGE, 0, i + 1);
    t.mark(SELECT, i, 0);
    let key = t.get(i);
    let mut j = i;
    while j >= gap && t.less(key, t.get(j - gap), j, j - gap) {
      t.write(j, t.get(j - gap));
      j -= gap;
    }
    if j != i {
      t.write(j, key);
    }
  }
}

fn selection<O: Observer>(t: &mut Tracker<'_, O>) {
  for i in 0..t.len().saturating_sub(1) {
    let mut smallest = i;
    t.mark(SELECT, smallest, 0);
    for j in i + 1..t.len() {
      if t.less_at(j, smallest) {
        smallest = j;
        t.mark(SELECT, smallest, 0);
      }
    }
    t.swap(i, smallest);
    t.mark(SORTED, i, i + 1);
  }
}

fn gnome<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut i = 1;
  while i < t.len() {
    if i > 0 && t.less_at(i, i - 1) {
      t.swap(i, i - 1);
      i -= 1;
    } else {
      i += 1;
    }
  }
}

fn shell<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut gap = 1;
  while gap < t.len() / 3 {
    gap = 3 * gap + 1;
  }
  while gap > 0 {
    gapped_insertion(t, gap);
    gap /= 3;
  }
}

fn comb<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut gap = t.len();
  let mut swapped = true;
  while gap > 1 || swapped {
    gap = (gap * 10 / 13).max(1);
    swapped = false;
    for i in 0..t.len().saturating_sub(gap) {
      if t.less_at(i + gap, i) {
        t.swap(i, i + gap);
        swapped = true;
      }
    }
  }
}

fn merge<O: Observer>(t: &mut Tracker<'_, O>, buffer: &mut [u32], low: usize, high: usize) {
  if high - low < 2 {
    return;
  }
  let middle = (low + high) / 2;
  merge(t, buffer, low, middle);
  merge(t, buffer, middle, high);
  if !t.less_at(middle, middle - 1) {
    return;
  }
  t.mark(RANGE, low, high);
  // Only the left half needs a copy: the write position never overtakes the right half.
  for i in low..middle {
    t.store(buffer, i, t.get(i), i);
  }
  let (mut left, mut right, mut target) = (low, middle, low);
  while left < middle && right < high {
    if t.less(t.get(right), buffer[left], right, left) {
      t.write(target, t.get(right));
      right += 1;
    } else {
      t.write(target, buffer[left]);
      left += 1;
    }
    target += 1;
  }
  while left < middle {
    t.write(target, buffer[left]);
    left += 1;
    target += 1;
  }
}

/// Index of the median of three positions.
fn median<O: Observer>(t: &mut Tracker<'_, O>, a: usize, b: usize, c: usize) -> usize {
  if t.less_at(a, b) {
    if t.less_at(b, c) {
      b
    } else if t.less_at(a, c) {
      c
    } else {
      a
    }
  } else if t.less_at(a, c) {
    a
  } else if t.less_at(b, c) {
    c
  } else {
    b
  }
}

/// Three-way quicksort, so that many equal values do not make it quadratic.
fn quick<O: Observer>(t: &mut Tracker<'_, O>, mut low: usize, mut high: usize) {
  while high - low > 1 {
    let middle = median(t, low, (low + high) / 2, high - 1);
    t.mark(RANGE, low, high);
    t.mark(PIVOT, middle, 0);
    let pivot = t.get(middle);
    let (mut smaller, mut i, mut larger) = (low, low, high);
    while i < larger {
      let value = t.get(i);
      if t.less(value, pivot, i, smaller) {
        t.swap(smaller, i);
        smaller += 1;
        i += 1;
      } else if t.less(pivot, value, i, larger - 1) {
        larger -= 1;
        t.swap(i, larger);
      } else {
        i += 1;
      }
    }
    t.mark(SORTED, smaller, larger);
    // Recurse into the smaller part only, which keeps the stack shallow.
    if smaller - low < high - larger {
      quick(t, low, smaller);
      low = larger;
    } else {
      quick(t, larger, high);
      high = smaller;
    }
  }
}

fn sift<O: Observer>(t: &mut Tracker<'_, O>, mut root: usize, end: usize) {
  while 2 * root + 1 < end {
    let mut child = 2 * root + 1;
    if child + 1 < end && t.less_at(child, child + 1) {
      child += 1;
    }
    if !t.less_at(root, child) {
      return;
    }
    t.swap(root, child);
    root = child;
  }
}

fn heap<O: Observer>(t: &mut Tracker<'_, O>) {
  t.mark(RANGE, 0, t.len());
  for root in (0..t.len() / 2).rev() {
    sift(t, root, t.len());
  }
  for end in (1..t.len()).rev() {
    t.swap(0, end);
    t.mark(SORTED, end, end + 1);
    t.mark(RANGE, 0, end);
    sift(t, 0, end);
  }
}

fn largest<O: Observer>(t: &mut Tracker<'_, O>) -> u32 {
  let mut best = 0;
  for i in 1..t.len() {
    let larger = if t.descending {
      t.less_at(i, best)
    } else {
      t.less_at(best, i)
    };
    if larger {
      best = i;
      t.mark(SELECT, best, 0);
    }
  }
  if t.is_empty() { 0 } else { t.get(best) }
}

fn counting<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut counts = vec![0_u32; largest(t) as usize + 1];
  for i in 0..t.len() {
    counts[t.get(i) as usize] += 1;
  }
  let mut target = 0;
  for step in 0..counts.len() {
    let value = if t.descending {
      counts.len() - 1 - step
    } else {
      step
    };
    for _ in 0..counts[value] {
      t.write(target, value as u32);
      t.mark(SORTED, target, target + 1);
      target += 1;
    }
  }
}

fn radix<O: Observer>(t: &mut Tracker<'_, O>) {
  let top = largest(t);
  let mut buffer = vec![0; t.len()];
  // Descending order counts the digits from the other end.
  let flip = if t.descending { 255 } else { 0 };
  let mut shift = 0;
  while shift < 32 && top >> shift > 0 {
    let mut starts = [0_usize; 256];
    for i in 0..t.len() {
      starts[((t.get(i) >> shift) as usize & 255) ^ flip] += 1;
    }
    let mut total = 0;
    for start in &mut starts {
      let count = *start;
      *start = total;
      total += count;
    }
    for i in 0..t.len() {
      let value = t.get(i);
      let digit = ((value >> shift) as usize & 255) ^ flip;
      t.store(&mut buffer, starts[digit], value, i);
      starts[digit] += 1;
    }
    for (i, &value) in buffer.iter().enumerate() {
      t.write(i, value);
    }
    shift += 8;
  }
}

fn sorted<O: Observer>(t: &mut Tracker<'_, O>) -> bool {
  for i in 1..t.len() {
    if t.less_at(i, i - 1) {
      return false;
    }
  }
  true
}

/// Shuffles until sorted. Seeded, so that both sides need the same number of attempts.
fn bogo<O: Observer>(t: &mut Tracker<'_, O>, seed: u32) {
  let mut rng = Rng::new(seed ^ 0x5eed_b060);
  while !sorted(t) {
    for i in (1..t.len()).rev() {
      t.swap(i, rng.below(i + 1));
    }
  }
}

fn binary_insertion<O: Observer>(t: &mut Tracker<'_, O>, low: usize, from: usize, high: usize) {
  for i in from.max(low + 1)..high {
    t.mark(RANGE, low, i + 1);
    t.mark(SELECT, i, 0);
    let key = t.get(i);
    let (mut left, mut right) = (low, i);
    while left < right {
      let middle = (left + right) / 2;
      if t.less(key, t.get(middle), i, middle) {
        right = middle;
      } else {
        left = middle + 1;
      }
    }
    for j in (left..i).rev() {
      t.write(j + 1, t.get(j));
    }
    if left != i {
      t.write(left, key);
    }
  }
}

fn merge_bottom_up<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut buffer = vec![0; t.len()];
  let mut width = 1;
  while width < t.len() {
    let mut low = 0;
    while low + width < t.len() {
      let high = (low + 2 * width).min(t.len());
      join(t, &mut buffer, low, low + width, high);
      low += 2 * width;
    }
    width *= 2;
  }
}

/// Merges two neighbouring sorted parts through the buffer.
fn join<O: Observer>(
  t: &mut Tracker<'_, O>,
  buffer: &mut [u32],
  low: usize,
  middle: usize,
  high: usize,
) {
  if !t.less_at(middle, middle - 1) {
    return;
  }
  t.mark(RANGE, low, high);
  for i in low..middle {
    t.store(buffer, i, t.get(i), i);
  }
  let (mut left, mut right, mut target) = (low, middle, low);
  while left < middle && right < high {
    if t.less(t.get(right), buffer[left], right, left) {
      t.write(target, t.get(right));
      right += 1;
    } else {
      t.write(target, buffer[left]);
      left += 1;
    }
    target += 1;
  }
  while left < middle {
    t.write(target, buffer[left]);
    left += 1;
    target += 1;
  }
}

fn odd_even<O: Observer>(t: &mut Tracker<'_, O>) {
  let mut swapped = true;
  while swapped {
    swapped = false;
    for start in [1, 0] {
      let mut i = start;
      while i + 1 < t.len() {
        if t.less_at(i + 1, i) {
          t.swap(i, i + 1);
          swapped = true;
        }
        i += 2;
      }
    }
  }
}

/// Where `value` belongs, counted from `start`.
fn rank<O: Observer>(t: &mut Tracker<'_, O>, value: u32, start: usize) -> usize {
  let mut position = start;
  for i in start + 1..t.len() {
    if t.less(t.get(i), value, i, start) {
      position += 1;
    }
  }
  position
}

/// Writes `value` behind any equals at `position` and returns what was there.
fn place<O: Observer>(t: &mut Tracker<'_, O>, value: u32, mut position: usize) -> u32 {
  while t.get(position) == value {
    position += 1;
  }
  let taken = t.get(position);
  t.write(position, value);
  taken
}

fn cycle<O: Observer>(t: &mut Tracker<'_, O>) {
  for start in 0..t.len().saturating_sub(1) {
    t.mark(SELECT, start, 0);
    let mut value = t.get(start);
    let mut position = rank(t, value, start);
    if position == start {
      continue;
    }
    value = place(t, value, position);
    while position != start {
      position = rank(t, value, start);
      value = place(t, value, position);
    }
    t.mark(SORTED, start, start + 1);
  }
}

fn flip<O: Observer>(t: &mut Tracker<'_, O>, mut low: usize, mut high: usize) {
  while low < high {
    t.swap(low, high);
    low += 1;
    high -= 1;
  }
}

fn pancake<O: Observer>(t: &mut Tracker<'_, O>) {
  for end in (1..t.len()).rev() {
    t.mark(RANGE, 0, end + 1);
    let mut last = 0;
    for i in 1..=end {
      if t.less_at(last, i) {
        last = i;
        t.mark(SELECT, last, 0);
      }
    }
    if last != end {
      flip(t, 0, last);
      flip(t, 0, end);
    }
    t.mark(SORTED, end, end + 1);
  }
}

fn bucket<O: Observer>(t: &mut Tracker<'_, O>) {
  if t.len() < 2 {
    return;
  }
  let top = largest(t) as usize + 1;
  let count = (t.len() / 8).max(1);
  let slot = |value: u32, descending: bool| {
    let index = (value as u64 * count as u64 / top as u64) as usize;
    if descending { count - 1 - index } else { index }
  };
  let mut starts = vec![0_usize; count + 1];
  for i in 0..t.len() {
    starts[slot(t.get(i), t.descending) + 1] += 1;
  }
  for index in 1..=count {
    starts[index] += starts[index - 1];
  }
  let mut ends = starts.clone();
  let mut buffer = vec![0; t.len()];
  for i in 0..t.len() {
    let value = t.get(i);
    let index = slot(value, t.descending);
    t.store(&mut buffer, ends[index], value, i);
    ends[index] += 1;
  }
  for (i, &value) in buffer.iter().enumerate() {
    t.write(i, value);
  }
  for index in 0..count {
    binary_insertion(t, starts[index], starts[index], starts[index + 1]);
  }
}

fn dual_pivot<O: Observer>(t: &mut Tracker<'_, O>, low: usize, high: usize) {
  if high - low < 2 {
    return;
  }
  t.mark(RANGE, low, high);
  let last = high - 1;
  if t.less_at(last, low) {
    t.swap(low, last);
  }
  let (small, large) = (t.get(low), t.get(last));
  t.mark(PIVOT, low, 0);
  let (mut lower, mut i, mut upper) = (low + 1, low + 1, last);
  while i < upper {
    let value = t.get(i);
    if t.less(value, small, i, low) {
      t.swap(i, lower);
      lower += 1;
      i += 1;
    } else if t.less(large, value, i, last) {
      upper -= 1;
      t.swap(i, upper);
    } else {
      i += 1;
    }
  }
  lower -= 1;
  t.swap(low, lower);
  t.swap(last, upper);
  t.mark(SORTED, lower, lower + 1);
  t.mark(SORTED, upper, upper + 1);
  dual_pivot(t, low, lower);
  // With equal pivots everything between them is equal too.
  if t.less(small, large, lower, upper) {
    dual_pivot(t, lower + 1, upper);
  }
  dual_pivot(t, upper + 1, high);
}

/// Heapsort of one part, for when quicksort goes too deep.
fn heap_part<O: Observer>(t: &mut Tracker<'_, O>, low: usize, high: usize) {
  let length = high - low;
  for root in (0..length / 2).rev() {
    sift_part(t, low, root, length);
  }
  for end in (1..length).rev() {
    t.swap(low, low + end);
    sift_part(t, low, 0, end);
  }
}

fn sift_part<O: Observer>(t: &mut Tracker<'_, O>, low: usize, mut root: usize, end: usize) {
  while 2 * root + 1 < end {
    let mut child = 2 * root + 1;
    if child + 1 < end && t.less_at(low + child, low + child + 1) {
      child += 1;
    }
    if !t.less_at(low + root, low + child) {
      return;
    }
    t.swap(low + root, low + child);
    root = child;
  }
}

fn intro<O: Observer>(t: &mut Tracker<'_, O>, low: usize, high: usize, mut depth: u32) {
  if high - low > 16 {
    t.mark(RANGE, low, high);
    if depth == 0 {
      heap_part(t, low, high);
      return;
    }
    depth -= 1;
    let middle = median(t, low, (low + high) / 2, high - 1);
    t.swap(low, middle);
    t.mark(PIVOT, low, 0);
    let pivot = t.get(low);
    let (mut i, mut j) = (low, high);
    loop {
      i += 1;
      while i < high && t.less(t.get(i), pivot, i, low) {
        i += 1;
      }
      j -= 1;
      while t.less(pivot, t.get(j), low, j) {
        j -= 1;
      }
      if i >= j {
        break;
      }
      t.swap(i, j);
    }
    t.swap(low, j);
    t.mark(SORTED, j, j + 1);
    intro(t, j + 1, high, depth);
    intro(t, low, j, depth);
    return;
  }
  binary_insertion(t, low, low, high);
  t.mark(SORTED, low, high);
}

/// The length of the run starting at `low`; a falling one is turned round.
fn run_length<O: Observer>(t: &mut Tracker<'_, O>, low: usize) -> usize {
  let mut end = low + 1;
  if end == t.len() {
    return 1;
  }
  if t.less_at(end, low) {
    while end + 1 < t.len() && t.less_at(end + 1, end) {
      end += 1;
    }
    flip(t, low, end);
  } else {
    while end + 1 < t.len() && !t.less_at(end + 1, end) {
      end += 1;
    }
  }
  end + 1 - low
}

/// The shortest run worth merging, between 32 and 64.
fn minimum_run(mut length: usize) -> usize {
  let mut rest = 0;
  while length >= 64 {
    rest |= length & 1;
    length >>= 1;
  }
  length + rest
}

/// Timsort without galloping: natural runs, lengthened by insertion, merged while unbalanced.
fn tim<O: Observer>(t: &mut Tracker<'_, O>) {
  let shortest = minimum_run(t.len());
  let mut buffer = vec![0; t.len()];
  let mut runs: Vec<(usize, usize)> = Vec::new();
  let mut low = 0;
  while low < t.len() {
    let mut length = run_length(t, low);
    let wanted = shortest.min(t.len() - low);
    if length < wanted {
      binary_insertion(t, low, low + length, low + wanted);
      length = wanted;
    }
    runs.push((low, length));
    low += length;
    while runs.len() > 1 {
      let last = runs.len() - 1;
      let unbalanced = runs[last - 1].1 <= runs[last].1
        || (last > 1 && runs[last - 2].1 <= runs[last - 1].1 + runs[last].1);
      if low < t.len() && !unbalanced {
        break;
      }
      let at = if last > 1 && runs[last - 2].1 < runs[last].1 {
        last - 2
      } else {
        last - 1
      };
      let (start, first) = runs[at];
      let (middle, second) = runs[at + 1];
      join(t, &mut buffer, start, middle, middle + second);
      runs[at] = (start, first + second);
      runs.remove(at + 1);
    }
  }
}

fn radix_msd<O: Observer>(
  t: &mut Tracker<'_, O>,
  buffer: &mut [u32],
  low: usize,
  high: usize,
  shift: u32,
) {
  t.mark(RANGE, low, high);
  let mask = if t.descending { 255 } else { 0 };
  let digit = |value: u32| ((value >> shift) as usize & 255) ^ mask;
  let mut counts = [0_usize; 256];
  for i in low..high {
    counts[digit(t.get(i))] += 1;
  }
  let mut ends = [0_usize; 256];
  let mut total = low;
  for index in 0..256 {
    ends[index] = total;
    total += counts[index];
  }
  for i in low..high {
    let value = t.get(i);
    t.store(buffer, ends[digit(value)], value, i);
    ends[digit(value)] += 1;
  }
  for (i, &value) in buffer.iter().enumerate().take(high).skip(low) {
    t.write(i, value);
  }
  if shift == 0 {
    t.mark(SORTED, low, high);
    return;
  }
  for index in 0..256 {
    if counts[index] > 1 {
      radix_msd(
        t,
        buffer,
        ends[index] - counts[index],
        ends[index],
        shift - 8,
      );
    }
  }
}

/// The largest power of two below `length`.
fn half_power(length: usize) -> usize {
  let mut power = 1;
  while power * 2 < length {
    power *= 2;
  }
  power
}

fn bitonic_merge<O: Observer>(t: &mut Tracker<'_, O>, low: usize, length: usize, forwards: bool) {
  if length < 2 {
    return;
  }
  t.mark(RANGE, low, low + length);
  let step = half_power(length);
  for i in low..low + length - step {
    let wrong = if forwards {
      t.less_at(i + step, i)
    } else {
      t.less_at(i, i + step)
    };
    if wrong {
      t.swap(i, i + step);
    }
  }
  bitonic_merge(t, low, step, forwards);
  bitonic_merge(t, low + step, length - step, forwards);
}

fn bitonic<O: Observer>(t: &mut Tracker<'_, O>, low: usize, length: usize, forwards: bool) {
  if length < 2 {
    return;
  }
  let half = length / 2;
  bitonic(t, low, half, !forwards);
  bitonic(t, low + half, length - half, forwards);
  bitonic_merge(t, low, length, forwards);
}

fn stooge<O: Observer>(t: &mut Tracker<'_, O>, low: usize, high: usize) {
  if high - low < 2 {
    return;
  }
  if t.less_at(high - 1, low) {
    t.swap(low, high - 1);
  }
  if high - low > 2 {
    let third = (high - low) / 3;
    t.mark(RANGE, low, high);
    stooge(t, low, high - third);
    stooge(t, low + third, high);
    stooge(t, low, high - third);
  }
}

/// Not a sort: whatever is out of line is removed, and the gap at the end is filled with zeros.
fn stalin<O: Observer>(t: &mut Tracker<'_, O>) {
  if t.is_empty() {
    return;
  }
  let mut last = t.get(0);
  let mut kept = 1;
  for i in 1..t.len() {
    let value = t.get(i);
    if !t.less(value, last, i, kept - 1) {
      if kept != i {
        t.write(kept, value);
      }
      last = value;
      kept += 1;
    }
  }
  t.mark(SORTED, 0, kept);
  for i in kept..t.len() {
    t.write(i, 0);
  }
}
