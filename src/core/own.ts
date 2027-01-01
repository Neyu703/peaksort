/** The starting point of the editor: short, correct and easy to change. */
export const EXAMPLE_SORT = `def sort(a):
    for end in range(len(a) - 1, 0, -1):
        for i in range(end):
            if a.less(i + 1, i):
                a.swap(i, i + 1)
`

/** Longer code is not something one types into this box. */
export const SOURCE_LIMIT = 10_000

/** A loop that never ends cannot be interrupted: after this long the worker is replaced. */
export const OWN_TIMEOUT_MS = 10_000
