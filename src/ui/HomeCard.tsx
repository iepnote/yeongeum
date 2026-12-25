import { useMemo } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { Rules } from '../engine/types'
import { summarizeHoldings } from '../engine/pension/holdings'
import { normWeights } from '../engine/simulate/montecarlo'
import { retentionProbability, simulateRetirement } from '../engine/pension/retirement'
import { estimateTeacherPension } from '../engine/pension/teacher'
import { diagnose } from '../engine/report/diagnostics'
import { salaryTableFor } from '../rules/salaryTables'
import { useStore } from '../store/useStore'
import { fmt만 } from './fmt'

const RULES = rulesJson as unknown as Rules

// 요약 홈 — 애플식 풀블리드 타일 스택 (light ↔ dark 교차, 색 전환이 곧 구분선)
export function HomeCard({ goTab }: { goTab: (tab: number) => void }) {
  const { assets, holdings, retirement, incomeSources, teacher, financialIncomeAnnual, propertyTaxBase, housePrice, preset, officialRank } = useStore()

  const s = useMemo(() => summarizeHoldings(holdings, RULES), [holdings])
  const result = useMemo(() => simulateRetirement(retirement, RULES, incomeSources), [retirement, incomeSources])
  const retention = useMemo(() => retentionProbability(retirement, RULES, incomeSources, {}), [retirement, incomeSources])
  const issues = useMemo(() => {
    const teacherEst = estimateTeacherPension(teacher, salaryTableFor(preset, officialRank), RULES.publicPensionTeacher)
    return diagnose(
      {
        holdings, retirement, retirementResult: result, incomeSources, financialIncomeAnnual, propertyTaxBase,
        voluntaryBaseSalary: teacherEst.currentIncomeMonthly, retireDate: teacher.retireDate, housePrice,
      },
      RULES,
    ).filter((f) => f.severity === 'crit' || f.severity === 'warn')
  }, [holdings, retirement, result, incomeSources, financialIncomeAnnual, propertyTaxBase, housePrice, teacher, preset, officialRank])

  const a = result.rows[0]
  const other = a.hpm + a.mutualAid + a.extra
  const regular = a.pub + a.extraPublic + a.priv - a.extraDraw + other
  const need = Math.max(0,a.tgt-regular)
  const gap = Math.max(0,need-a.poolDraw-a.extraDraw)
  const pct = a.tgt ? regular/a.tgt*100 : 0
  const money = (x:number)=> x.toLocaleString('ko-KR',{maximumFractionDigits:1})+'만 원'
  const parts: [string,number][] = [
    ['공적연금',a.pub+a.extraPublic],['사적연금 계획 인출',a.priv-a.extraDraw],
    ['주택연금·공제회·기타',other],['비상자금 사용',a.poolDraw],['사적연금 추가 인출',a.extraDraw],['충당 후 부족액',gap]]
  const hasGap = result.uncoveredAge !== null
  const start = retirement.publicStartAge ?? RULES.pensionOpenAge.publicPension
  // 퇴직과 공적연금 개시 사이에 공백이 있으면 개시 후 충당률도 함께 보여 준다
  const b = start > a.age ? result.rows.find(row => row.age === start) : undefined
  const pctAfter = b && b.tgt ? (b.pub + b.extraPublic + b.priv - b.extraDraw + b.hpm + b.mutualAid + b.extra) / b.tgt * 100 : 0
  const mu = normWeights(assets).reduce((v, w, i) => v + w * assets[i].mu, 0)
  return <main className="dashboard">
    <div className="dashHead"><div><div className="eyebrow">나의 은퇴 계획</div>
      <h1>{retirement.retireDate?.slice(0,4)}년, 만 {a.age}세에 은퇴하면</h1></div>
      <button onClick={()=>goTab(2)}>계획 수정 ↗</button></div>
    <section className="overview">
      <article className="focusBox">
        <h2>첫해 매월 확보한 금액</h2>
        <strong>{money(regular)}</strong>
        <p>월 목표 {money(a.tgt)}　·　{a.tgt ? pct.toFixed(1)+'% 충당':'목표 미입력'}</p>
        <div className="meter"><div style={{width:Math.min(100,pct)+'%'}}/></div>
        <p>{need>0.005?'매월 '+money(need)+' 추가 필요':'계획한 재원으로 첫해 목표 충당'}</p>
        {b && <p>공적연금이 시작되는 {start}세에는 목표의 {pctAfter.toFixed(1)}% 확보</p>}
        <small>퇴직 시점 금액 · 정기 인출 포함 · 공적연금 세금과 건강보험료 차감 전</small>
      </article>
      <article className="card breakdown"><h2>첫해 생활비 구성 <small>월 기준</small></h2>
        {parts.map(([key,x],i)=><div key={key} className={'line '+(i===3?'divide':'')}><span>{key}</span>
          <b style={{color:i===5 && x>0.005?'var(--crit)':undefined}}>{money(x)}</b></div>)}
      </article>
    </section>
    <div className="quick">
      <button onClick={()=>goTab(1)}>현재 연금계좌<b>{fmt만(s.tot)} 원</b><small>연금저축 + IRP ↗</small></button>
      <button onClick={()=>goTab(2)}>퇴직 시 사적연금<b>{fmt만(retirement.potInitial)} 원</b><small>{retirement.linked?'투자 예상 중앙값 · 연 '+mu.toFixed(1)+'% 가정':'직접 입력'} ↗</small></button>
      <button onClick={()=>goTab(2)}>공적연금 시작<b>{retirement.publicMonthly?start+'세':'금액 미입력'}</b><small>퇴직 기준 월 {money(retirement.publicMonthly)} ↗</small></button>
    </div>
    <section className="card">
      <div className="dashHead"><div><div className="eyebrow">장기 전망 · 고정 수익률 {retirement.potReturn}%</div>
      <h2>{hasGap?result.uncoveredAge+'세부터 생활비가 부족해요':retirement.endAge+'세까지 생활비를 충당해요'}</h2></div>
      <button className="primary" onClick={()=>goTab(2)}>조건 바꿔 보기</button></div>
      <p>{result.poolOutAge?result.poolOutAge+'세에 비상자금만으로 부족분을 채울 수 없어요.':'비상자금으로 부족분을 충당할 수 있어요.'}</p>
      <div className="divide line"><span>수익률이 해마다 달라지면</span><b>{retention.runs.toLocaleString()}회 중 {Math.round(retention.runs*retention.probRetained/100)}회 충족</b></div>
      <p className="note">사적연금 변동성 {retirement.potVol??10}% 가정 · {retirement.endAge}세까지 한 번도 미달하지 않은 경우입니다. 실제 성공 확률과 다를 수 있습니다.</p>
    </section>
    <button className="nextStep" onClick={()=>goTab(3)}><b>진단 {issues.length}건</b><span>{issues[0]?.title??'현재 경고가 없습니다'}</span>→</button>
  </main>
}
