//! The only way the algorithms touch the data: every comparison and every write is counted here.

/// Counted operations between two calls of the observer. The same in Python, so both sides
/// are interrupted equally often, at the same points of the algorithm.
pub const TICK: u32 = 100_000;

/// Kinds of trace events, three numbers each.
pub const COMPARE: i32 = 0;
pub const WRITE: i32 = 1;
pub const SCRATCH: i32 = 2;

pub trait Observer {
  fn tick(&mut self, values: &[u32], comparisons: u64, writes: u64);
}

/// Observes nothing.
pub struct Silent;

impl Observer for Silent {
  fn tick(&mut self, _: &[u32], _: u64, _: u64) {}
}

pub struct Tracker<'a, O: Observer> {
  values: &'a mut [u32],
  observer: &'a mut O,
  countdown: u32,
  pub comparisons: u64,
  pub writes: u64,
  pub trace: Option<Vec<i32>>,
}

impl<'a, O: Observer> Tracker<'a, O> {
  pub fn new(values: &'a mut [u32], observer: &'a mut O) -> Self {
    Self {
      values,
      observer,
      countdown: TICK,
      comparisons: 0,
      writes: 0,
      trace: None,
    }
  }

  pub fn len(&self) -> usize {
    self.values.len()
  }

  pub fn is_empty(&self) -> bool {
    self.values.is_empty()
  }

  #[inline]
  pub fn get(&self, index: usize) -> u32 {
    self.values[index]
  }

  /// Whether `x < y`. `i` and `j` only say which positions to highlight.
  #[inline]
  pub fn less(&mut self, x: u32, y: u32, i: usize, j: usize) -> bool {
    self.comparisons += 1;
    self.record(COMPARE, i, j as i32);
    self.step();
    x < y
  }

  /// Whether the value at `i` is smaller than the value at `j`.
  #[inline]
  pub fn less_at(&mut self, i: usize, j: usize) -> bool {
    self.less(self.values[i], self.values[j], i, j)
  }

  #[inline]
  pub fn write(&mut self, index: usize, value: u32) {
    self.values[index] = value;
    self.writes += 1;
    self.record(WRITE, index, value as i32);
    self.step();
  }

  #[inline]
  pub fn swap(&mut self, i: usize, j: usize) {
    if i != j {
      let (first, second) = (self.values[i], self.values[j]);
      self.write(i, second);
      self.write(j, first);
    }
  }

  /// A write into a helper buffer of the algorithm, highlighted at position `at`.
  #[inline]
  pub fn store(&mut self, buffer: &mut [u32], index: usize, value: u32, at: usize) {
    buffer[index] = value;
    self.writes += 1;
    self.record(SCRATCH, at, 0);
    self.step();
  }

  #[inline]
  fn record(&mut self, kind: i32, index: usize, other: i32) {
    if let Some(trace) = &mut self.trace {
      trace.extend([kind, index as i32, other]);
    }
  }

  #[inline]
  fn step(&mut self) {
    self.countdown -= 1;
    if self.countdown == 0 {
      self.countdown = TICK;
      self
        .observer
        .tick(self.values, self.comparisons, self.writes);
    }
  }
}
