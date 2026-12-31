/** Puts the last operation into words, with the values it worked on. */
import { Kind, type Operation } from '../app/replay'

export function describeOperation(operation: Operation | null, descending: boolean): string {
  if (!operation) return 'Press Step or Play to follow the code.'
  const { kind, a, b, x, y } = operation
  if (kind === Kind.compare) {
    const holds = descending ? y < x : x < y
    return `${x} ${descending ? '>' : '<'} ${y} is ${holds} · positions ${a} and ${b}`
  }
  if (kind === Kind.swap) return `swap positions ${a} and ${b}`
  if (kind === Kind.write) return `position ${a} = ${b}`
  return `copy ${b} from position ${a} into the buffer`
}
