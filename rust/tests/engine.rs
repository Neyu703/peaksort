//! Snapshots, measuring and the things the golden table does not reach.

use peaksort::data::{Distribution, Rng, generate};
use peaksort::engine::{COLUMNS, Host, TRACE_LIMIT, Task, columns, run, trace};
use peaksort::sorts::{Algorithm, sort};
use peaksort::tracker::{Observer, Silent, TICK, Tracker};

/// A host whose clock moves one millisecond per question.
struct Recorder {
  wanted: bool,
  time: f64,
  frames: Vec<(usize, u64, u64)>,
}

impl Recorder {
  fn new(wanted: bool) -> Self {
    Self {
      wanted,
      time: 0.0,
      frames: Vec::new(),
    }
  }
}

impl Host for Recorder {
  fn start(&mut self) {
    self.time = 0.0;
  }

  fn due(&mut self) -> bool {
    self.wanted
  }

  fn frame(&mut self, columns: &[u32], comparisons: u64, writes: u64) {
    self.frames.push((columns.len(), comparisons, writes));
  }

  fn elapsed(&mut self) -> f64 {
    self.time += 1.0;
    self.time
  }
}

fn task(algorithm: Algorithm) -> Task {
  Task {
    algorithm,
    seed: 1,
    descending: false,
    tick: 0,
  }
}

#[test]
fn snapshots_come_every_tick_when_wanted() {
  let input = generate(1000, Distribution::Reversed, 1);
  let mut host = Recorder::new(true);
  let outcome = run(task(Algorithm::Insertion), &input, 0.0, &mut host);
  let (comparisons, writes) = outcome.counts.expect("counted");
  let ticks = (comparisons + writes) / TICK as u64;
  assert!(ticks > 0);
  assert_eq!(host.frames.len() as u64, ticks + 1);

  let mut quiet = Recorder::new(false);
  run(task(Algorithm::Insertion), &input, 0.0, &mut quiet);
  assert_eq!(quiet.frames.len(), 1);
}

#[test]
fn measuring_repeats_until_the_budget_is_used() {
  let input = generate(10, Distribution::Random, 1);
  let outcome = run(
    task(Algorithm::Quick),
    &input,
    4.0,
    &mut Recorder::new(false),
  );
  assert_eq!((outcome.runs, outcome.elapsed), (4, 1.0));
}

#[test]
fn columns_summarise_large_inputs() {
  let values: Vec<u32> = (0..10_000).collect();
  let result = columns(&values);
  assert_eq!(result.len(), 3 * COLUMNS);
  assert_eq!((result[0], result[result.len() - 2]), (0, 9999));
  assert!(columns(&[]).is_empty());
}

#[test]
fn large_inputs_and_the_builtin_sort_are_not_traced() {
  let input = generate(TRACE_LIMIT + 1, Distribution::Random, 1);
  assert!(trace(task(Algorithm::Quick), &input).is_none());
  assert!(trace(task(Algorithm::Builtin), &[2, 1]).is_none());
}

#[test]
fn names_round_trip() {
  for algorithm in Algorithm::ALL {
    assert_eq!(Algorithm::parse(algorithm.name()), Some(algorithm));
  }
  for distribution in Distribution::ALL {
    assert_eq!(Distribution::parse(distribution.name()), Some(distribution));
  }
  assert_eq!(Algorithm::parse("Quick"), None);
  assert_eq!(Distribution::parse(""), None);
}

#[test]
fn nothing_to_shuffle_is_fine() {
  assert!(generate(0, Distribution::Nearly, 1).is_empty());
  assert!(Rng::new(1).below(3) < 3);
}

#[test]
fn an_empty_tracker_knows_it() {
  let mut values = [];
  let mut observer = Silent;
  let tracker = Tracker::new(&mut values, &mut observer);
  assert!(tracker.is_empty());
  observer.tick(&[], 0, 0);
}

#[test]
fn the_builtin_sort_bypasses_the_tracker() {
  let mut values = [2, 1];
  let mut observer = Silent;
  sort(
    Algorithm::Builtin,
    &mut Tracker::new(&mut values, &mut observer),
    1,
  );
  assert_eq!(values, [2, 1]);
}
