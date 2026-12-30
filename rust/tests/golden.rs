//! `golden/golden.tsv` pins data, counts and traces. The Python tests read the same file, which
//! proves that both sides do the same work. `UPDATE_GOLDEN=1 cargo test` rewrites it.

use std::fmt::Write;
use std::fs;

use sort_race::data::{Distribution, generate};
use sort_race::engine::{Host, run, trace};
use sort_race::sorts::Algorithm;

const PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../golden/golden.tsv");

struct Quiet;

impl Host for Quiet {
  fn start(&mut self) {}
  fn due(&mut self) -> bool {
    false
  }
  fn frame(&mut self, _: &[u32], _: u64, _: u64) {}
  fn elapsed(&mut self) -> f64 {
    0.0
  }
}

/// FNV-1a over the little-endian bytes.
fn digest(values: impl IntoIterator<Item = u32>) -> u64 {
  values
    .into_iter()
    .flat_map(u32::to_le_bytes)
    .fold(0xcbf2_9ce4_8422_2325, |hash, byte| {
      (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn sizes(algorithm: Algorithm) -> &'static [usize] {
  match algorithm {
    Algorithm::Bogo => &[0, 1, 6, 8],
    _ => &[0, 1, 2, 17, 200, 1000],
  }
}

fn table() -> String {
  let mut table = String::from(
    "algorithm\tdistribution\tlength\tseed\tdata\tcomparisons\twrites\ttraced\ttrace\n",
  );
  for algorithm in Algorithm::ALL {
    for distribution in Distribution::ALL {
      for &length in sizes(algorithm) {
        for seed in [1, 4_000_000_000] {
          let input = generate(length, distribution, seed);
          let outcome = run(algorithm, &input, seed, 0.0, &mut Quiet);
          assert!(outcome.sorted, "{algorithm:?} {distribution:?} {length}");
          let (comparisons, writes) = outcome
            .counts
            .map_or((-1, -1), |(c, w)| (c as i64, w as i64));
          let events = trace(algorithm, &input, seed);
          let traced = events.as_ref().map_or(-1, |events| events.len() as i64 / 3);
          let trace = digest(events.unwrap_or_default().into_iter().map(|v| v as u32));
          writeln!(
            table,
            "{}\t{}\t{length}\t{seed}\t{:016x}\t{comparisons}\t{writes}\t{traced}\t{trace:016x}",
            algorithm.name(),
            distribution.name(),
            digest(input.iter().copied()),
          )
          .expect("writing to a string");
        }
      }
    }
  }
  table
}

#[test]
fn matches_the_golden_table() {
  let table = table();
  if std::env::var_os("UPDATE_GOLDEN").is_some() {
    fs::write(PATH, &table).expect("golden table can be written");
  }
  let golden = fs::read_to_string(PATH).expect("golden table exists");
  assert_eq!(table, golden.replace("\r\n", "\n"));
}
