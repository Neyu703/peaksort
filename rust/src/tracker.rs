//! The only way the algorithms touch the data: every comparison and every write is counted here.
//! While tracing, each call also records the line it was made on, for the code view.

use std::panic::Location;

/// Counted operations between two calls of the observer. The same in Python, so both sides
/// are interrupted equally often, at the same points of the algorithm.
pub const TICK: i64 = 100_000;

/// A trace event is `[kind, line, a, b, x, y]`.
pub const EVENT: usize = 6;

/// Counted: these are the steps of step mode.
pub const COMPARE: i32 = 0;
pub const WRITE: i32 = 1;
pub const SCRATCH: i32 = 2;
pub const SWAP: i32 = 3;
/// Marks only explain what is going on: they are not counted.
pub const PIVOT: i32 = 4;
pub const RANGE: i32 = 5;
pub const SORTED: i32 = 6;
pub const SELECT: i32 = 7;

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
  countdown: i64,
  interval: i64,
  pub descending: bool,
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
      interval: TICK,
      descending: false,
      comparisons: 0,
      writes: 0,
      trace: None,
    }
  }

  /// Calls the observer every `operations` counted operations instead of every `TICK`.
  pub fn every(&mut self, operations: i64) {
    self.interval = operations.max(1);
    self.countdown = self.interval;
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

  /// Whether `x` belongs before `y`. `i` and `j` only say which positions to highlight.
  #[inline]
  #[track_caller]
  pub fn less(&mut self, x: u32, y: u32, i: usize, j: usize) -> bool {
    self.comparisons += 1;
    self.record(COMPARE, i, j, x, y);
    self.step(1);
    if self.descending { y < x } else { x < y }
  }

  /// Whether the value at `i` belongs before the value at `j`.
  #[inline]
  #[track_caller]
  pub fn less_at(&mut self, i: usize, j: usize) -> bool {
    self.less(self.values[i], self.values[j], i, j)
  }

  #[inline]
  #[track_caller]
  pub fn write(&mut self, index: usize, value: u32) {
    self.values[index] = value;
    self.writes += 1;
    self.record(WRITE, index, value as usize, 0, 0);
    self.step(1);
  }

  /// Two writes.
  #[inline]
  #[track_caller]
  pub fn swap(&mut self, i: usize, j: usize) {
    if i != j {
      self.values.swap(i, j);
      self.writes += 2;
      self.record(SWAP, i, j, 0, 0);
      self.step(2);
    }
  }

  /// A write into a helper buffer of the algorithm, highlighted at position `at`.
  #[inline]
  #[track_caller]
  pub fn store(&mut self, buffer: &mut [u32], index: usize, value: u32, at: usize) {
    buffer[index] = value;
    self.writes += 1;
    self.record(SCRATCH, at, value as usize, 0, 0);
    self.step(1);
  }

  #[inline]
  #[track_caller]
  pub fn mark(&mut self, kind: i32, a: usize, b: usize) {
    self.record(kind, a, b, 0, 0);
  }

  #[inline]
  #[track_caller]
  fn record(&mut self, kind: i32, a: usize, b: usize, x: u32, y: u32) {
    if let Some(trace) = &mut self.trace {
      let line = Location::caller().line();
      trace.extend([kind, line as i32, a as i32, b as i32, x as i32, y as i32]);
    }
  }

  #[inline]
  fn step(&mut self, operations: i64) {
    self.countdown -= operations;
    if self.countdown <= 0 {
      self.countdown += self.interval;
      self
        .observer
        .tick(self.values, self.comparisons, self.writes);
    }
  }
}
