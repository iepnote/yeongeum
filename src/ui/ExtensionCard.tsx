import { useMemo } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { Rules } from '../engine/types'
import { extYearsByBirth, simulateExtension } from '../engine/pension/extension'
import { baseSalaryOf, estimateTeacherPension, gradeAtYear } from '../engine/pension/teacher'
import { salaryTableFor } from '../rules/salaryTables'
import { useStore } from '../store/useStore'
import { ageAt } from '../engine/plan'
import { fmt만 } from './fmt'

const RULES = rulesJson as unknown as Rules

const fmt원 = (v: number) => Math.round(v).toLocaleString('ko-KR') + '원'
const fmt억 = (v: number) => (v / 1e8).toFixed(2) + '억'
const fmt부호억 = (v: number) => (v >= 0 ? '+' : '−') + fmt억(Math.abs(v))

// 검토안의 출생연도별 단계 (표시용)
const COHORTS = [
  { label: '1968~69년생', from: 1968, to: 1969, years: 1 },
  { label: '1970~71년생', from: 1970, to: 1971, years: 2 },
  { label: '1972~73년생', from: 1972, to: 1973, years: 3 },
  { label: '1974~75년생', from: 1974, to: 1975, years: 4 },
  { label: '1976년생 이후', from: 1976, to: 9999, years: 5 },
]

