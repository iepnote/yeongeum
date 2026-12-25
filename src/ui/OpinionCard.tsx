import { useMemo } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { Rules } from '../engine/types'
import { retentionProbability, simulateRetirement } from '../engine/pension/retirement'
import { mutualAidFvAtRetire } from '../engine/pension/mutualAidFund'
import { monthsBetween } from '../engine/pension/teacher'
import { adviseRetirement, NO_SHORTFALL, type Advice } from '../engine/report/advisor'
import { useStore } from '../store/useStore'
import { fmt만 } from './fmt'
import { Verdict } from './Verdict'

const RULES = rulesJson as unknown as Rules

// 제목만 보이는 목록 — 누르면 본문이 펼쳐진다 (컴포넌트를 바깥에 두어 다시 그려도 펼침 상태가 유지됨)
function AdviceRows({ icon, title, items }: { icon: string; title: string; items: Advice[] }) {
  if (items.length === 0) return null
  return (
    <section className="group">
      <h3>
        <i aria-hidden="true">{icon}</i> {title} <span>{items.length}</span>
      </h3>
      <div className="rows">
        {items.map((a) => (
          <details key={a.title}>
            <summary>
              <span className="t">{a.title}</span>
            </summary>
            <div className="body">{a.text}</div>
          </details>
        ))}
      </div>
    </section>
  )
}

// 종합 의견 — 독립 탭. 대안을 실제 계산해 비교한 제안을 쉬운 말로 그룹핑해 보여준다
export function OpinionCard() {
  const { retirement, incomeSources, teacher, mutualAid, housePrice } = useStore()

  const base = useMemo(() => simulateRetirement(retirement, RULES, incomeSources), [retirement, incomeSources])
  const retention = useMemo(() => retentionProbability(retirement, RULES, incomeSources, {}), [retirement, incomeSources])
  const advices = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10)
    return adviseRetirement({
      retirement,
      incomeSources,
      mutualAidTotal: mutualAidFvAtRetire(mutualAid, teacher.retireDate, todayIso),
      payoutRatePct: mutualAid.payoutRatePct,
      rules: RULES,
      housePrice,
      mutualAidPlan: {
        monthsToRetire: Math.max(monthsBetween(todayIso, teacher.retireDate), 0),
        accrualRatePct: mutualAid.accrualRatePct,
        currentMonthly: mutualAid.monthlyContribution,
      },
    })
  }, [retirement, incomeSources, mutualAid, teacher.retireDate, housePrice])

  const actions = advices.filter((a) => a.kind === 'action')
  const goods = advices.filter((a) => a.kind === 'good')
  const infos = advices.filter((a) => a.kind === 'info')

  return (
    <div>
      <Verdict result={base} endAge={retirement.endAge}>
        <div className="stats">
          <div>
            <small>{retirement.endAge}세까지 유지 확률</small>
            <strong>{retention.probRetained.toFixed(0)}%</strong>
            <small>수익률 변동 반영 시</small>
          </div>
          <div>
            <small>목표 생활비</small>
            <strong>월 {fmt만(retirement.targetMonthly)}</strong>
            <small>
              {retirement.startAge}세 기준 · 현재 가치로 {fmt만(retirement.targetMonthlyToday ?? retirement.targetMonthly)}
            </small>
          </div>
        </div>
      </Verdict>

      {actions.length > 0 && (
        <section className="group">
          <h3>
            <i aria-hidden="true">💡</i> 이렇게 바꿔보세요 <span>{actions.length}</span>
          </h3>
          <div className="advice">
            {actions.map((a, i) => (
              <details key={a.title}>
                <summary>
                  <span className="n">{i + 1}</span>
                  <span className="t">{a.title}</span>
                  {a.effect && (
                    <span className="fx">
                      <small>{a.effect.label}</small>
                      <span>
                        {a.effect.from && <span className="was">{a.effect.from} → </span>}
                        <b className={a.effect.to === NO_SHORTFALL ? 'good' : undefined}>{a.effect.to}</b>
                      </span>
                    </span>
                  )}
                </summary>
                <div className="body">{a.text}</div>
              </details>
            ))}
          </div>
        </section>
      )}
      <AdviceRows icon="✅" title="잘 되어 있어요" items={goods} />
      <AdviceRows icon="📌" title="알아두세요" items={infos} />
      <div className="note">
        정보 제공용이며 투자자문이 아닙니다. 각 제안은 해당 가정만 바꾼 시뮬레이션을 돌려 현재 설정과 비교한 결과입니다. 실행 전
        공단·공제회 확인과 전문가 상담을 권하며, 자산 배분 변경은 원칙 문서 개정 절차(연 1회 리밸런싱일)를 따르는 것이 좋습니다.
      </div>
    </div>
  )
}
