/** OKLCH to an `rgb()` string, clipped to what the screen can show. */
export function oklch(lightness: number, chroma: number, hue: number): string {
  const a = chroma * Math.cos((hue * Math.PI) / 180)
  const b = chroma * Math.sin((hue * Math.PI) / 180)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  const channel = (linear: number): number => {
    const clipped = Math.max(0, Math.min(1, linear))
    return Math.round(255 * (clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * clipped ** (1 / 2.4) - 0.055))
  }
  const red = channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const green = channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const blue = channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return `rgb(${red},${green},${blue})`
}

/** Once around the colour wheel at an even lightness. */
export const RAINBOW: readonly string[] = Array.from({ length: 360 }, (_, hue) => oklch(0.74, 0.16, hue))

/** The colour of a value from 1 to `length`. */
export type Paint = (value: number) => string

export function rainbow(length: number): Paint {
  return (value) => RAINBOW[Math.min(359, Math.max(0, Math.floor(((value - 1) * 360) / length)))]!
}

export function single(colour: string): Paint {
  return () => colour
}