export function ExtensionCard() {
  const { teacher, birthYear, preset, officialRank, extension, setExtension, retirement, setRetirement, incomeSources, setIncomeSources } = useStore()
  const isPublic = preset === 'teacher' || preset === 'official'
  const SALARY = useMemo(() => (isPublic ? salaryTableFor(preset, officialRank) : null), [isPublic, preset, officialRank])
  const est = useMemo(
    () => (SALARY ? estimateTeacherPension(teacher, SALARY, RULES.publicPensionTeacher) : null),
    [teacher, SALARY],
  )

  if (!SALARY || !est) {
    return (
      <div className="card">
        <h2>
          정년연장 시나리오 <span className="hint">검토안 · 미확정</span>
        </h2>
        <div className="note">
          현재 보도된 검토안은 <b>공무원·공공기관 우선 적용</b>입니다 (대기업·중견기업은 추후 확대 예정 수준의
          언급만 있음). 이 계산기는 공무원연금 엔진을 사용하므로, "공적연금" 탭에서 직업을 교사 또는
          일반직 공무원으로 선택하면 계산됩니다.
        </div>
      </div>
    )
  }

  const retireYear = new Date(teacher.retireDate).getUTCFullYear()
  const currentRetireAge = ageAt(retirement.birthDate??birthYear+'-01-01',teacher.retireDate)
  const extYears = extYearsByBirth(birthYear)
  // 직전 임금 = 퇴직 시점 호봉의 기준소득월액 (현재 봉급표 평가). 수동값(override)이 있으면 우선
  const lastIncomeAuto = baseSalaryOf(gradeAtYear(teacher, retireYear), SALARY) * est.allowanceFactorUsed
  const lastIncome = extension.wageOverride > 0 ? extension.wageOverride : lastIncomeAuto
  const pension0 = extension.pensionOverride > 0 ? extension.pensionOverride : est.pensionMonthly

  const r = simulateExtension(
    {
      retireYear,
      currentRetireAge,
      openAge: est.openAge,
      pensionMonthly: pension0,
      lastIncomeMonthly: lastIncome,
      serviceYearsAtRetire: est.serviceYears,
      extYears,
      wagePct: extension.wagePct,
      accrue: extension.accrue,
      rehireMonths: extension.rehireMonths,
      rehireMonthly: extension.rehireMonthly,
      horizonAge: extension.horizonAge,
    },
    RULES.publicPensionTeacher,
    RULES,
  )

  const incomeGapYears = Math.max(est.openAge - currentRetireAge, 0)
  const retireAgeExt = currentRetireAge + extYears

  // 연장 시나리오를 은퇴 시뮬레이터에 반영: 은퇴 나이·목표 생활비 재동기화(RetirementCard와 동일 방식)·
  // 공적연금 명목 환산·재고용 수입원. 재고용 지급정지는 시뮬레이터가 자체 반영(retirement.ts)하므로 세전 그대로 넘긴다
  const applyToSimulator = () => {
    setRetirement({
      startAge: retireAgeExt,
      publicMode:'manual',
      // 봉급표 추정액은 제도 기준연도 가치 → 계획의 기준연도 가치로 옮겨 저장
      publicToday:(r.pensionExtMonthly / 10000) * Math.pow(1 + retirement.inflation / 100, (retirement.baseYear ?? RULES.year) - RULES.year),
      publicStartAge: r.pensionStartExt,
    })
    const rest = incomeSources.filter((s) => s.id !== 'ext-rehire')
    if (extension.rehireMonths > 0) {
      // 연 단위 시뮬레이터라 개월수는 1년차 월액으로 환산해 총액을 보존 (12개월 초과분은 연수로 확장)
      const years = Math.max(Math.ceil(extension.rehireMonths / 12), 1)
      rest.push({
        id: 'ext-rehire',
        label: '정년연장 재고용',
        kind: 'work',
        monthlyAmount: Math.round((extension.rehireMonthly / 10000) * (extension.rehireMonths / (12 * years))),
        startAge: retireAgeExt,
        endAge: retireAgeExt + years - 1,
        inflationLinked: false,
      })
    }
    setIncomeSources(rest)
  }

  return (
    <div className="card">
      <h2>
        정년연장 시나리오 — 연장하면 얼마나 이득일까
        <span className="hint">
          검토안 · <b>법제화 전 미확정</b> · 세전 · 현재가치
        </span>
      </h2>

      <div className="note" style={{ marginBottom: 4 }}>
        출생연도별 연장:{' '}
        {COHORTS.map((c) => (
          <span key={c.label} style={birthYear >= c.from && birthYear <= c.to ? { color: 'var(--good)', fontWeight: 700 } : undefined}>
            {c.label} +{c.years}년{c.years < 5 ? ' · ' : ''}
          </span>
        ))}
        {extYears === 0 && <b> — {birthYear}년생은 검토안 적용 대상(1968년생~)이 아닙니다.</b>}
      </div>
      <details className="more" style={{ marginTop: 0, marginBottom: 12 }}>
        <summary>검토안 요지 보기</summary>
        <ul>
          <li>정부 검토안(2026-08 보도) 기준이며, 공무원·공공기관에 우선 적용됩니다.</li>
          <li>출생연도별로 단계적으로 연장합니다.</li>
          <li>
            연장 기간 보수는 <b>직전 임금의 약 70%</b>입니다(60세 정점 후 임금피크).
          </li>
          <li>
            퇴직 후 <b>1년 최저임금 수준 재고용 선택권</b>이 있습니다.
          </li>
        </ul>
      </details>

      <div className="controls" style={{ marginBottom: 14 }}>
        <div className="ctl">
          <label>출생연도</label>
          <input type="number" step={1} min={1950} max={2000} value={birthYear} readOnly title="생활비 계획에서 생년월일을 수정하세요" />
        </div>
        <div className="ctl">
          <label>연장 연수 (검토안 자동)</label>
          <input type="number" value={extYears} disabled />
        </div>
        <div className="ctl">
          <label>직전 세전 월소득 (원 — 자동 {fmt원(lastIncomeAuto)})</label>
          <input
            type="number" step={100000} min={0} style={{ width: 120 }} placeholder="자동"
            value={extension.wageOverride || ''}
            onChange={(e) => setExtension({ wageOverride: +e.target.value || 0 })}
          />
        </div>
        <div className="ctl">
          <label>예상 연금월액 (원 — 자동 {fmt원(est.pensionMonthly)})</label>
          <input
            type="number" step={100000} min={0} style={{ width: 120 }} placeholder="자동"
            value={extension.pensionOverride || ''}
            onChange={(e) => setExtension({ pensionOverride: +e.target.value || 0 })}
          />
        </div>
        <div className="ctl">
          <label>연장 기간 지급률 (%)</label>
          <input type="number" step={5} min={30} max={100} value={extension.wagePct} onChange={(e) => setExtension({ wagePct: +e.target.value })} />
        </div>
        <div className="ctl">
          <label>연금 재직 산입 (검토안 미명시)</label>
          <select value={extension.accrue ? '1' : '0'} onChange={(e) => setExtension({ accrue: e.target.value === '1' })}>
            <option value="1">산입 가정 (36년 상한 적용)</option>
            <option value="0">산입 안 됨 가정</option>
          </select>
        </div>
        <div className="ctl">
          <label>재고용 (개월 / 원·월)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input type="number" step={1} min={0} max={24} style={{ width: 60 }} value={extension.rehireMonths} onChange={(e) => setExtension({ rehireMonths: +e.target.value })} />
            <input type="number" step={100000} min={0} style={{ width: 110 }} value={extension.rehireMonthly} onChange={(e) => setExtension({ rehireMonthly: +e.target.value })} />
          </div>
        </div>
        <div className="ctl">
          <label>비교 종료 나이</label>
          <input type="number" step={1} min={70} max={100} value={extension.horizonAge} onChange={(e) => setExtension({ horizonAge: +e.target.value })} />
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <div className="k">A. 현행 퇴직 ({currentRetireAge}세)</div>
          <div className="v">{fmt억(r.cumBase)}</div>
          <div className="d">
            {incomeGapYears > 0 ? `소득공백 ${incomeGapYears}년 후 ` : ''}{est.openAge}세부터 연금 {fmt원(pension0)}/월
          </div>
        </div>
        <div className="tile">
          <div className="k">B. 정년연장 +{extYears}년 ({currentRetireAge + extYears}세 퇴직)</div>
          <div className="v accent1">{fmt억(r.cumExt)}</div>
          <div className="d">
            보수 {fmt원(r.extWageMonthly)}/월 × {extYears}년 → {r.pensionStartExt}세부터 연금 {fmt원(r.pensionExtMonthly)}/월
          </div>
        </div>
        <div className="tile">
          <div className="k">연장 순이득 (B − A)</div>
          <div className="v" style={{ color: r.gainExt >= 0 ? 'var(--good)' : 'var(--crit)' }}>{fmt부호억(r.gainExt)}</div>
          <div className="d">
            {r.extraCountedYears > 0
              ? `연금 +${fmt원(r.pensionDelta)}/월 (산입 ${r.extraCountedYears.toFixed(1)}년) · 기여금 −${fmt억(r.contributionTotal)}`
              : est.serviceYears >= RULES.publicPensionTeacher.serviceYearsCap
                ? `재직 36년 상한 도달 — 연금 증가·기여금 없음`
                : `연금 산입 없음 가정`}
          </div>
        </div>
        <div className="tile">
          <div className="k">C. 재고용 추가 이득 (C − B)</div>
          <div className="v" style={{ color: r.gainRehire >= 0 ? 'var(--good)' : 'var(--crit)' }}>{fmt부호억(r.gainRehire)}</div>
          <div className="d">
            {extension.rehireMonths > 0
              ? r.rehireSuspendedMonthly > 0
                ? `소득심사 정지 ${fmt원(r.rehireSuspendedMonthly)}/월 × ${r.rehireOverlapMonths}개월 반영`
                : `소득월액 ${fmt원(r.rehireWorkIncomeMonthly)} < 기준 ${fmt원(RULES.pensionSuspension.avgPensionMonthly)} — 연금 정지 없음`
              : '재고용 선택 안 함'}
          </div>
        </div>
      </div>

      <div className="controls" style={{ marginBottom: 12 }}>
        <button className="primary" onClick={applyToSimulator}>
          은퇴 시뮬레이터에 반영 — 은퇴 {retireAgeExt}세 · 공적연금 명목 {fmt만((r.pensionExtMonthly / 10000) * Math.pow(1 + retirement.inflation / 100, Math.max(retireYear + extYears - RULES.year, 0)))}/월 ({r.pensionStartExt}세~)
          {extension.rehireMonths > 0 ? ' · 재고용은 추가 수입원으로' : ''}
        </button>
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          은퇴 나이·목표 생활비·공적연금·재고용 수입원("정년연장 재고용")을 한 번에 바꿉니다. 원복은 교사 프리셋의
          반영 버튼을 다시 누르고 은퇴 나이를 되돌리면 됩니다.
        </span>
      </div>

      <details className="more">
        <summary>가정과 한계 보기</summary>
        <ul>
          <li>
            모든 값은 세전·현재가치·무할인 단순 누적이며, {extension.horizonAge}세까지 누적합니다. 근로소득세가 연금소득세보다 무거워 실제 세후
            격차는 다소 줄지만 결론이 뒤집힐 수준은 아닙니다.
          </li>
          <li>
            연장으로 퇴직연도가 밀리면 법정 개시연령이 상향될 수 있습니다(현재 {est.openAge}세 → 연장 시 {r.openAgeExt}세). 재직 중에는 연금이
            지급정지되므로, 연장 기간과 겹치는 연금은 자동으로 빠져 있습니다.
          </li>
          <li>
            재고용은 퇴직 후 신분 전환(공무원 아님)으로 보아 연금과 병급하되 소득심사(법 §50③)만 반영합니다. 공무원 신분 재임용이면 전액
            정지라 결과가 달라집니다.
          </li>
          <li>명예퇴직수당 기회비용·퇴직수당 증가분·건보 직장가입 유지 이득은 반영하지 않았습니다.</li>
          <li>검토안 자체가 미확정입니다. 70% 산정 기준(본봉만인지 수당 포함인지)이 다르면 위의 지급률·수동 입력으로 조정하세요.</li>
        </ul>
      </details>
    </div>
  )
}
