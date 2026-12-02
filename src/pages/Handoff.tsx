import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../core/exports'
import { changedUsedSlots, voucherStatus } from '../core/handoffs'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import ResultPanel from '../components/ResultPanel'
import SectionHead from '../components/SectionHead'

export default function Handoff() {
  const { items, runs, role, handoffs } = useWorkspace()
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [closed, setClosed] = useState<string[]>([])
  const run = runs.find(row => row.id === selected) ?? runs[0]
  const signed = handoffs.find(handoff => handoff.runId === run?.id)
  const status = signed ? voucherStatus(signed, handoffs, runs, items) : undefined
  const stale = run && !signed ? changedUsedSlots(run, items) : undefined
  const slots = items.filter(item => item.values.type === '线槽')
  const incomplete = Boolean(run?.patch && !run.patch.complete)
  const exportBlocked = Boolean(signed && status?.unrecognizable && !signed.verifiedAt)
  function choose(id: string) {
    setSelected(id)
    setNote('')
    setError('')
    setClosed([])
  }
  function toggle(id: string) {
    setClosed(closed.includes(id) ? closed.filter(value => value !== id) : [...closed, id])
  }
  function patch() {
    if (!run) return
    const failure = workspace.patch(run.id, closed)
    setError(failure)
    if (!failure) {
      setSelected('')
      setClosed([])
    }
  }
  return <main>
    <SectionHead title={meta.modules[3]} hint="检查输入快照和演算结论，签发并导出交接凭证。" />
    {run ? <div className="work-grid">
      <div className="result-stack">
        <section className="panel"><h2>演算历史</h2><div className="run-list">{runs.map(row => <button key={row.id}
          className="run-choice" aria-pressed={run.id === row.id} onClick={() => choose(row.id)}>
          <strong>{row.scenario}{row.patch ? ' · 补线' : ''}</strong><small>{rowTime(row.at)} · {row.inputs.length} 条输入{row.patch ? (row.patch.complete ? ' · 已接齐' : ' · 接不齐') : ''}</small>
        </button>)}</div></section>
        <section className="panel">
          <div className="actions"><h2>交接凭证</h2><StatusPill tone={signed && !status?.superseded ? 'good' : 'neutral'}>{signed ? (status?.superseded ? '已被接替' : '已签发') : '待签发'}</StatusPill></div>
          {signed ? <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}{signed.verifiedAt ? ' · 已核实 ' + rowTime(signed.verifiedAt) : ''}</small></p> :
            <label className="field"><span>交接说明</span><textarea rows={3} disabled={role !== 'reviewer'} value={note} onChange={event => setNote(event.target.value)} /></label>}
          {!signed && stale === undefined && <p className="feedback" role="alert">这份演算来自旧版记录，无法核对线槽，请重新演算。</p>}
          {!signed && stale !== undefined && stale.length > 0 && <p className="feedback" role="alert">方案用到的线槽有改动（{stale.join('、')}），方案已失效，请重新演算。</p>}
          {!signed && incomplete && <p className="feedback" role="alert">还有断线接不齐，按约定不能签发。</p>}
          <div className="actions action-row">
            {!signed && <Button primary disabled={role !== 'reviewer' || incomplete || stale === undefined || stale.length > 0} onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>}
            <Button onClick={() => exportHandoff(run, signed)} disabled={!signed || role === 'reader' || exportBlocked}>导出凭证</Button>
          </div>
          {exportBlocked && <p>这份凭证认不出原槽，请先在凭证记录中核实再导出。</p>}
          {error && <p className="feedback" role="alert">{error}</p>}
          {!signed && role !== 'reviewer' && <p>请切换到复核员签发。</p>}
        </section>
        {signed && status && <section className="panel">
          <div className="actions"><h2>临时封槽补线</h2>
            {status.superseded ? <StatusPill tone="neutral">已被新凭证接替</StatusPill> :
              !status.usable ? <StatusPill tone="warn">认不出原槽 · 需核实</StatusPill> :
                <StatusPill tone="good">可按当前交接补线</StatusPill>}
          </div>
          {status.superseded ? <p>同一底稿已有更新的签发凭证，补线请改用当前交接。</p> :
            !status.usable ? <p>凭证中的部分线槽已不在记录内，核实后才能用于补线或导出。</p> :
              <>
                <p>布线班已按凭证铺线。勾选临时封闭的线槽后演算：未经过封槽的线路原样保留并占槽，断线用剩余线位和原线盘找备路，接不齐不签发。</p>
                <fieldset className="checklist"><legend>临时封闭的线槽</legend>
                  {slots.map(item => <label key={item.id}><input type="checkbox" checked={closed.includes(item.id)} onChange={() => toggle(item.id)} />{item.name}</label>)}
                </fieldset>
                <div className="actions"><Button primary disabled={role === 'reader'} onClick={patch}>补线演算</Button></div>
              </>}
        </section>}
      </div>
      <ResultPanel result={run.result} />
    </div> : <section className="empty">暂无结果。<Link className="app-link" to="/workbench">前往{meta.modules[2]}</Link></section>}
    {handoffs.length > 0 && <section className="panel voucher-panel">
      <h2>凭证记录</h2>
      <div className="run-list">{handoffs.map(handoff => {
        const voucher = voucherStatus(handoff, handoffs, runs, items)
        return <div key={handoff.runId} className="voucher-row">
          <button className="run-choice" aria-pressed={run?.id === handoff.runId} onClick={() => choose(handoff.runId)}>
            <strong>{voucher.run?.scenario ?? '演算已删除'}</strong>
            <small>{rowTime(handoff.at)} · {handoff.note}</small>
          </button>
          <div className="voucher-side">
            <StatusPill tone={voucher.superseded ? 'neutral' : 'good'}>{voucher.superseded ? '已被接替' : '当前交接'}</StatusPill>
            {voucher.unrecognizable && <StatusPill tone={handoff.verifiedAt ? 'good' : 'warn'}>{handoff.verifiedAt ? '已核实' : '需核实'}</StatusPill>}
            {voucher.unrecognizable && !handoff.verifiedAt && role === 'reviewer' &&
              <Button className="small-button" onClick={() => workspace.verify(handoff.runId)}>核实</Button>}
          </div>
        </div>
      })}</div>
    </section>}
  </main>
}
