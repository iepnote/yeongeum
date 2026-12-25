import type { AssetMix, Holding, RetirementInput, Rules } from './types'
import { effAmt } from './pension/holdings'
import { simulateGrowth } from './simulate/montecarlo'
import { estimateNps } from './pension/nps'
import { estimateTeacherPension, type TeacherInput } from './pension/teacher'
import { salaryTableFor } from '../rules/salaryTables'
import raw from '../rules/rules-2026.json'

const rules = raw as unknown as Rules
export const bound = (v: number, min: number, max: number) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min
export function validDate(v?: string): v is string {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v
}
export const ageAt = (birth: string, date: string) =>
  +date.slice(0,4) - +birth.slice(0,4) - Number(date.slice(5) < birth.slice(5))

interface Source {
  birthYear: number
  teacher: TeacherInput
  retirement: RetirementInput
  holdings: Holding[]
  assets: AssetMix[]
  monthly: number
  preset: string
  officialRank: number
  nps: { avgIncomeMonthly: number; joinYears: number; firstYear?: number }
}

let lastKey = ''
let lastMedian = 0
export function derive(s: Source, year = new Date().getFullYear()) {
  const r = { ...s.retirement }
  const birth = validDate(r.birthDate) ? r.birthDate : s.birthYear + '-01-01'
  const birthYear = +birth.slice(0,4)
  const date = validDate(r.retireDate) ? r.retireDate : (birthYear + r.startAge) + '-01-01'
  r.birthDate = birth
  r.retireDate = date
  r.startAge = bound(ageAt(birth,date), 18, 95)
  r.endAge = bound(Math.round(r.endAge),r.startAge,120)
  r.inflation = bound(r.inflation, -10, 30)
  r.potReturn = bound(r.potReturn, -100, 100)
  r.potVol = bound(r.potVol ?? 10,0,50)
  r.privateAnnual = Math.max(0,r.privateAnnual)
  r.reservePool = Math.max(0,r.reservePool)
  r.housingMonthly = Math.max(0,r.housingMonthly)
  r.potInitial = Math.max(0,r.potInitial)
  const years = bound(+date.slice(0,4) - year,0,100)
  const f = (1 + r.inflation / 100) ** years
  const old = r.inflFactorToRetire || f
  r.targetMonthlyToday = Math.max(0,r.targetMonthlyToday ?? r.targetMonthly / old)
  r.targetMonthly = +(r.targetMonthlyToday * f).toFixed(2)
  r.inflFactorToRetire = f
  r.isNps = s.preset === 'employee' || s.preset === 'self'
  if (r.publicMode === 'teacher' && !r.isNps) {
    const e = estimateTeacherPension(s.teacher,salaryTableFor(s.preset,s.officialRank),rules.publicPensionTeacher)
    r.publicToday = e.pensionMonthly / 10000
    r.publicStartAge = e.openAge
  } else if (r.publicMode === 'nps' && r.isNps) {
    const e = estimateNps({ ...s.nps, birthYear, avgIncomeMonthly:s.nps.avgIncomeMonthly*10000 },rules)
    r.publicToday = e.pensionMonthly / 10000
    r.publicStartAge = e.openAge
  }
  r.publicToday = Math.max(0,r.publicToday ?? r.publicMonthly / old)
  r.publicMonthly = +(r.publicToday * f).toFixed(2)
  const monthly = bound(s.monthly,0,100000)
  if (r.linked) {
    const init = s.holdings.reduce((v,h)=>v + Math.max(0,effAmt(h)),0)
    const key = JSON.stringify([init,monthly,years,s.assets])
    if (key !== lastKey) {
      lastMedian = years ? simulateGrowth(s.assets,init,monthly,years).bands.p50[years] : init
      lastKey = key
    }
    r.potInitial = +lastMedian.toFixed(2)
    return { retirement:r,birthYear,monthly,init,years }
  }
  return {retirement:r,birthYear,monthly}
}
