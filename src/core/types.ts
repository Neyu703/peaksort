export type Side = 'rust' | 'python'
export const SIDES: readonly Side[] = ['rust', 'python']

export type Mode = 'race' | 'measure' | 'step' | 'labs'

export type Algorithm =
  | 'bubble'
  | 'cocktail'
  | 'insertion'
  | 'selection'
  | 'gnome'
  | 'shell'
  | 'comb'
  | 'merge'
  | 'quick'
  | 'heap'
  | 'counting'
  | 'radix'
  | 'bogo'
  | 'binary'
  | 'merge-up'
  | 'odd-even'
  | 'cycle'
  | 'pancake'
  | 'bucket'
  | 'dual-pivot'
  | 'intro'
  | 'tim'
  | 'radix-msd'
  | 'bitonic'
  | 'stooge'
  | 'stalin'
  | 'builtin'

export type Distribution = 'random' | 'nearly' | 'reversed' | 'few'

export interface Config {
  algorithm: Algorithm
  length: number
  distribution: Distribution
  seed: number
  descending: boolean
}

export type View = 'dots' | 'bars' | 'wheel' | 'picture'
export type Colouring = 'rainbow' | 'calm'
