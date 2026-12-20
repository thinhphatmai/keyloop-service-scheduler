import { randomInt } from 'node:crypto'

// Every item has the same chance. The list must not be empty.
export function pickRandom<Item>(items: readonly Item[]): Item {
  return items[randomInt(items.length)]!
}
