import { useEffect, useMemo } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { Rules } from '../engine/types'
import { retentionProbability, simulateRetirement } from '../engine/pension/retirement'
import { estimateTeacherPension } from '../engine/pension/teacher'
import { diagnose, type Finding, type Severity } from '../engine/report/diagnostics'
import { computeFreshness, updateChecklist } from '../engine/freshness'
import { coupleNhis } from '../engine/nhis/couple'
import { salaryTableFor } from '../rules/salaryTables'
import { useStore } from '../store/useStore'
import { fmt만 } from './fmt'
import { Verdict } from './Verdict'

const RULES = rulesJson as unknown as Rules

const SEV_STYLE: Record<Severity, { label: string; color: string }> = {
  crit: { label: '경고', color: 'var(--crit)' },
  warn: { label: '주의', color: 'var(--warn)' },
  info: { label: '참고', color: 'var(--ink2)' },
  ok: { label: '양호', color: 'var(--good)' },
}
const SEV_ORDER: Severity[] = ['crit', 'warn', 'info', 'ok']

function Sev({ s }: { s: Severity }) {
  return (
    <span className="sev" style={{ color: SEV_STYLE[s].color }}>
      {SEV_STYLE[s].label}
    </span>
  )
}

// 심각도 순으로 묶은 항목 — 제목만 보이고, 누르면 설명과 할 일이 펼쳐진다
function FindingGroup({ title, items, empty }: { title: string; items: Finding[]; empty?: string }) {
  if (items.length === 0 && !empty) return null
  return (
    <section className="group">
      <h3>
        {title} <span>{items.length}</span>
      </h3>
      <div className="rows">
        {items.length === 0 && <div className="empty">{empty}</div>}
        {items.map((x) => (
          <details key={x.id} open={x.severity === 'crit'}>
            <summary>
              <Sev s={x.severity} />
              <span className="t">{x.title}</span>
            </summary>
            <div className="body in">
              {x.detail}
              {x.action && (
                <div className="todo">
                  <b>할 일</b>
                  {x.action}
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
    </section>
  )
}

export function ReportCard() {
  const { holdings, retirement, incomeSources, teacher, financialIncomeAnnual, propertyTaxBase, housePrice, setDiag, spouse, setSpouse, preset, officialRank } = useStore()

  const result = useMemo(() => simulateRetirement(retirement, RULES, incomeSources), [retirement, incomeSources])
  const retention = useMemo(() => retentionProbability(retirement, RULES, incomeSources, {}), [retirement, incomeSources])
  const teacherEst = useMemo(() => estimateTeacherPension(teacher, salaryTableFor(preset, officialRank), RULES.publicPensionTeacher), [teacher, preset, officialRank])
  const findings = useMemo(
    () =>
      diagnose(
        {
          holdings,
          retirement,
          retirementResult: result,
          incomeSources,
          financialIncomeAnnual,
          propertyTaxBase,
          voluntaryBaseSalary: teacherEst.currentIncomeMonthly,
          retireDate: teacher.retireDate,
          housePrice,
        },
        RULES,
      ),
    [holdings, retirement, result, incomeSources, financialIncomeAnnual, propertyTaxBase, housePrice, teacherEst, teacher.retireDate],
  )

  // 접힌 항목은 인쇄되지 않으므로, 인쇄하는 동안만 모두 펼쳤다가 되돌린다 (Ctrl+P 포함)
  useEffect(() => {
    let closed: HTMLDetailsElement[] = []
    const open = () => {
      closed = [...document.querySelectorAll<HTMLDetailsElement>('#report details:not([open])')]
      closed.forEach((d) => (d.open = true))
    }
    const restore = () => closed.forEach((d) => (d.open = false))
    window.addEventListener('beforeprint', open)
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('beforeprint', open)
      window.removeEventListener('afterprint', restore)
    }
  }, [])

  const bySev = (s: Severity) => findings.filter((x) => x.severity === s)
  const need = [...bySev('crit'), ...bySev('warn')]
  const rest = [...bySev('info'), ...bySev('ok')]

  // 은퇴~설계 종료 나이를 한 줄 막대로: 채워진 곳까지 목표 충당, 흰 눈금은 비상자금 소진
  const span = Math.max(retirement.endAge - retirement.startAge, 1)
  const at = (age: number) => Math.min(Math.max(((age - retirement.startAge) / span) * 100, 0), 100)

  const checklist = updateChecklist(
    computeFreshness({
      nowIso: new Date().toISOString(),
      holdings,
      pensionQueriedAt: teacher.pensionCalibration?.queriedAt,
      rulesYear: RULES.year,
    }),
  )
  const overdue = checklist.filter((c) => c.urgent).length

  return (
    <div id="report">
      <Verdict result={result} endAge={retirement.endAge}>
        <div aria-hidden="true">
          <div className="agebar">
            <i style={{ width: `${result.uncoveredAge ? at(result.uncoveredAge) : 100}%` }} />
            {result.poolOutAge && <b style={{ left: `${at(result.poolOutAge)}%` }} />}
          </div>
          <div className="agelabels">
            <span>{retirement.startAge}세</span>
            <span>{retirement.endAge}세</span>
          </div>
        </div>
        {(result.poolOutAge || result.uncoveredAge) && (
          <div className="ages">
            {result.poolOutAge && (
              <div>
                <b>{result.poolOutAge}세</b> <span>비상자금 소진</span>
              </div>
            )}
            {result.uncoveredAge && (
              <div>
                <b>{result.uncoveredAge}세</b> <span>목표 생활비 미달 시작</span>
              </div>
            )}
          </div>
        )}
        <small>
          목표 월 {fmt만(retirement.targetMonthly)} 원({retirement.startAge}세 기준) · {retirement.endAge}세까지 유지 확률{' '}
          {retention.probRetained.toFixed(0)}%
        </small>
      </Verdict>

      <div className="sevline">
        {SEV_ORDER.filter((s) => bySev(s).length > 0).map((s) => (
          <span key={s}>
            <Sev s={s} />
            <b>{bySev(s).length}건</b>
          </span>
        ))}
      </div>

      <div className="cols">
        <FindingGroup title="확인이 필요한 항목" items={need} empty="확인이 필요한 항목이 없습니다." />
        <div>
          <FindingGroup title="그 밖의 항목" items={rest} />

          <section className="group">
            <h3>설정과 점검</h3>
            <div className="rows">
              <details className="no-print">
                <summary>
                  <span className="t">진단에 쓰는 입력값</span>
                  <span className="r">금융소득 · 재산세 과표</span>
                </summary>
                <div className="body">
                  <div className="controls">
                    <div className="ctl">
                      <label>일반계좌 금융소득 (만/년)</label>
                      <input type="number" step={100} min={0} value={financialIncomeAnnual} onChange={(e) => setDiag({ financialIncomeAnnual: +e.target.value })} />
                    </div>
                    <div className="ctl">
                      <label>재산세 과표 (만원)</label>
                      <input type="number" step={1000} min={0} value={propertyTaxBase} onChange={(e) => setDiag({ propertyTaxBase: +e.target.value })} />
                    </div>
                  </div>
                </div>
              </details>

              <details>
                <summary>
                  <span className="t">부부 모드</span>
                  <span className="r">{spouse.enabled ? '사용 중' : '사용 안 함'}</span>
                </summary>
                <div className="body">
                  <div>배우자 정보를 넣으면 건보료와 피부양자 여부를 함께 판정합니다. 수령기(은퇴 후) 기준입니다.</div>
                  <div className="controls no-print" style={{ margin: '10px 0' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                      <input type="checkbox" checked={spouse.enabled} onChange={(e) => setSpouse({ enabled: e.target.checked })} />
                      부부 모드 사용
                    </label>
                    {spouse.enabled && (
                      <>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input type="checkbox" checked={spouse.isEmployee} onChange={(e) => setSpouse({ isEmployee: e.target.checked })} />
                          배우자 직장가입(재직)
                        </label>
                        {spouse.isEmployee && (
                          <div className="ctl">
                            <label>배우자 보수월액 (만)</label>
                            <input type="number" step={10} value={spouse.monthlySalary} onChange={(e) => setSpouse({ monthlySalary: +e.target.value })} />
                          </div>
                        )}
                        <div className="ctl">
                          <label>배우자 공적연금 (만/년, 현재가치)</label>
                          <input type="number" step={100} value={spouse.publicPensionAnnual} onChange={(e) => setSpouse({ publicPensionAnnual: +e.target.value })} />
                        </div>
                        <div className="ctl">
                          <label>배우자 재산 과표 (만)</label>
                          <input type="number" step={1000} value={spouse.propertyTaxBase} onChange={(e) => setSpouse({ propertyTaxBase: +e.target.value })} />
                        </div>
                      </>
                    )}
                  </div>
                  {spouse.enabled &&
                    (() => {
                      const won = 10000
                      const deflate = 1 / (retirement.inflFactorToRetire ?? 1) // 퇴직 시점 금액 → 현재가치 (현행 건보 룰과 기준 일치)
                      const r = coupleNhis(
                        {
                          label: '본인',
                          isEmployee: false,
                          monthlySalary: 0,
                          publicPensionAnnual: retirement.publicMonthly * 12 * deflate * won,
                          privatePensionAnnual: retirement.privateAnnual * won,
                          propertyTaxBase: propertyTaxBase * won,
                        },
                        {
                          label: '배우자',
                          isEmployee: spouse.isEmployee,
                          monthlySalary: spouse.monthlySalary * won,
                          publicPensionAnnual: spouse.publicPensionAnnual * won,
                          privatePensionAnnual: spouse.privatePensionAnnual * won,
                          propertyTaxBase: spouse.propertyTaxBase * won,
                        },
                        RULES.nhis,
                      )
                      return (
                        <>
                          <table>
                            <thead>
                              <tr>
                                <th>대상</th>
                                <th>부과 형태</th>
                                <th className="num">월 보험료</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.memberPremiums.map((m) => (
                                <tr key={m.label}>
                                  <td>{m.label}</td>
                                  <td>{m.role}</td>
                                  <td className="num">{fmt만(m.monthly / won)}원</td>
                                </tr>
                              ))}
                              <tr>
                                <td style={{ fontWeight: 700 }}>가구 합계</td>
                                <td></td>
                                <td className="num" style={{ fontWeight: 700 }}>
                                  {fmt만(r.totalMonthly / won)}원
                                </td>
                              </tr>
                            </tbody>
                          </table>
                          {r.notes.map((n) => (
                            <div key={n} style={{ fontSize: 12.5, marginTop: 4 }}>
                              · {n}
                            </div>
                          ))}
                        </>
                      )
                    })()}
                </div>
              </details>

              <details>
                <summary>
                  <span className="t">연 1회 갱신 체크리스트</span>
                  <span className="r" style={overdue ? { color: 'var(--crit)', fontWeight: 700 } : undefined}>
                    {overdue ? `기한 지남 ${overdue}` : '모두 최신'}
                  </span>
                </summary>
                <div className="body">
                  <div>리밸런싱일(1월 둘째 주말)에 한 번씩 점검하세요.</div>
                  <ul style={{ paddingLeft: 20, marginTop: 8 }}>
                    {checklist.map((c) => (
                      <li key={c.label} style={{ marginBottom: 4 }}>
                        {c.urgent && <b style={{ color: 'var(--crit)' }}>기한 지남 · </b>}
                        {c.label}{' '}
                        <span style={{ color: 'var(--muted)' }}>
                          —{' '}
                          {c.url ? (
                            <a href={c.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
                              {c.where}
                            </a>
                          ) : (
                            c.where
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </div>
          </section>
        </div>
      </div>

      <button className="no-print" onClick={() => window.print()}>
        리포트 인쇄 (PDF)
      </button>
      <div className="note">
        진단 가정 — 목표 월 {fmt만(retirement.targetMonthly)}({retirement.startAge}세 기준) · 공적 월 {fmt만(retirement.publicMonthly)} · 사적 연{' '}
        {fmt만(retirement.privateAnnual)} · 주택 월 {fmt만(retirement.housingMonthly)} · 비상자금 {retirement.reservePool.toLocaleString('ko-KR')}만
      </div>
      <div className="note">
        정보 제공용 규칙 기반 진단이며 투자자문·세무대리가 아닙니다. 실제 고지·부과액과 다를 수 있으며, 중요한 결정 전에는
        공단 조회와 전문가 상담을 우선하세요. (룰 기준연도 {RULES.year})
      </div>
    </div>
  )
}
