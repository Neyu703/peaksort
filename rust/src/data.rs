//! Seeded input data. `python/peaksort/data.py` must produce the very same values.

/// Mulberry32: tiny, and easy to reproduce exactly in another language.
pub struct Rng(u32);

impl Rng {
  pub fn new(seed: u32) -> Self {
    Self(seed)
  }

  pub fn draw(&mut self) -> u32 {
    self.0 = self.0.wrapping_add(0x6d2b_79f5);
    let state = self.0;
    let mut t = (state ^ (state >> 15)).wrapping_mul(state | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    t ^ (t >> 14)
  }

  /// A number below `bound`. The slight modulo bias does not matter here.
  pub fn below(&mut self, bound: usize) -> usize {
    self.draw() as usize % bound
  }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Distribution {
  Random,
  Nearly,
  Reversed,
  Few,
}

impl Distribution {
  pub const ALL: [Self; 4] = [Self::Random, Self::Nearly, Self::Reversed, Self::Few];

  pub fn name(self) -> &'static str {
    match self {
      Self::Random => "random",
      Self::Nearly => "nearly",
      Self::Reversed => "reversed",
      Self::Few => "few",
    }
  }

  pub fn parse(name: &str) -> Option<Self> {
    Self::ALL.into_iter().find(|kind| kind.name() == name)
  }
}

/// `length` values between 1 and `length`.
pub fn generate(length: usize, distribution: Distribution, seed: u32) -> Vec<u32> {
  let mut rng = Rng::new(seed);
  let mut values: Vec<u32> = (1..=length as u32).collect();
  match distribution {
    Distribution::Random => {
      for i in (1..length).rev() {
        values.swap(i, rng.below(i + 1));
      }
    }
    Distribution::Nearly if length > 0 => {
      for _ in 0..(length / 50).max(1) {
        let first = rng.below(length);
        let second = rng.below(length);
        values.swap(first, second);
      }
    }
    Distribution::Nearly => {}
    Distribution::Reversed => values.reverse(),
    Distribution::Few => {
      let step = (length / 8).max(1) as u32;
      for value in &mut values {
        *value = (rng.below(8) as u32 + 1) * step;
      }
    }
  }
  values
}
