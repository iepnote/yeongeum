import type { ReactNode } from 'react'
import type { RetirementResult } from '../engine/pension/retirement'

// 진단 결과·종합 의견이 같은 결론 문장을 쓰도록 한곳에서 만든다 (세 가지 상태)
export function verdictText(r: RetirementResult, endAge: number): string {
  if (r.uncoveredAge) return `${r.uncoveredAge}세부터 목표 생활비가 부족해집니다`
  if (r.poolOutAge) return `목표는 ${endAge}세까지 채워지지만 비상자금이 ${r.poolOutAge}세에 바닥납니다`
  return `${endAge}세까지 목표 생활비를 채울 수 있습니다`
}

// 화면 맨 위 결론 상자 — 홈의 강조 상자(.focusBox)와 같은 모양
export function Verdict({ result, endAge, children }: { result: RetirementResult; endAge: number; children?: ReactNode }) {
  return (
    <div className="focusBox verdict">
      <small>지금 가정대로면</small>
      <h2>{verdictText(result, endAge)}</h2>
      {children}
    </div>
  )
}
