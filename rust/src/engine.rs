//! Timed runs and traces, independent of the browser.

use crate::sorts::{Algorithm, sort};
use crate::tracker::{Observer, Silent, Tracker};

/// Step mode records every operation, which only fits small inputs.
pub const TRACE_LIMIT: usize = 1024;

/// Width of a snapshot: more columns than a phone or a laptop lane can show are wasted.
pub const COLUMNS: usize = 4096;
/// Values looked at per column: looking at every one of a million made each picture slow.
const SAMPLES: usize = 16;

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

/// Smallest, largest (both of evenly spaced values) and a sample value of each of at most `COLUMNS` equal slices, flattened.
pub fn columns(values: &[u32]) -> Vec<u32> {
  let count = values.len().min(COLUMNS);
  (0..count)
    .flat_map(|column| {
      let slice = &values[column * values.len() / count..(column + 1) * values.len() / count];
      let stride = (slice.len() / SAMPLES).max(1);
      let (low, high) = slice
        .iter()
        .step_by(stride)
        .fold((u32::MAX, 0), |(low, high), &value| {
          (low.min(value), high.max(value))
        });
      [low, high, slice[slice.len() / 2]]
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

/// What to sort and how.
#[derive(Clone, Copy, Debug)]
pub struct Task {
  pub algorithm: Algorithm,
  pub seed: u32,
  pub descending: bool,
  /// Counted operations between two chances for a snapshot, 0 for `TICK`.
  pub tick: u32,
}

/// Sorts fresh copies of `input` until at least `budget` milliseconds have passed, at least once.
pub fn run<H: Host>(task: Task, input: &[u32], budget: f64, host: &mut H) -> Outcome {
  let Task {
    algorithm,
    seed,
    descending,
    tick,
  } = task;
  let mut values = input.to_vec();
  let mut runs = 0;
  host.start();
  let (counts, elapsed) = loop {
    values.copy_from_slice(input);
    let counts = if algorithm == Algorithm::Builtin {
      if descending {
        values.sort_unstable_by(|x, y| y.cmp(x));
      } else {
        values.sort_unstable();
      }
      None
    } else {
      let mut observer = Snapshots(host);
      let mut tracker = Tracker::new(&mut values, &mut observer);
      tracker.descending = descending;
      if tick > 0 {
        tracker.every(i64::from(tick));
      }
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
    sorted: ordered(algorithm, &values, descending),
  }
}

/// Stalin sort leaves zeros where it removed values: only what is left has to be in order.
fn ordered(algorithm: Algorithm, values: &[u32], descending: bool) -> bool {
  let kept = if algorithm == Algorithm::Stalin {
    values
      .iter()
      .position(|&value| value == 0)
      .unwrap_or(values.len())
  } else {
    values.len()
  };
  values[..kept].is_sorted_by(|x, y| if descending { x >= y } else { x <= y })
}

/// Every operation of one run as events, or `None` if the input is too large or untraceable.
pub fn trace(task: Task, input: &[u32]) -> Option<Vec<i32>> {
  if input.len() > TRACE_LIMIT || task.algorithm == Algorithm::Builtin {
    return None;
  }
  let mut values = input.to_vec();
  let mut observer = Silent;
  let mut tracker = Tracker::new(&mut values, &mut observer);
  tracker.descending = task.descending;
  tracker.trace = Some(Vec::new());
  sort(task.algorithm, &mut tracker, task.seed);
  tracker.trace
}
