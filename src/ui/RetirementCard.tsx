import { ageAt, validDate } from '../engine/plan'
import { retireContext } from './retireContext'
import { useMemo, useState } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { RetirementInput, Rules } from '../engine/types'
import { affordableMonthly, compareHousingPension, deflateResult, retentionProbability, simulateRetirement, type RetirementResult } from '../engine/pension/retirement'
import { useStore } from '../store/useStore'
import { RetirementChart } from './RetirementChart'
import { fmt만 } from './fmt'

const RULES = rulesJson as unknown as Rules

const DETAIL_FIELDS: [keyof RetirementInput, string, number][] = [
  ['inflation', '물가상승률 %/년', 0.1],
  ['potInitial', '사적연금 잔액 (만, 은퇴 시점)', 1000],
  ['privateAnnual', '사적 연수령 (만/년)', 100],
  ['privateStartAge', '사적연금 개시 나이', 1],
  ['potReturn', '사적 운용 %/년', 0.5],
  ['housingMonthly', '주택연금 (만/월)', 5],
  ['housingStartAge', '주택연금 개시 나이', 1],
  ['reservePool', '비상자금: 공제회+ISA (만)', 500],
]

function summaryTiles(r: RetirementResult, endAge: number) {
  const sum = (row: RetirementResult['rows'][0]) =>
    row.pub + row.extraPublic + row.priv + row.hpm + row.mutualAid + row.extra + row.poolDraw
  return { sum, poolOut: r.poolOutAge ? `${r.poolOutAge}세` : `${endAge}세+ 유지`, uncovered: r.uncoveredAge }
}

