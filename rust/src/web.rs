//! JavaScript bindings. The host object is implemented once in `src/worker/host.ts` for both languages.

use js_sys::Float64Array;
use wasm_bindgen::prelude::*;

use crate::data::{Distribution, generate};
use crate::engine::{Host, Task, columns, run, trace};
use crate::sorts::Algorithm;

#[wasm_bindgen]
extern "C" {
  pub type JsHost;

  #[wasm_bindgen(method)]
  fn start(this: &JsHost);
  #[wasm_bindgen(method)]
  fn due(this: &JsHost) -> bool;
  #[wasm_bindgen(method)]
  fn frame(this: &JsHost, columns: &[u32], comparisons: f64, writes: f64);
  #[wasm_bindgen(method)]
  fn elapsed(this: &JsHost) -> f64;
}

impl Host for &JsHost {
  fn start(&mut self) {
    JsHost::start(self);
  }

  fn due(&mut self) -> bool {
    JsHost::due(self)
  }

  fn frame(&mut self, columns: &[u32], comparisons: u64, writes: u64) {
    JsHost::frame(self, columns, comparisons as f64, writes as f64);
  }

  fn elapsed(&mut self) -> f64 {
    JsHost::elapsed(self)
  }
}

/// One prepared input, so that the data exists before either side starts its clock.
#[wasm_bindgen]
pub struct Job {
  task: Task,
  input: Vec<u32>,
}

#[wasm_bindgen]
impl Job {
  #[wasm_bindgen(constructor)]
  pub fn new(
    algorithm: &str,
    length: usize,
    distribution: &str,
    seed: u32,
    descending: bool,
  ) -> Result<Job, JsError> {
    let algorithm = Algorithm::parse(algorithm).ok_or_else(|| JsError::new("unknown algorithm"))?;
    let distribution =
      Distribution::parse(distribution).ok_or_else(|| JsError::new("unknown distribution"))?;
    Ok(Job {
      task: Task {
        algorithm,
        seed,
        descending,
        tick: 0,
      },
      input: generate(length, distribution, seed),
    })
  }

  pub fn values(&self) -> Vec<u32> {
    self.input.clone()
  }

  pub fn columns(&self) -> Vec<u32> {
    columns(&self.input)
  }

  /// `[comparisons, writes, elapsed, runs, sorted]`, with counts of -1 for the built-in sort.
  pub fn run(&self, host: &JsHost, budget: f64, tick: u32) -> Float64Array {
    let mut host = host;
    let task = Task { tick, ..self.task };
    let outcome = run(task, &self.input, budget, &mut host);
    let (comparisons, writes) = outcome
      .counts
      .map_or((-1.0, -1.0), |(c, w)| (c as f64, w as f64));
    Float64Array::from(
      [
        comparisons,
        writes,
        outcome.elapsed,
        f64::from(outcome.runs),
        f64::from(u8::from(outcome.sorted)),
      ]
      .as_slice(),
    )
  }

  pub fn trace(&self) -> Result<Vec<i32>, JsError> {
    trace(self.task, &self.input).ok_or_else(|| JsError::new("this input cannot be traced"))
  }
}
