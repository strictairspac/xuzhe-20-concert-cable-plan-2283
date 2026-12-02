import { shortestEdgePath } from './route'
import { slotEdges } from './analysis'
import type { Allocation, Finding, Item, Parameters, Result } from '../core/types'

// 临时封槽后的补线：未经过封槽的线路原样保留并继续占槽，
// 断线用剩余线位和原线盘可用长度重找备路；接不齐的方案不能签发。
export function patchAllocations(source: Allocation[], items: Item[], parameters: Parameters, closed: string[]): { result: Result; plan: Allocation[]; complete: boolean } {
  const edges = slotEdges(items)
  const sealed = new Set(closed)
  const usable = edges.filter(edge => !sealed.has(edge.id))
  const penalty = Number(parameters.penalty)
  const occupation = new Map<string, number>()
  const kept: Allocation[] = []
  const broken: Allocation[] = []
  for (const line of source) {
    const cut = line.edgeIds.some(id => sealed.has(id) || !edges.some(edge => edge.id === id))
    if (cut) {
      broken.push(line)
    } else {
      kept.push(line)
      for (const id of line.edgeIds) occupation.set(id, (occupation.get(id) ?? 0) + 1)
    }
  }
  const rerouted = new Map<string, Allocation>()
  const reroutedFindings: Finding[] = []
  const failedFindings: Finding[] = []
  for (const line of broken) {
    const available = usable.filter(edge => (occupation.get(edge.id) ?? 0) < edge.quota)
    const path = shortestEdgePath(available, line.from, line.to, line.limit, penalty)
    if (!path) {
      failedFindings.push({ id: line.signalId, title: line.title, detail: line.from + ' → ' + line.to + ' 剩余线位或原线盘长度不足，接不齐。', value: '接不齐', tone: 'warn' })
      continue
    }
    for (const edge of path.edges) occupation.set(edge.id, (occupation.get(edge.id) ?? 0) + 1)
    rerouted.set(line.signalId, { ...line, edgeIds: path.edges.map(edge => edge.id), edgeLabels: path.edges.map(edge => edge.label), meters: path.meters })
    reroutedFindings.push({ id: line.signalId, title: line.title, detail: path.edges.map(edge => edge.label).join(' → '), value: path.meters + ' m', tone: 'good' })
  }
  const keptIds = new Set(kept.map(line => line.signalId))
  const plan = source.map(line => keptIds.has(line.signalId) ? line : rerouted.get(line.signalId)).filter((line): line is Allocation => Boolean(line))
  const findings: Finding[] = [
    ...kept.map(line => ({ id: line.signalId, title: line.title, detail: line.edgeLabels.join(' → '), value: '原样保留', tone: 'neutral' as const })),
    ...reroutedFindings,
    ...failedFindings,
  ]
  const complete = failedFindings.length === 0
  const result: Result = {
    headline: failedFindings.length ? failedFindings.length + ' 条断线接不齐，暂不签发' : '补线完成，可按当前交接签发',
    summary: '未经过封槽的线路原样保留并继续占槽；断线按剩余线位与原线盘可用长度重找备路，接不齐不签发。',
    metrics: [
      { label: '原样保留', value: String(kept.length), detail: '未经过封槽的线路' },
      { label: '改接备路', value: String(rerouted.size), detail: '占用剩余线位' },
      { label: '接不齐', value: String(failedFindings.length), detail: '接不齐不签发' },
    ],
    findings,
    plot: { title: '补线后线槽的占位与容量', unit: '根', variant: 'stack', marks: edges.map(edge => ({ label: edge.label, value: occupation.get(edge.id) ?? 0, limit: edge.quota })) },
  }
  return { result, plan, complete }
}