export function RetirementCard() {
  const { retirement, setRetirement, teacher, incomeSources, scenarios, saveScenario, loadScenario, deleteScenario, birthYear } =
    useStore()

  // 목표 생활비 이원화: 현재 기준 입력 → 은퇴년 기준으로 물가 환산해 엔진 값(targetMonthly) 동기화
  const {retireYear,inflFactor} = retireContext(birthYear,retirement)
  const targetToday = retirement.targetMonthlyToday ?? Math.round(retirement.targetMonthly / inflFactor)
  const setTargetToday = (v:number,inflation=retirement.inflation) => setRetirement({targetMonthlyToday:v,inflation})
  // '현재 기준' 금액은 기준연도 가치로 고정된다. 해가 지나면 사용자가 올해 가치로 옮길 수 있다 (퇴직 시점 금액은 그대로)
  const thisYear = new Date().getFullYear()
  const baseYear = retirement.baseYear ?? thisYear
  const rebase = () => {
    const k = Math.pow(1 + retirement.inflation / 100, thisYear - baseYear)
    const linkedPublic = retirement.publicMode === 'teacher' || retirement.publicMode === 'nps'
    setRetirement({baseYear:thisYear,targetMonthlyToday:+(targetToday*k).toFixed(2),...(linkedPublic?{}:{publicToday:+((retirement.publicToday??0)*k).toFixed(2)})})
  }
  function editDates(birthDate:string,retireDate:string,el:HTMLInputElement,prev:string) {
    if(birthDate===retirement.birthDate && retireDate===retirement.retireDate)return
    const age=ageAt(birthDate,retireDate)
    if(validDate(birthDate)&&validDate(retireDate)&& (retirement.isNps||retireDate>teacher.appointedDate)&&age>=18&&age<=95&&+retireDate.slice(0,4)>=new Date().getFullYear())
      setRetirement({birthDate,retireDate})
    else {el.value=prev;alert('임용일 다음의 퇴직일과 만 18~95세 범위, 올해 이후 연도를 확인해 주세요.')}
  }
  const [showHousingCompare, setShowHousingCompare] = useState(false)
  const [scenName, setScenName] = useState('')
  const [compareIds, setCompareIds] = useState<string[]>([]) // 나란히 비교할 시나리오 (최대 2)

  const potVol = retirement.potVol ?? 10 // 사적연금 수익률 변동성 %/년 (몬테카를로 모드)
  const [realView, setRealView] = useState(false) // 실질가치(은퇴년 기준) 보기 — 물가 착시 제거
  const nominalResult = useMemo(() => simulateRetirement(retirement, RULES, incomeSources), [retirement, incomeSources])
  const result = useMemo(() => (realView ? deflateResult(nominalResult, retirement) : nominalResult), [realView, nominalResult, retirement])
  const retention = useMemo(
    () => retentionProbability(retirement, RULES, incomeSources, { potVol }),
    [retirement, incomeSources, potVol],
  )
  const housingCmp = useMemo(
    () => (showHousingCompare ? compareHousingPension(retirement, RULES, incomeSources) : null),
    [showHousingCompare, retirement, incomeSources],
  )

  const affordable = useMemo(()=>affordableMonthly(retirement,RULES,incomeSources),[retirement,incomeSources])
  const rows = result.rows
  const peak = Math.max(1,...rows.map(row=>row.potBalance+row.reserveBalance))
  const first = rows[0]
  const pubStart = retirement.publicStartAge ?? RULES.pensionOpenAge.publicPension
  const row65 = rows.find((r) => r.age === pubStart) ?? first
  const { sum } = summaryTiles(result, retirement.endAge)

  return (
    <div className="card">
      <h2>
        은퇴 설계 시뮬레이터 ({retirement.startAge}세~{retirement.endAge}세)
      </h2>
      <div className="controls" style={{ marginBottom: 14 }}>
        <div className="ctl">
          <label>생년월일</label>
          <input aria-label="생년월일" type="date" key={retirement.birthDate} defaultValue={retirement.birthDate} onBlur={e=>editDates(e.target.value,retirement.retireDate??'',e.target,retirement.birthDate??'')}/>
        </div>
        <div className="ctl">
          <label>퇴직 예정일</label>
          <input aria-label="퇴직 예정일" type="date" key={retirement.retireDate} defaultValue={retirement.retireDate} onBlur={e=>editDates(retirement.birthDate??'',e.target.value,e.target,retirement.retireDate??'')}/>
        </div>
        <div className="ctl">
          <label>목표 생활비 (만/월, {baseYear}년 가치)</label>
          <input type="number" step={10} value={targetToday} onChange={(e) => setTargetToday(+e.target.value)} />
        </div>
        <div className="ctl">
          <label>→ 은퇴년({retireYear}년) 기준</label>
          <div style={{ padding: '5px 7px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {(targetToday * inflFactor).toLocaleString('ko-KR',{maximumFractionDigits:2})}만 원/월
          </div>
        </div>
        <div className="ctl">
          <label>월 공적연금 · {baseYear}년 가치 만원</label>
          <input type="number" step="any" value={+(retirement.publicToday??0).toFixed(2)} onChange={e=>setRetirement({publicMode:'manual',publicToday:+e.target.value})}/>
        </div>
        <div className="ctl">
          <label>공적연금 시작 나이</label>
          <input type="number" key={pubStart} defaultValue={pubStart} min={40} max={100} onBlur={e=>{if(!e.target.value||!e.target.validity.valid)e.target.value=String(pubStart);else if(+e.target.value!==pubStart)setRetirement({publicMode:'manual',publicStartAge:+e.target.value})}}/>
        </div>
      </div>
      <p className="note">
        <span className="badge" style={{ marginLeft: 0, marginRight: 6 }}>공적연금 · {retirement.publicMode==='teacher'?'공무원연금 연결':retirement.publicMode==='nps'?'국민연금 연결':'직접 입력'}</span>
        {(retirement.publicMode === 'teacher' || retirement.publicMode === 'nps') && '금액이나 개시 나이를 직접 고치면 연결이 해제됩니다.'}
      </p>
      {baseYear < thisYear && <div className="notice"><span>목표 생활비와 공적연금은 {baseYear}년 가치로 입력된 금액입니다.</span>
        <button onClick={rebase}>{thisYear}년 가치로 환산</button></div>}
      <div className="notice">
        <label><input type="checkbox" checked={!!retirement.linked} onChange={e=>setRetirement({linked:e.target.checked})}/> 내 자산과 자동 연결</label>
        <span>퇴직 시 사적연금 {fmt만(retirement.potInitial)} 원 · {retirement.linked?'예상 중앙값':'직접 입력'}</span>
      </div>
      <details style={{ marginBottom: 14 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--ink2)', fontWeight: 600 }}>
          상세 가정 — 물가 {retirement.inflation}% · 사적 {(retirement.potInitial / 10000).toFixed(1)}억/연 {retirement.privateAnnual.toLocaleString('ko-KR')}만(운용 {retirement.potReturn}%) · 주택 {retirement.housingMonthly}만({retirement.housingStartAge}세~) · 비상자금 {(retirement.reservePool / 10000).toFixed(2)}억
        </summary>
        <div className="controls" style={{ marginTop: 10 }}>
          {DETAIL_FIELDS.map(([key, label, step]) => (
            <div className="ctl" key={key}>
              <label>{label}</label>
              <input
                disabled={key==='potInitial' && retirement.linked} type="number" step={step} value={(retirement[key] as number | undefined) ?? Math.max(55,retirement.startAge)}
                onChange={(e) =>
                  key === 'inflation' ? setTargetToday(targetToday, +e.target.value) : setRetirement({ [key]: +e.target.value })
                }
              />
            </div>
          ))}
        </div>
        <div className="controls">
          <label><input type="checkbox" checked={retirement.allowExtra!==false} onChange={e=>setRetirement({allowExtra:e.target.checked})}/> 비상자금 소진 후 사적연금 추가 인출 허용 (개시 이후)</label>
          <label>사적연금 과세 가정<select value={retirement.taxChoice??'separate'} onChange={e=>setRetirement({taxChoice:e.target.value==='estimate'?'estimate':'separate'})}>
            <option value="separate">한도 초과 시 분리과세</option><option value="estimate">종합과세와 비교해 낮은 추정액</option></select></label>
          {retirement.taxChoice==='estimate'&&<label>다른 종합소득 과세표준 (연 만원) <input type="number" min={0} value={retirement.otherTaxBase??0} onChange={e=>setRetirement({otherTaxBase:Math.max(0,+e.target.value)})}/></label>}
        </div>
      </details>

      <div className="tiles">
        <div className="tile">
          <div className="k">
            {pubStart>retirement.startAge ? '공백기 첫해' : '은퇴 첫해'} 월 충당액
          </div>
          <div className="v">{fmt만(sum(first))}</div>
          <div className="d">목표 {fmt만(first.tgt)}</div>
        </div>
        <div className="tile">
          <div className="k">{row65.age}세 월 충당액</div>
          <div className="v accent1">{fmt만(sum(row65))}</div>
          {row65.suspended > 0.005 && <div className="d down">지급정지 −{fmt만(row65.suspended)}/월 반영</div>}
        </div>
        <div className="tile">
          <div className="k">비상자금 고갈</div>
          <div className="v" style={{ color: result.poolOutAge ? 'var(--crit)' : 'var(--good)' }}>
            {result.poolOutAge ? `${result.poolOutAge}세` : `${retirement.endAge}세+ 유지`}
          </div>
          <div className="d">
            {result.uncoveredAge ? (
              <span className="down">{result.uncoveredAge}세부터 목표 미달</span>
            ) : (
              `${retirement.endAge}세까지 목표 충당`
            )}
          </div>
        </div>
        <div className="tile">
          <div className="k">85세 잔여 자산</div>
          <div className="v">{result.bal85 === null ? '—' : (result.bal85 / 10000).toFixed(2) + '억'}</div>
          <div className="d">비상자금 + 사적연금 잔액</div>
        </div>
        <div className="tile">
          <div className="k">{retirement.endAge}세 생활비 충족 비율</div>
          <div className="v" style={{ color: retention.probRetained >= 80 ? 'var(--good)' : retention.probRetained >= 60 ? 'var(--warn)' : 'var(--crit)' }}>
            {retention.probRetained.toFixed(1)}%
          </div>
          <div className="d">
            몬테카를로 {retention.runs.toLocaleString('ko-KR')}회 · 사적 변동성 ±
            <input
              type="number" step={1} min={0} max={30} value={potVol}
              onChange={(e) => setRetirement({potVol:+e.target.value})}
              style={{ width: 44, padding: '1px 4px', fontSize: 11.5 }}
            />
            %
          </div>
        </div>
      </div>
      <div className="controls no-print" style={{ marginBottom: 4 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={realView} onChange={(e) => setRealView(e.target.checked)} />
          실질가치로 보기 ({retirement.startAge}세 시점 구매력 기준 — 물가 착시 제거)
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={retirement.sweepSurplus ?? false} onChange={(e) => setRetirement({ sweepSurplus: e.target.checked })} />
          남는 생활비를 비상자금에 적립 (목표 초과 수입을 ISA 등에 재투자 가정)
        </label>
        {realView && (
          <span style={{ fontSize: 12.5, color: 'var(--ink2)' }}>
            물가연동 항목(목표·공적)은 평평해지고, 명목 고정 재원(사적·주택)의 침식이 그대로 보입니다
          </span>
        )}
      </div>
      <div className="notice"><span>{baseYear}년 구매력으로 {retirement.endAge}세까지 충당 가능한 월 생활비</span>
        <b>{(Math.floor(affordable*10)/10).toLocaleString('ko-KR')}만 원</b>
        <small>고정 수익률과 현재 인출 순서를 적용한 추정치입니다. 다른 세금과 의료비 변동은 제외됩니다.</small></div>
      <RetirementChart result={result} />
      <div className="legend" style={{ marginTop: 8 }}>
        <span>
          <span className="sw" style={{ background: 'var(--s1)' }} />
          주 공적연금 (물가연동)
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s1b)' }} />
          국민연금 등 병행 공적
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s2)' }} />
          사적연금 (세후)
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s3)' }} />
          주택연금 (비과세)
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s6)' }} />
          공제회 분할급여 (분리과세)
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s5)' }} />
          추가 수입원 (세후)
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--s4)' }} />
          비상자금 인출
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--ink)' }} />
          목표 생활비 ({realView ? '실질' : '명목'})
        </span>
      </div>

      <div className="controls" style={{ marginTop: 14 }}>
        <details style={{width:'100%'}}>
          <summary>나이별 남은 자산과 부족액 보기</summary>
          <p className="note">연말 기준 · 단위 만원 · <span className="sw" style={{ background: 'var(--s1)' }} />사적연금 <span className="sw" style={{ background: 'var(--good)', marginLeft: 8 }} />비상자금</p>
          <div style={{overflowX:'auto'}}><table style={{minWidth:480}}>
            <thead><tr><th>나이</th><th>잔액 추이</th><th>사적연금</th><th>비상자금</th><th>월 부족액</th></tr></thead>
            <tbody>{rows.map(row=><tr key={row.age}><td>{row.age}세</td><td style={{width:'35%'}}>
              <div className="allocbar" style={{height:10,margin:0}}>
                <div style={{minWidth:0,width:100*row.potBalance/peak+'%',background:'var(--s1)'}}/>
                <div style={{minWidth:0,width:100*row.reserveBalance/peak+'%',background:'var(--good)'}}/>
              </div></td><td className="num">{Math.round(row.potBalance).toLocaleString()}</td><td className="num">{Math.round(row.reserveBalance).toLocaleString()}</td>
              <td className="num">{Math.max(0,row.tgt-sum(row)).toFixed(1)}</td></tr>)}</tbody>
          </table></div></details>
        <button onClick={() => setShowHousingCompare((v) => !v)}>
          {showHousingCompare ? '주택연금 O/X 비교 닫기' : '주택연금 O/X 비교'}
        </button>
        <div className="ctl">
          <label>시나리오 이름</label>
          <input type="text" value={scenName} onChange={(e) => setScenName(e.target.value)} placeholder="예: 재취업 없음" />
        </div>
        <button
          onClick={() => {
            if (scenName.trim()) {
              saveScenario(scenName.trim())
              setScenName('')
            }
          }}
        >
          현재 가정을 시나리오로 저장
        </button>
      </div>

      {housingCmp && (
        <div style={{ marginTop: 12 }}>
          <table className="cmp">
            <thead>
              <tr>
                <th></th>
                <th className="num">주택연금 O ({fmt만(retirement.housingMonthly)}/월)</th>
                <th className="num">주택연금 X</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>비상자금 고갈</td>
                <td className="num">{housingCmp.on.poolOutAge ? `${housingCmp.on.poolOutAge}세` : '유지'}</td>
                <td className="num">{housingCmp.off.poolOutAge ? `${housingCmp.off.poolOutAge}세` : '유지'}</td>
              </tr>
              <tr>
                <td>목표 미달 시작</td>
                <td className="num">{housingCmp.on.uncoveredAge ? `${housingCmp.on.uncoveredAge}세` : '없음'}</td>
                <td className="num">{housingCmp.off.uncoveredAge ? `${housingCmp.off.uncoveredAge}세` : '없음'}</td>
              </tr>
              <tr>
                <td>85세 잔여 자산</td>
                <td className="num">{housingCmp.on.bal85 === null ? '—' : (housingCmp.on.bal85 / 10000).toFixed(2) + '억'}</td>
                <td className="num">{housingCmp.off.bal85 === null ? '—' : (housingCmp.off.bal85 / 10000).toFixed(2) + '억'}</td>
              </tr>
              <tr>
                <td>{retirement.endAge}세 잔여 자산</td>
                <td className="num">{((housingCmp.on.potEnd + housingCmp.on.poolEnd) / 10000).toFixed(2)}억</td>
                <td className="num">{((housingCmp.off.potEnd + housingCmp.off.poolEnd) / 10000).toFixed(2)}억</td>
              </tr>
            </tbody>
          </table>
          <div className="note">주택 자산 가치·상속은 이 비교에 포함되지 않습니다.</div>
        </div>
      )}

      {scenarios.length > 0 && (
        <div style={{ marginTop: 12, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>저장된 시나리오</th>
                <th>저장일</th>
                <th className="num">비상자금 고갈</th>
                <th className="num">85세 잔여</th>
                <th>비교</th>
                <th style={{ width: 140 }}></th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map((sc) => {
                const r = simulateRetirement(sc.retirement, RULES, sc.incomeSources)
                return (
                  <tr key={sc.id}>
                    <td>{sc.name}</td>
                    <td>{sc.savedAt.slice(0, 10)}</td>
                    <td className="num">{r.poolOutAge ? `${r.poolOutAge}세` : '유지'}</td>
                    <td className="num">{r.bal85 === null ? '—' : (r.bal85 / 10000).toFixed(2) + '억'}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={compareIds.includes(sc.id)}
                        onChange={(e) =>
                          setCompareIds(e.target.checked ? [...compareIds, sc.id].slice(-2) : compareIds.filter((x) => x !== sc.id))
                        }
                      />
                    </td>
                    <td>
                      <button style={{ padding: '4px 9px', marginRight: 6 }} onClick={() => loadScenario(sc.id)}>
                        불러오기
                      </button>
                      <button style={{ padding: '4px 9px' }} onClick={() => deleteScenario(sc.id)}>
                        삭제
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {compareIds.length > 0 && (
            <table className="cmp" style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th></th>
                  <th className="num">현재 가정</th>
                  {compareIds.map((id) => (
                    <th key={id} className="num">
                      {scenarios.find((s) => s.id === id)?.name ?? '?'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const cols = [
                    { inp: retirement, ext: incomeSources, res: nominalResult },
                    ...compareIds
                      .map((id) => scenarios.find((s) => s.id === id))
                      .filter((s): s is NonNullable<typeof s> => !!s)
                      .map((s) => ({ inp: s.retirement, ext: s.incomeSources, res: simulateRetirement(s.retirement, RULES, s.incomeSources) })),
                  ]
                  const rows: [string, (c: (typeof cols)[0]) => string][] = [
                    ['목표 생활비 (은퇴년)', (c) => `${fmt만(c.inp.targetMonthly)}/월`],
                    ['공적연금', (c) => `${fmt만(c.inp.publicMonthly)}/월`],
                    ['주택연금', (c) => `${fmt만(c.inp.housingMonthly)}/월`],
                    ['추가 수입원', (c) => `${c.ext.length}건`],
                    ['비상자금 고갈', (c) => (c.res.poolOutAge ? `${c.res.poolOutAge}세` : '유지')],
                    ['목표 미달 시작', (c) => (c.res.uncoveredAge ? `${c.res.uncoveredAge}세` : '없음')],
                    ['85세 잔여', (c) => (c.res.bal85 === null ? '—' : (c.res.bal85 / 10000).toFixed(2) + '억')],
                    [`${retirement.endAge}세 유지 확률`, (c) => `${retentionProbability(c.inp, RULES, c.ext, {}).probRetained.toFixed(0)}%`],
                  ]
                  return rows.map(([label, fn]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      {cols.map((c, i) => (
                        <td key={i} className="num">
                          {fn(c)}
                        </td>
                      ))}
                    </tr>
                  ))
                })()}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="note">
        <b>공적연금 소득세, 건강보험료, 재취업 근로소득세는 차감하지 않았습니다.</b>
      </div>
      <details className="more">
        <summary>계산 기준 보기</summary>
        <ul>
          <li>가정을 바꾸면 바로 다시 계산합니다.</li>
          <li>공적연금은 물가연동, 사적·주택연금은 명목 고정으로 계산합니다.</li>
          <li>연 단위 모델이라 첫해도 12개월로 가정합니다.</li>
          <li>월 충당액에는 비상자금과 추가 인출이 포함됩니다.</li>
          <li>사적연금은 최소 55세와 설정한 개시 나이 중 늦은 시점부터 인출합니다.</li>
          <li>연간 인출 전액을 과세 대상으로 보고, 1,500만원을 넘으면 선택한 방식을 적용합니다.</li>
          <li>비과세 원금·퇴직금 재원·개인별 연금수령 한도는 별도로 확인하세요.</li>
          <li>주택연금 비교의 "X"는 다른 가정을 그대로 두고 주택연금만 0으로 계산합니다 (원칙 문서 §9: 조기 개시 방침).</li>
        </ul>
      </details>
    </div>
  )
}
