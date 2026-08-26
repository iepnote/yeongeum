import { describe, expect, it } from 'vitest'
import rulesJson from '../../rules/rules-2026.json'
import type { Rules, TeacherPensionRules } from '../types'
import { extYearsByBirth, simulateExtension, type ExtensionInput } from '../pension/extension'

const RULES = rulesJson as unknown as Rules

const PENSION: TeacherPensionRules = {
  accrualRatePerYear: 0.017,
  contributionRate: 0.09,
  serviceYearsCap: 36,
  openAgeByRetireYear: [
    { retireYearFrom: 2033, age: 65 },
    { retireYearFrom: 2030, age: 64 },
    { retireYearFrom: 2027, age: 63 },
    { retireYearFrom: 2024, age: 62 },
    { retireYearFrom: 2022, age: 61 },
    { retireYearFrom: 0, age: 60 },
  ],
}

// 75년생 교사 예시: 62세(2038) 퇴직, 개시 65세, 연금 340만, 직전 임금 700만
const base: ExtensionInput = {
  retireYear: 2038,
  currentRetireAge: 62,
  openAge: 65,
  pensionMonthly: 3_400_000,
  lastIncomeMonthly: 7_000_000,
  serviceYearsAtRetire: 30,
  extYears: 4,
  wagePct: 70,
  accrue: false,
  rehireMonths: 0,
  rehireMonthly: 2_000_000,
  horizonAge: 85,
}

describe('extension — 정년연장 검토안 시나리오 (M7)', () => {
  it('출생연도별 연장 연수 (검토안 단계표)', () => {
    expect(extYearsByBirth(1967)).toBe(0)
    expect(extYearsByBirth(1968)).toBe(1)
    expect(extYearsByBirth(1969)).toBe(1)
    expect(extYearsByBirth(1970)).toBe(2)
    expect(extYearsByBirth(1973)).toBe(3)
    expect(extYearsByBirth(1975)).toBe(4)
    expect(extYearsByBirth(1976)).toBe(5)
    expect(extYearsByBirth(1990)).toBe(5)
  })

  it('누적 비교: 70% 임금 4년 − 연금 1년 유예 = 순이득 (산입 없음 가정)', () => {
    const r = simulateExtension(base, PENSION, RULES)
    expect(r.extWageMonthly).toBe(4_900_000)
    // 2042 퇴직 → 개시연령 65세지만 66세 퇴직이라 66세부터 수령
    expect(r.openAgeExt).toBe(65)
    expect(r.pensionStartExt).toBe(66)
    expect(r.cumBase).toBe(3_400_000 * 12 * 20) // 65~85세 연금 20년
    expect(r.cumExt).toBe(4_900_000 * 12 * 4 + 3_400_000 * 12 * 19)
    expect(r.gainExt).toBe(194_400_000) // 약 +1.94억
  })

  it('재직 36년 상한 도달 시 산입·기여금·연금 증가 모두 0', () => {
    const r = simulateExtension({ ...base, serviceYearsAtRetire: 38, accrue: true }, PENSION, RULES)
    expect(r.extraCountedYears).toBe(0)
    expect(r.contributionTotal).toBe(0)
    expect(r.pensionDelta).toBe(0)
  })

  it('상한 미도달 시 연장분 산입: ΔP = 70%임금 × 1.7% × 연수, 기여금 9% 납부', () => {
    const r = simulateExtension({ ...base, accrue: true }, PENSION, RULES)
    expect(r.extraCountedYears).toBe(4)
    expect(r.pensionDelta).toBeCloseTo(4_900_000 * 0.017 * 4, 5) // 333,200원/월
    expect(r.contributionTotal).toBeCloseTo(4_900_000 * 0.09 * 12 * 4, 5)
    // 상한을 걸치는 경우 부분 산입 (34 + 4 → 2년만)
    const r2 = simulateExtension({ ...base, serviceYearsAtRetire: 34, accrue: true }, PENSION, RULES)
    expect(r2.extraCountedYears).toBe(2)
  })

  it('퇴직연도가 밀리면 법정 개시연령 상향 반영 (2032 퇴직 64세 → +3년 시 65세)', () => {
    const r = simulateExtension(
      { ...base, retireYear: 2032, currentRetireAge: 60, openAge: 64, extYears: 3 },
      PENSION,
      RULES,
    )
    expect(r.openAgeExt).toBe(65)
    expect(r.pensionStartExt).toBe(65) // 63세 퇴직 후 65세 개시 — 공백 2년
    expect(r.rehireOverlapMonths).toBe(0) // 재고용 1년(63~64세)은 개시 전 → 소득심사 무관
  })

  it('재고용 월 200만: 소득월액이 평균연금월액 미달 → 정지 없이 전액 가산', () => {
    const r = simulateExtension({ ...base, rehireMonths: 12 }, PENSION, RULES)
    expect(r.rehireWorkIncomeMonthly).toBeLessThan(RULES.pensionSuspension.avgPensionMonthly)
    expect(r.rehireSuspendedMonthly).toBe(0)
    expect(r.rehireOverlapMonths).toBe(12) // 66세 퇴직 = 66세 개시 → 전 기간 병급
    expect(r.gainRehire).toBe(2_000_000 * 12)
  })

  it('재고용 고소득이면 소득심사 정지 발생, 상한은 연금월액의 1/2', () => {
    const r = simulateExtension({ ...base, rehireMonths: 12, rehireMonthly: 8_000_000 }, PENSION, RULES)
    expect(r.rehireSuspendedMonthly).toBeGreaterThan(0)
    expect(r.rehireSuspendedMonthly).toBeLessThanOrEqual(base.pensionMonthly * 0.5)
    expect(r.gainRehire).toBe(8_000_000 * 12 - r.rehireSuspendedMonthly * 12)
  })

  it('연장 0년(67년생 이전): B = A, 재고용만 별도 판단', () => {
    const r = simulateExtension({ ...base, extYears: 0 }, PENSION, RULES)
    expect(r.gainExt).toBe(0)
    expect(r.cumExt).toBe(r.cumBase)
  })
})
