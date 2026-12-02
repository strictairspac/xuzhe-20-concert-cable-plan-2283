import { fingerprintItem } from './snapshots'
import type { Handoff, Item, Snapshot } from './types'

// 签发前核对：方案用到的线槽与演算时是否一致。返回 undefined 表示旧版演算无法核对。
// 只检查用到的线槽；没用到的线槽有改动不影响签发。
export function changedUsedSlots(run: Snapshot, items: Item[]): string[] | undefined {
  if (!run.stamps || !run.plan) return undefined
  const labels = new Map<string, string>()
  for (const line of run.plan) line.edgeIds.forEach((id, index) => labels.set(id, line.edgeLabels[index] ?? id))
  const changed: string[] = []
  for (const [id, label] of labels) {
    const item = items.find(existing => existing.id === id)
    if (!item || fingerprintItem(item) !== run.stamps[id]) changed.push(item?.name ?? label)
  }
  return changed
}

function handoffDraft(handoff: Handoff) {
  return handoff.draft ?? 'legacy:' + handoff.runId
}

// 凭证状态：同一底稿只认最新签发的一份（新凭证接替旧底稿）；
// 认不出原槽（凭证用到的线槽已不在记录内）的凭证要先核实再用。
export function voucherStatus(handoff: Handoff, handoffs: Handoff[], runs: Snapshot[], items: Item[]) {
  const draft = handoffDraft(handoff)
  const superseded = handoffs.some(other => other !== handoff && handoffDraft(other) === draft && other.at > handoff.at)
  const run = runs.find(existing => existing.id === handoff.runId)
  const unrecognizable = !run?.plan || run.plan.some(line => line.edgeIds.some(id => !items.some(item => item.id === id && item.values.type === '线槽')))
  return { run, superseded, unrecognizable, usable: !superseded && (!unrecognizable || Boolean(handoff.verifiedAt)) }
}
