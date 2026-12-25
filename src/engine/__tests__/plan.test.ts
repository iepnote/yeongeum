import { describe, expect, it } from 'vitest'
import { ageAt, derive } from '../plan'
import { DEFAULT_ASSETS, DEFAULT_RETIREMENT, DEFAULT_TEACHER, HOLD_NOW } from '../defaults'
import { estimateTeacherPension } from '../pension/teacher'
import { affordableMonthly, simulateRetirement } from '../pension/retirement'
import { estimateNps } from '../pension/nps'
import raw from '../../rules/rules-2026.json'
import { salaryTableFor } from '../../rules/salaryTables'
import type { Rules } from '../types'
const rules=raw as unknown as Rules
const src={birthYear:1975,preset:'teacher',officialRank:7,teacher:DEFAULT_TEACHER,
  nps:{avgIncomeMonthly:300,joinYears:20,firstYear:2026},monthly:50,assets:DEFAULT_ASSETS,
  holdings:HOLD_NOW,retirement:{...DEFAULT_RETIREMENT,publicToday:200,birthDate:'1975-11-01',retireDate:'2038-08-31'}}
describe('은퇴 계획 통합',()=>{
  it('생일 전후와 은퇴연도 분리',()=>{
    const r=derive(src,2026).retirement
    expect(r.startAge).toBe(62)
    expect(ageAt('1975-11-01','2038-11-01')).toBe(63)
    expect(r.targetMonthly).toBeCloseTo(403.47,2)
    expect(r.publicMonthly).toBeCloseTo(268.98,2)
  })
  it('보유액과 납입액을 중복 없이 연결',()=>{
    const r=derive({...src,assets:DEFAULT_ASSETS.map(a=>({...a,vol:0,mu:0})),retirement:{...src.retirement,linked:true}},2026)
    expect(r.retirement.potInitial).toBe(2000+50*12*12)
    expect(derive(src,2026).retirement.potInitial).toBe(20000)
  })
  it('추가 인출도 개시 시점 준수',()=>{
    const r=simulateRetirement({...DEFAULT_RETIREMENT,startAge:62,reservePool:0,privateStartAge:65},rules)
    expect(r.rows[0].priv).toBe(0)
    expect(r.uncoveredAge).toBe(62)
  })
  it('퇴직 전날이 속한 월 포함',()=>{
    const e=estimateTeacherPension(DEFAULT_TEACHER,salaryTableFor('teacher',7),rules.publicPensionTeacher)
    expect(e.serviceYears*12).toBe(366)
  })
  it('한도 초과 연간 합산 세액',()=>{
    const r=simulateRetirement({...DEFAULT_RETIREMENT,privateAnnual:2000,targetMonthly:100},rules)
    expect(r.rows[0].priv).toBeCloseTo(2000*0.835/12,6)
  })
  it('추가 인출 시 한도 경계 세금까지 충당',()=>{
    const r=simulateRetirement({...DEFAULT_RETIREMENT,privateAnnual:1500,targetMonthly:130,publicMonthly:0,reservePool:0,potReturn:0,endAge:65},rules)
    expect(r.rows[0].priv).toBeCloseTo(130,5)
    expect(r.potEnd).toBeCloseTo(20000-130*12/0.835,4)
  })
  it('국민연금 전환 시 개시연령과 월액 동시 적용',()=>{
    const r=derive({...src,preset:'employee',retirement:{...src.retirement,publicMode:'nps',birthDate:'1965-02-28'}},2026)
    expect(r.retirement.publicStartAge).toBe(64)
    expect(r.retirement.publicToday).toBeCloseTo(66.58024,4)
  })
  it('2008년과 2026년 가입분 계수 구별',()=>{
    const r=estimateNps({birthYear:1970,avgIncomeMonthly:3000000,joinYears:20,firstYear:2008},rules)
    expect(r.pensionMonthly).toBeCloseTo(6193511*(18*(1.5+1.245)/2+2*1.29)/20/12,4)
  })
  it('연금만 있고 저축이 없으면 물가연동 공적연금만큼 충당',()=>{
    const r={...DEFAULT_RETIREMENT,publicMonthly:200,reservePool:0,potInitial:0,inflFactorToRetire:1}
    expect(affordableMonthly(r,rules,[])).toBeCloseTo(200,4)
  })
  it('추가 인출을 끄면 부족액을 숨기지 않음',()=>{
    const r=simulateRetirement({...DEFAULT_RETIREMENT,publicMonthly:0,privateAnnual:0,reservePool:0,allowExtra:false},rules)
    expect(r.uncoveredAge).toBe(65)
    expect(r.rows[0].grossAnnual).toBe(0)
    expect(r.rows[0].potBalance).toBe(20800)
  })
  it('기준일이 바뀌어도 물가를 중복 적용하지 않음',()=>{
    const r=derive(src,2026).retirement
    const next=derive({...src,retirement:{...r,inflation:0}},2026).retirement
    expect(next.publicMonthly).toBe(200)
    expect(next.targetMonthly).toBe(300)
  })
  it('기준연도 고정: 해가 바뀌어도 퇴직 시점 금액 유지',()=>{
    const pinned=derive({...src,retirement:{...src.retirement,baseYear:2026}},2027).retirement
    expect(pinned.baseYear).toBe(2026)
    expect(pinned.targetMonthly).toBeCloseTo(403.47,2)
    expect(pinned.publicMonthly).toBeCloseTo(268.98,2)
  })
  it('기준연도 없는 기존 저장분은 마지막 수정 연도를 기준으로 삼음',()=>{
    const r=derive({...src,retirementAsOf:'2026-08-07T00:00:00.000Z'},2027).retirement
    expect(r.baseYear).toBe(2026)
    expect(r.targetMonthly).toBeCloseTo(403.47,2)
    expect(derive(src,2027).retirement.baseYear).toBe(2027)
  })
  it('기준연도 값이 깨져 있으면 무시하고 금액을 유한하게 유지',()=>{
    const r=derive({...src,retirement:{...src.retirement,baseYear:NaN}},2027).retirement
    expect(r.baseYear).toBe(2027)
    expect(Number.isFinite(r.targetMonthly)).toBe(true)
  })
  it('투자 기간은 기준연도가 아니라 올해부터 계산',()=>{
    const r=derive({...src,assets:DEFAULT_ASSETS.map(a=>({...a,vol:0,mu:0})),retirement:{...src.retirement,linked:true,baseYear:2026}},2027)
    expect(r.retirement.potInitial).toBe(2000+50*12*11)
  })
  it('연결된 공적연금 추정액은 제도 기준연도 가치에서 환산',()=>{
    const at=(baseYear:number)=>derive({...src,retirement:{...src.retirement,publicMode:'teacher',baseYear}},2027).retirement
    expect(at(2027).publicMonthly).toBeCloseTo(at(2026).publicMonthly,2)
    expect(at(2027).publicToday!).toBeCloseTo(at(2026).publicToday!*1.025,6)
  })
})
