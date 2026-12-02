import { evaluate } from '../domain/analysis'
import { patchAllocations } from '../domain/patch'
import type { Item, Parameters, Snapshot } from './types'

export function fingerprintItem(item: Item) {
  return JSON.stringify([item.name, item.values])
}

export function fingerprintItems(items: Item[]) {
  return Object.fromEntries(items.map(item => [item.id, fingerprintItem(item)]))
}

export function draftKey(scenario: string, ids: string[]) {
  return scenario + ' :: ' + [...ids].sort().join(',')
}

export function createSnapshot(items: Item[], values: Parameters, scenario: string): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const parameters = { ...values }
  const { result, plan } = evaluate(items, parameters)
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario, parameters, inputs,
    result, plan,
    stamps: fingerprintItems(items),
    draft: draftKey(scenario, items.map(item => item.id)),
  }
}

export function createPatchSnapshot(source: Snapshot, items: Item[], closed: string[]): Snapshot {
  const { result, plan, complete } = patchAllocations(source.plan ?? [], items, source.parameters, closed)
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario: source.scenario,
    parameters: { ...source.parameters },
    inputs: [...source.inputs],
    result, plan,
    stamps: fingerprintItems(items),
    draft: source.draft,
    patch: { closed: [...closed], complete },
  }
}
