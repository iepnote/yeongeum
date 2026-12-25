import type { RetirementInput } from '../engine/types'
import rules from '../rules/rules-2026.json'

// 현재가치 ↔ 은퇴년 명목 환산 컨텍스트 (물가연동 재원 공용)
// 시뮬레이터의 명목 축은 은퇴년(startAge) 기준이므로, 물가연동 재원의 "현재가치" 조회·추정값은
// 은퇴년 명목으로 환산해 넣어야 목표 생활비(환산됨)와 같은 잣대가 된다.
export function retireContext(birthYear: number, retirement: RetirementInput) {
  const retireYear = Number(retirement.retireDate?.slice(0,4)) || birthYear + retirement.startAge
  const yearsToRetire = Math.max(retireYear - new Date().getFullYear(), 0)
  // 기준연도 가치 → 은퇴년 배율. 계획에 저장된 값(plan.ts derive가 동기화)을 그대로 쓴다
  const inflFactor = retirement.inflFactorToRetire ?? Math.pow(1 + retirement.inflation / 100, yearsToRetire)
  // 봉급표·A값 추정액(제도 기준연도 가치) → 은퇴년 배율
  const estFactor = Math.pow(1 + retirement.inflation / 100, Math.max(retireYear - rules.year, 0))
  // 올해 가치 → 은퇴년 배율 (지금 조회한 금액을 한 번 환산해 저장할 때)
  const nowFactor = Math.pow(1 + retirement.inflation / 100, yearsToRetire)
  return { retireYear, yearsToRetire, inflFactor, estFactor, nowFactor }
}
