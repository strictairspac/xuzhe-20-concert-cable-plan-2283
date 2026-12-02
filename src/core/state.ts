import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { createPatchSnapshot, createSnapshot } from './snapshots'
import { changedUsedSlots, voucherStatus } from './handoffs'
import { validateFields } from './validation'
import type { Handoff, Item, Parameters, Role, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(existing => existing.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发，重试不会新增凭证。'
      if (run.patch && !run.patch.complete) return '还有断线接不齐，按约定不能签发。'
      const changed = changedUsedSlots(run, current.items)
      if (!changed) return '这份演算来自旧版记录，无法核对线槽，请重新演算。'
      if (changed.length) return '方案用到的线槽有改动（' + changed.join('、') + '），方案已失效，请重新演算。'
      const handoff: Handoff = { runId, at: new Date().toISOString(), note: note.trim(), draft: run.draft }
      return commit({ ...current, handoffs: [handoff, ...current.handoffs] })
    },
    patch(runId: string, closed: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const source = current.runs.find(existing => existing.id === runId)
      if (!source) return '这份演算记录已经不存在。'
      const handoff = current.handoffs.find(existing => existing.runId === runId)
      if (!handoff) return '请先签发交接凭证，再按交接补线。'
      const status = voucherStatus(handoff, current.handoffs, current.runs, current.items)
      if (status.superseded) return '这份凭证已被新凭证接替，请按当前交接补线。'
      if (status.unrecognizable && !handoff.verifiedAt) return '这份凭证认不出原槽，请先核实再补线。'
      if (!source.plan?.length) return '这份交接没有可补的线路。'
      if (!closed.length) return '请至少选择一条临时封闭的线槽。'
      try {
        const run = createPatchSnapshot(source, current.items, closed)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '补线演算未完成，请检查封闭线槽与记录。'
      }
    },
    verify(runId: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后核实。'
      const handoff = current.handoffs.find(existing => existing.runId === runId)
      if (!handoff) return '这份凭证不存在。'
      if (handoff.verifiedAt) return '这份凭证已核实。'
      const handoffs = current.handoffs.map(existing => existing.runId === runId ? { ...existing, verifiedAt: new Date().toISOString() } : existing)
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
