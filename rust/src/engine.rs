//! Timed runs and traces, independent of the browser.

use crate::sorts::{Algorithm, sort};
use crate::tracker::{Observer, Silent, Tracker};

/// Step mode records every operation, which only fits small inputs.
pub const TRACE_LIMIT: usize = 256;

/// Width of a snapshot: more columns than a phone or a laptop lane can show are wasted.
pub const COLUMNS: usize = 600;

/// The browser's side of a run: it owns the clock and shows the snapshots.
pub trait Host {
  fn start(&mut self);
  /// Whether a snapshot is wanted. Answering yes stops the clock until `frame` returns.
  fn due(&mut self) -> bool;
  fn frame(&mut self, columns: &[u32], comparisons: u64, writes: u64);
  /// Milliseconds of sorting since `start`.
  fn elapsed(&mut self) -> f64;
}

struct Snapshots<'a, H: Host>(&'a mut H);

impl<H: Host> Observer for Snapshots<'_, H> {
  fn tick(&mut self, values: &[u32], comparisons: u64, writes: u64) {
    if self.0.due() {
      self.0.frame(&columns(values), comparisons, writes);
    }
  }
}

/// Minimum and maximum of each of at most `COLUMNS` equal slices, flattened.
pub fn columns(values: &[u32]) -> Vec<u32> {
  let count = values.len().min(COLUMNS);
  (0..count)
    .flat_map(|column| {
      let slice = &values[column * values.len() / count..(column + 1) * values.len() / count];
      let (low, high) = slice.iter().fold((u32::MAX, 0), |(low, high), &value| {
        (low.min(value), high.max(value))
      });
      [low, high]
    })
    .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Outcome {
  /// `None` for the built-in sort, whose work cannot be observed.
  pub counts: Option<(u64, u64)>,
  /// Milliseconds per run.
  pub elapsed: f64,
  pub runs: u32,
  pub sorted: bool,
}

/// Sorts fresh copies of `input` until at least `budget` milliseconds have passed, at least once.
pub fn run<H: Host>(
  algorithm: Algorithm,
  input: &[u32],
  seed: u32,
  budget: f64,
  host: &mut H,
) -> Outcome {
  let mut values = input.to_vec();
  let mut runs = 0;
  host.start();
  let (counts, elapsed) = loop {
    values.copy_from_slice(input);
    let counts = if algorithm == Algorithm::Builtin {
      values.sort_unstable();
      None
    } else {
      let mut observer = Snapshots(host);
      let mut tracker = Tracker::new(&mut values, &mut observer);
      sort(algorithm, &mut tracker, seed);
      Some((tracker.comparisons, tracker.writes))
    };
    runs += 1;
    let elapsed = host.elapsed();
    if elapsed >= budget {
      break (counts, elapsed);
    }
  };
  let (done, written) = counts.unwrap_or_default();
  host.frame(&columns(&values), done, written);
  Outcome {
    counts,
    elapsed: elapsed / f64::from(runs),
    runs,
    sorted: values.is_sorted(),
  }
}

/// Every operation of one run as triples, or `None` if the input is too large or untraceable.
pub fn trace(algorithm: Algorithm, input: &[u32], seed: u32) -> Option<Vec<i32>> {
  if input.len() > TRACE_LIMIT || algorithm == Algorithm::Builtin {
    return None;
  }
  let mut values = input.to_vec();
  let mut observer = Silent;
  let mut tracker = Tracker::new(&mut values, &mut observer);
  tracker.trace = Some(Vec::new());
  sort(algorithm, &mut tracker, seed);
  tracker.trace
}
