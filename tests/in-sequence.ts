// Interactions share a page, so finish each action before the next one starts.
export const inSequence = async <T>(items: readonly T[], action: (item: T) => Promise<void>): Promise<void> => {
  await items.reduce<Promise<void>>(async (previous, item) => {
    await previous

    await action(item)
  }, Promise.resolve())
}
