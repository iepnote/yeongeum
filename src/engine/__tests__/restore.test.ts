import { describe, expect, it } from 'vitest'
import { restore, useStore } from '../../store/useStore'

// 0.7 버전이 저장하던 모양: 생년월일·퇴직일·현재가치 공적연금(publicToday)이 없다
const old = {
  birthYear: 1972,
  onboarded: true,
  preset: 'teacher' as const,
  retirement: {
    startAge: 63, endAge: 95, targetMonthly: 400, targetMonthlyToday: 320, inflFactorToRetire: 1.25, inflation: 2.5,
    publicMonthly: 250, potInitial: 12345, privateAnnual: 900, potReturn: 4, housingMonthly: 0, housingStartAge: 65, reservePool: 3000,
  },
}

describe('저장 데이터 복원', () => {
  it('이전 버전 저장분: 입력 금액을 보존하고 자동 연결 없이 확인 대상으로 표시', () => {
    const s = restore(useStore.getInitialState(), old)
    const r = s.retirement
    expect(s.onboarded).toBe(true)
    expect(r.legacy).toBe(true)
    expect(r.linked).toBe(false)
    expect(r.publicMode).toBe('manual')
    expect(r.birthDate).toBe('1972-01-01')
    expect(r.retireDate).toBe('2035-01-01')
    expect(r.startAge).toBe(63)
    expect(r.targetMonthlyToday).toBe(320)
    expect(r.publicToday).toBeCloseTo(200, 6)
    expect(r.potInitial).toBe(12345)
    expect(r.privateAnnual).toBe(900)
    expect(r.reservePool).toBe(3000)
  })

  it('새 버전 저장분: 날짜와 연결 설정을 그대로 유지', () => {
    const saved = { ...old, retirement: { ...old.retirement, birthDate: '1972-11-01', retireDate: '2035-08-31', publicToday: 180, publicMode: 'manual' as const } }
    const r = restore(useStore.getInitialState(), saved).retirement
    expect(r.legacy).toBeUndefined()
    expect(r.birthDate).toBe('1972-11-01')
    expect(r.startAge).toBe(62)
    expect(r.publicToday).toBe(180)
    expect(r.potInitial).toBe(12345)
  })
})
