"""Seeded input data. `rust/src/data.rs` must produce the very same values."""

from typing import Final, Literal, TypeGuard, get_args

Distribution = Literal["random", "nearly", "reversed", "few"]
DISTRIBUTIONS: Final[tuple[Distribution, ...]] = get_args(Distribution)

_MASK: Final = 0xFFFF_FFFF


def is_distribution(name: str) -> TypeGuard[Distribution]:
  return name in DISTRIBUTIONS


class Rng:
  """Mulberry32: tiny, and easy to reproduce exactly in another language."""

  __slots__ = ("_state",)

  def __init__(self, seed: int) -> None:
    self._state = seed & _MASK

  def draw(self) -> int:
    self._state = state = (self._state + 0x6D2B_79F5) & _MASK
    t = ((state ^ (state >> 15)) * (state | 1)) & _MASK
    t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & _MASK)) & _MASK
    return t ^ (t >> 14)

  def below(self, bound: int) -> int:
    """A number below `bound`. The slight modulo bias does not matter here."""
    return self.draw() % bound


def generate(length: int, distribution: Distribution, seed: int) -> list[int]:
  """`length` values between 1 and `length`."""
  rng = Rng(seed)
  values = list(range(1, length + 1))
  if distribution == "random":
    for i in range(length - 1, 0, -1):
      j = rng.below(i + 1)
      values[i], values[j] = values[j], values[i]
  elif distribution == "nearly" and length > 0:
    for _ in range(max(length // 50, 1)):
      first = rng.below(length)
      second = rng.below(length)
      values[first], values[second] = values[second], values[first]
  elif distribution == "reversed":
    values.reverse()
  elif distribution == "few":
    step = max(length // 8, 1)
    values = [(rng.below(8) + 1) * step for _ in values]
  return values
