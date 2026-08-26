// 정년연장 시나리오 엔진 (M7)
// 근거: 정부 검토안(인사혁신처·기재부 의견 반영설, 에듀프레스 2026-08-25 보도) — 법제화 전 "유력안" 수준.
// 출생연도별 단계 연장 + 연장 기간 보수 = 직전 임금의 약 70% + 퇴직 후 1년 재고용(최저임금 수준) 선택권.
// 비교는 전부 세전·현재가치·무할인 누적 수입(원). 세후 비교는 M2 세금 엔진 통합 시 확장.

import type { Rules, TeacherPensionRules } from '../types'
import { earnedIncomeAfterDeduction } from '../tax/comprehensive'
import { openAgeOf } from './teacher'
import { suspendedPension } from './suspension'

// 검토안: 출생연도별 연장 연수 (1967년생 이전 0년, 1976년생 이후 5년 = full 정년연장 첫 세대)
export function extYearsByBirth(birthYear: number): number {
  if (birthYear <= 1967) return 0
  if (birthYear <= 1969) return 1
  if (birthYear <= 1971) return 2
  if (birthYear <= 1973) return 3
  if (birthYear <= 1975) return 4
  return 5
}

export interface ExtensionInput {
  retireYear: number // 현행 퇴직 연도
  currentRetireAge: number // 현행 퇴직 나이
  openAge: number // 현행 시나리오의 연금 개시 나이 (조기 선택 반영값)
  pensionMonthly: number // 현행 예상 연금월액 (원, 현재가치)
  lastIncomeMonthly: number // 직전(퇴직 시점) 세전 기준소득월액 (원)
  serviceYearsAtRetire: number // 현행 퇴직 시 재직연수
  extYears: number // 연장 연수 (검토안: extYearsByBirth)
  wagePct: number // 연장 기간 지급률 (검토안 약 70)
  accrue: boolean // 연장 기간의 연금 재직기간 산입 가정 (검토안에 미명시 — 토글)
  rehireMonths: number // 재고용 개월 (0 = 선택 안 함)
  rehireMonthly: number // 재고용 월급여 (원, 검토안 최저임금 수준 ≈ 200만)
  horizonAge: number // 누적 비교 종료 나이
}

export interface ExtensionResult {
  extWageMonthly: number // 연장 기간 월 보수 (원)
  extraCountedYears: number // 추가 산입 재직연수 (36년 상한 반영)
  contributionTotal: number // 연장 기간 기여금 총액 (산입 기간만 납부)
  pensionDelta: number // 추가 산입에 따른 연금월액 증가 (원)
  pensionExtMonthly: number // 연장 시나리오 연금월액
  openAgeExt: number // 연장 시 법정 개시연령 (퇴직연도가 밀리면 상향될 수 있음)
  pensionStartExt: number // 연장 시 실제 연금 개시 나이 = max(개시연령, 연장 퇴직 나이)
  rehireWorkIncomeMonthly: number // 재고용 소득월액 (근로소득공제 후) — 지급정지 판정 기준
  rehireSuspendedMonthly: number // 재고용 기간 월 지급정지액
  rehireOverlapMonths: number // 재고용과 연금 수급이 겹치는 개월 (정지 적용 구간)
  cumBase: number // A. 현행 퇴직: 누적 세전 수입
  cumExt: number // B. 정년연장
  cumRehire: number // C. 연장 + 재고용
  gainExt: number // B − A
  gainRehire: number // C − B
}

export function simulateExtension(input: ExtensionInput, pension: TeacherPensionRules, rules: Rules): ExtensionResult {
  const {
    retireYear, currentRetireAge, openAge, pensionMonthly, lastIncomeMonthly,
    serviceYearsAtRetire, extYears, wagePct, accrue, rehireMonths, rehireMonthly, horizonAge,
  } = input

  const extWageMonthly = lastIncomeMonthly * (wagePct / 100)

  // 재직기간 산입: 36년 상한을 이미 채웠으면 추가 산입·기여금 모두 없음 (기여금은 상한까지만 납부)
  const countedBase = Math.min(serviceYearsAtRetire, pension.serviceYearsCap)
  const extraCountedYears = accrue
    ? Math.min(serviceYearsAtRetire + extYears, pension.serviceYearsCap) - countedBase
    : 0
  const contributionTotal = extWageMonthly * pension.contributionRate * 12 * extraCountedYears
  const pensionDelta = extWageMonthly * pension.accrualRatePerYear * extraCountedYears
  const pensionExtMonthly = pensionMonthly + pensionDelta

  // 퇴직연도가 밀리면 법정 개시연령이 상향될 수 있음 (예: 2032 퇴직 64세 → 2035 퇴직 65세).
  // 연장 0년이면 현행 시나리오와 동일한 개시 나이(조기 선택 포함)를 유지.
  const retireAgeExt = currentRetireAge + extYears
  const openAgeExt = extYears === 0 ? openAge : openAgeOf(retireYear + extYears, pension)
  const pensionStartExt = Math.max(openAgeExt, retireAgeExt)

  const cumBase = pensionMonthly * 12 * Math.max(horizonAge - openAge, 0)
  const cumExt =
    extWageMonthly * 12 * extYears - contributionTotal +
    pensionExtMonthly * 12 * Math.max(horizonAge - pensionStartExt, 0)

  // 재고용: 퇴직 직후 신분 전환(공무원 아님) → 연금과 병급하되 소득심사(법 §50③) 대상.
  // 정지는 연금 수급과 겹치는 개월에만 적용 — 개시 전이면 정지 자체가 없음.
  const rehireWorkIncomeMonthly = earnedIncomeAfterDeduction(rehireMonthly * 12, rules) / 12
  const rehireSuspendedMonthly = suspendedPension(pensionExtMonthly, rehireWorkIncomeMonthly, rules.pensionSuspension)
  const rehireOverlapMonths = Math.max(rehireMonths - Math.max(pensionStartExt - retireAgeExt, 0) * 12, 0)
  const cumRehire = cumExt + rehireMonthly * rehireMonths - rehireSuspendedMonthly * rehireOverlapMonths

  return {
    extWageMonthly, extraCountedYears, contributionTotal, pensionDelta, pensionExtMonthly,
    openAgeExt, pensionStartExt, rehireWorkIncomeMonthly, rehireSuspendedMonthly, rehireOverlapMonths,
    cumBase, cumExt, cumRehire, gainExt: cumExt - cumBase, gainRehire: cumRehire - cumExt,
  }
}
