import { useMemo } from 'react'
import rulesJson from '../rules/rules-2026.json'
import type { Rules } from '../engine/types'
import { estimateTeacherPension } from '../engine/pension/teacher'
import { OFFICIAL_RANKS, salaryTableFor } from '../rules/salaryTables'
import { useStore } from '../store/useStore'
import { retireContext } from './retireContext'
import { fmt만 } from './fmt'

const RULES = rulesJson as unknown as Rules

const fmt원 = (v: number) => Math.round(v).toLocaleString('ko-KR') + '원'

export function TeacherCard() {
  const { teacher, setTeacher, setRetirement, incomeSources, retirement, birthYear, preset, officialRank, setProfile } = useStore()
  const { retireYear, estFactor } = retireContext(birthYear, retirement)
  const isOfficial = preset === 'official'
  const SALARY = useMemo(() => salaryTableFor(preset, officialRank), [preset, officialRank])
  const maxGrade = SALARY.grades[SALARY.grades.length - 1].grade
  const est = useMemo(() => estimateTeacherPension(teacher, SALARY, RULES.publicPensionTeacher), [teacher, SALARY])
  const cal = teacher.pensionCalibration
  const existingNps = incomeSources.find((s) => s.kind === 'public-extra')

  const patchCal = (p: Partial<NonNullable<typeof cal>>) =>
    setTeacher({
      pensionCalibration: { queriedAt: '', serviceMonths: 0, monthlyPension: 0, ...cal, ...p },
    })

  return (
    <div className="card">
      <h2>
        {isOfficial ? '일반직 공무원' : '교사'} · 공무원연금 추정
      </h2>
      <div className="controls" style={{ marginBottom: 14 }}>
        {isOfficial && (
          <div className="ctl">
            <label>계급</label>
            <select value={officialRank} onChange={(e) => setProfile({ officialRank: +e.target.value })}>
              {OFFICIAL_RANKS.map((r) => (
                <option key={r} value={r}>{r}급</option>
              ))}
            </select>
          </div>
        )}
        <div className="ctl">
          <label>임용일</label>
          <input type="date" value={teacher.appointedDate} max={teacher.retireDate} onChange={(e) => {if(e.target.value && e.target.value<teacher.retireDate) setTeacher({ appointedDate: e.target.value })}} />
        </div>
        <div className="ctl">
          <label>퇴직예정일</label>
          <input type="date" value={teacher.retireDate} min={teacher.appointedDate} onChange={(e) => {if(e.target.value>teacher.appointedDate && +e.target.value.slice(0,4)>=new Date().getFullYear() && +e.target.value.slice(0,4)-birthYear<=95) setTeacher({ retireDate: e.target.value })}} />
        </div>
        <div className="ctl">
          <label>현재 호봉</label>
          <input
            type="number" min={1} max={maxGrade} step={1} value={teacher.currentGrade}
            onChange={(e) => setTeacher({ currentGrade: +e.target.value })}
          />
        </div>
        <div className="ctl">
          <label>수당계수 {est.calibratedByContribution ? '(기여금으로 역산됨)' : '(기본 1.35)'}</label>
          <input
            type="number" step={0.05} value={est.calibratedByContribution ? +est.allowanceFactorUsed.toFixed(3) : teacher.allowanceFactor}
            disabled={est.calibratedByContribution}
            onChange={(e) => setTeacher({ allowanceFactor: +e.target.value })}
          />
        </div>
        <div className="ctl">
          <label>일반기여금 (원/월 · 선택)</label>
          <input
            type="number" step={10000} min={0} style={{ width: 110 }} placeholder="미입력"
            value={teacher.monthlyContribution || ''}
            onChange={(e) => setTeacher({ monthlyContribution: +e.target.value || undefined })}
          />
        </div>
      </div>
      <div className="controls" style={{ marginBottom: 14 }}>
        <div className="ctl">
          <label>공단 조회값 기준 (선택)</label>
          <select
            value={cal?.basis ?? 'current'}
            onChange={(e) => patchCal({ basis: e.target.value as 'current' | 'at-retirement' })}
          >
            <option value="current">현재 재직기간 기준 금액</option>
            <option value="at-retirement">퇴직예정일 기준 금액 (공단 예상연금 조회 기본)</option>
          </select>
        </div>
        <div className="ctl">
          <label>공단 조회일</label>
          <input type="date" value={cal?.queriedAt ?? ''} onChange={(e) => patchCal({ queriedAt: e.target.value })} />
        </div>
        {(cal?.basis ?? 'current') === 'current' && (
          <div className="ctl">
            <label>조회 시점 재직월수</label>
            <input
              type="number" step={1} min={0} value={cal?.serviceMonths || ''} placeholder="—"
              onChange={(e) => patchCal({ serviceMonths: +e.target.value })}
            />
          </div>
        )}
        <div className="ctl">
          <label>조회 예상연금 (원/월)</label>
          <input
            type="number" step={10000} min={0} style={{ width: 110 }} value={cal?.monthlyPension || ''} placeholder="—"
            onChange={(e) => patchCal({ monthlyPension: +e.target.value })}
          />
        </div>
        <div className="ctl">
          <label>연금 개시 나이 (법정 {est.statutoryOpenAge}세)</label>
          <input
            type="number" step={1} min={est.statutoryOpenAge - 5} max={est.statutoryOpenAge}
            value={teacher.openAgeChosen ?? est.statutoryOpenAge}
            onChange={(e) => setTeacher({ openAgeChosen: +e.target.value })}
          />
        </div>
        {cal && (
          <button onClick={() => setTeacher({ pensionCalibration: undefined })}>보정 해제</button>
        )}
      </div>
      {est.earlyReductionPct > 0 && (
        <div className="notice" style={{ marginTop: -4, marginBottom: 12 }}>
          <span>
            법정 개시({est.statutoryOpenAge}세)보다 {est.statutoryOpenAge - est.openAge}년 일찍 받아{' '}
            <b>{est.earlyReductionPct.toFixed(0)}% 감액</b>이 평생 적용됩니다.
          </span>
        </div>
      )}
      {(cal?.basis ?? 'current') === 'at-retirement' && (cal?.monthlyPension ?? 0) > 0 && (
        <div className="note" style={{ marginTop: -8, marginBottom: 12 }}>
          퇴직예정일 기준 조회값은 아래 예상 연금월액에 <b>그대로 사용</b>됩니다.
        </div>
      )}
      <div className="tiles">
        <div className="tile">
          <div className="k">현재 본봉 ({isOfficial ? `${officialRank}급 ` : ''}{Math.min(teacher.currentGrade, maxGrade)}호봉)</div>
          <div className="v">{fmt원(est.currentBaseSalary)}</div>
          <div className="d">봉급표 {SALARY.year} 기준</div>
        </div>
        <div className="tile">
          <div className="k">현재 기준소득월액 추정</div>
          <div className="v">{fmt원(est.currentIncomeMonthly)}</div>
          <div className="d">기여금(9%) {fmt원(est.contributionMonthly)} — 명세서와 대조</div>
        </div>
        <div className="tile">
          <div className="k">평균기준소득월액 (현재가치)</div>
          <div className="v accent1">{fmt원(est.avgIncomeMonthly)}</div>
          <div className="d">{est.calibratedByQuery ? '공단 조회값 보정 적용' : '봉급표 모델 추정'}</div>
        </div>
        <div className="tile">
          <div className="k">예상 연금월액</div>
          <div className="v accent1">{fmt원(est.pensionMonthly)}</div>
          <div className="d">
            재직 {Math.round(est.countedYears*12)}개월 · {est.countedYears<10?'10년 미만 · 일반 퇴직연금 제외':'기간별 추정'} · {est.openAge}세 개시
            {est.earlyReductionPct > 0 && <span className="down"> (조기 −{est.earlyReductionPct.toFixed(0)}%)</span>}
          </div>
        </div>
      </div>
      <div className="controls">
        <button
          className="primary"
          onClick={() => {
            // 직접 입력한 공단 조회액이 봉급표 추정치로 말없이 바뀌지 않게 확인받는다
            const mine = retirement.publicToday ?? 0
            if (retirement.publicMode !== 'teacher' && mine > 0 && Math.abs(mine - est.pensionMonthly / 10000) >= 0.5 &&
              !confirm(`직접 입력한 공적연금 월 ${fmt만(mine)} 원(현재 가치)을 이 화면의 추정치 ${fmt만(est.pensionMonthly / 10000)} 원으로 바꿉니다. 계속할까요?`)) return
            setRetirement({ publicMode:'teacher', publicStartAge: est.openAge })
          }}
        >
          {retirement.publicMode==='teacher'?'자동 연결 중':'은퇴 계획에 연결'} — {SALARY.year}년 가치 {fmt만(est.pensionMonthly / 10000)} → 은퇴년({retireYear}) 명목{' '}
          {fmt만((est.pensionMonthly / 10000) * estFactor)}/월 ({est.openAge}세~)
        </button>
        {existingNps && (
          <span className="badge" style={{ marginLeft: 0, color: 'var(--good)' }}>
            국민연금 병행 반영 중 · {fmt만(existingNps.monthlyAmount)}/월 ({existingNps.startAge}세~)
          </span>
        )}
      </div>
      <details className="more">
        <summary>계산 기준 보기</summary>
        <ul>
          <li>봉급표 {SALARY.year}{isOfficial ? ' (별표 3)' : ''} 기준이며, 재직기간별 지급률은 근사입니다. 모든 값은 직접 고칠 수 있습니다.</li>
          <li>일반적인 단독 재직을 가정합니다.</li>
          <li>급여명세서의 일반기여금을 넣으면 수당계수를 역산하고, 공단 조회값을 넣으면 추정을 보정합니다. 둘 다 선택 사항입니다.</li>
          <li>병행 반영 중인 국민연금은 "추가 수입원" 탭에서 관리합니다.</li>
          <li>지급률은 2009년 이전 1.7%(보수 이력이 없어 대용), 2010~2015년 1.9%, 이후는 연도별 지급률을 적용합니다.</li>
          <li>현재 봉급표로 과거 소득을 근사하며, 소득재분배·특례·합산 이력은 제외합니다.</li>
          <li>법정 개시보다 일찍 받으면 1년에 5%씩, 최대 25% 감액됩니다. 공무원연금에 연기(늦춰 받기) 제도는 없습니다.</li>
          <li>퇴직예정일 기준 조회값은 공단이 미래 재직·승급을 이미 반영한 추정이라, 봉급표 모델로 다시 계산하지 않습니다(이중 반영 방지).</li>
          <li>공단 조회액은 현재 가치로 입력하세요. 퇴직일을 바꾸면 공단 조회액도 다시 확인하세요.</li>
        </ul>
      </details>
    </div>
  )
}
