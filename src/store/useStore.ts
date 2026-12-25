import { ageAt, bound, derive, validDate } from '../engine/plan'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AssetMix, Holding, IncomeSource, RetirementInput } from '../engine/types'
import type { TeacherInput } from '../engine/pension/teacher'
import { AS_OF_SEED, DEFAULT_ASSETS, DEFAULT_RETIREMENT, DEFAULT_TEACHER, HOLD_NOW } from '../engine/defaults'
import { mergeHoldingsByAccount } from '../engine/pension/holdings'

export const now = () => new Date().toISOString()
export const LEGACY_BACKUP_KEY = 'pension-compass-v0-backup'

interface AppState {
  assets: AssetMix[]
  assetsAsOf: string
  init: number
  monthly: number
  years: number
  simAsOf: string
  holdings: Holding[]
  retirement: RetirementInput
  retirementAsOf: string
  teacher: TeacherInput
  teacherAsOf: string
  incomeSources: IncomeSource[]
  incomeSourcesAsOf: string
  scenarios: SavedScenario[]
  financialIncomeAnnual: number // 일반계좌 금융소득 만원/년 (진단·건보용)
  housePrice: number // 주택 시세 만원 (주택연금 월지급금 추정용)
  propertyTaxBase: number // 재산세 과표 만원 (건보·피부양자·재취업 손익 공용)
  diagAsOf: string
  ruleCheckOptIn: boolean // NF-1: 룰 저장소 버전 체크 — 기본 꺼짐, 명시적 활성화
  preset: 'teacher' | 'official' | 'employee' | 'self' // 직업 프리셋 (F-2)
  officialRank: number // 일반직 공무원 계급 (1~9급, preset='official'일 때)
  birthYear: number
  onboarded: boolean // 온보딩 마법사 완료/건너뜀 (F-1.2)
  nps: { avgIncomeMonthly: number; firstYear?: number; joinYears: number } // 국민연금 간이 추정 입력 (만원/월, 년)
  spouse: SpouseState // 부부 모드 (F-1.3)
  mutualAid: MutualAidState // 교직원 공제회 (전용 탭)
  mutualAidAsOf: string
  extension: ExtensionState // 정년연장 시나리오 (검토안, M7)
  setAssets: (a: AssetMix[]) => void
  resetAssets: () => void
  setSim: (p: Partial<Pick<AppState, 'init' | 'monthly' | 'years'>>) => void
  setHoldings: (h: Holding[]) => void
  patchHolding: (i: number, p: Partial<Holding>) => void
  setRetirement: (p: Partial<RetirementInput>) => void
  setTeacher: (p: Partial<TeacherInput>) => void
  setIncomeSources: (s: IncomeSource[]) => void
  setDiag: (p: Partial<Pick<AppState, 'financialIncomeAnnual' | 'propertyTaxBase' | 'housePrice'>>) => void
  setRuleCheckOptIn: (v: boolean) => void
  setProfile: (p: Partial<Pick<AppState, 'preset' | 'officialRank' | 'birthYear' | 'onboarded'>>) => void
  setNps: (p: Partial<AppState['nps']>) => void
  setSpouse: (p: Partial<SpouseState>) => void
  setMutualAid: (p: Partial<MutualAidState>) => void
  setExtension: (p: Partial<ExtensionState>) => void
  saveScenario: (name: string) => void
  loadScenario: (id: string) => void
  deleteScenario: (id: string) => void
}

export interface MutualAidState {
  queriedTotal: number // The-K 조회 예상 총 급여금 세후 (만) — 원금+이자−세금 포함된 값
  queriedBaseDate: string // 조회의 '추정 기준일' (그 시점까지 납입 가정한 추정)
  monthlyContribution: number // 계획 월 납입 (만) — 앞으로 낼 금액
  queriedMonthlyContribution?: number // 조회 당시 월 납입 (만) — The-K 추정이 가정한 납입액. 계획과 다르면 차액을 반영
  accrualRatePct: number // 적립 급여율 (연 %, 변동) — 연장 구간 계산용
  payoutYears: number // 분할급여 수령 기간 (년)
  payoutRatePct: number // 분할급여율 (연 %, 변동)
}

// 정년연장 검토안 시나리오 입력 — 금액은 원/월, 0 = 엔진 자동값 사용
export interface ExtensionState {
  wagePct: number // 연장 기간 지급률 (검토안 약 70)
  accrue: boolean // 연장 기간 연금 재직 산입 가정 (검토안 미명시)
  rehireMonths: number // 재고용 개월 (0 = 선택 안 함)
  rehireMonthly: number // 재고용 월급여 (원, 검토안 최저임금 수준 ≈ 200만)
  horizonAge: number // 누적 비교 종료 나이
  wageOverride: number // 직전 세전 월소득 수동값 (원, 0 = 자동)
  pensionOverride: number // 예상 연금월액 수동값 (원, 0 = 자동)
}

export interface SpouseState {
  enabled: boolean
  isEmployee: boolean // 배우자 직장가입(재직) 여부
  monthlySalary: number // 만원/월 (직장일 때)
  publicPensionAnnual: number // 만원/년
  privatePensionAnnual: number // 만원/년
  propertyTaxBase: number // 만원 (배우자 명의 재산 과표)
}

export interface SavedScenario {
  id: string
  name: string
  savedAt: string
  retirement: RetirementInput
  incomeSources: IncomeSource[]
}

function update(s: AppState, patch: Partial<AppState>) {
  return { ...patch, ...derive({...s,...patch}) }
}
export function restore(s: AppState, data: Partial<AppState>) {
  const r = {...s.retirement,...data.retirement}
  // 가져온 계획의 기준연도는 그 계획 것만 쓴다 (없으면 derive가 그 계획의 마지막 수정 연도로 정함)
  if (data.retirement) r.baseYear = data.retirement.baseYear
  if (!data.retirement?.birthDate) {
    r.legacy = true
    r.linked = false
    r.birthDate = (data.birthYear ?? s.birthYear) + '-01-01'
    r.retireDate = ((data.birthYear ?? s.birthYear) + r.startAge) + '-01-01'
    r.publicToday = r.publicMonthly / (r.inflFactorToRetire || 1)
    r.publicMode = 'manual'
  }
  return {...s,...update(s,{...data,retirement:r})}
}

export const useStore = create<AppState>()(
  persist<AppState>(
    (set) => ({
      assets: structuredClone(DEFAULT_ASSETS),
      assetsAsOf: AS_OF_SEED,
      init: 1000,
      monthly: 50,
      years: 10,
      simAsOf: AS_OF_SEED,
      holdings: structuredClone(HOLD_NOW),
      retirement: structuredClone(DEFAULT_RETIREMENT),
      retirementAsOf: AS_OF_SEED,
      teacher: structuredClone(DEFAULT_TEACHER),
      teacherAsOf: AS_OF_SEED,
      setAssets: (assets) => {
        if(assets.length) set(s=>update(s,{ assets:assets.map(a=>({...a,mu:bound(a.mu,-100,100),vol:bound(a.vol,0,100)})), assetsAsOf: now() }))
      },
      resetAssets: () =>
        set(s=>update(s,{ assets: structuredClone(DEFAULT_ASSETS), assetsAsOf: now() })),
      setSim: (p) => set(s=>update(s,{ ...p, init:Math.max(0,p.init??s.init), simAsOf: now() })),
      setHoldings: (holdings) => set(s=>update(s,{ holdings })),
      patchHolding: (i, p) =>
        set((s) => update(s,{
          holdings: s.holdings.map((h, j) => (j === i ? { ...h, ...p, asOf: now() } : h)),
        })),
      setRetirement: (p) =>
        set(s => {
          const r = {...s.retirement,...p}
          if (p.startAge !== undefined && !p.retireDate) {
            const y = s.birthYear + Math.round(bound(p.startAge,18,95))
            // 정년연장 시 원래 퇴직일을 유지해 연장 기간의 이중 합산을 막는다.
            const base = s.teacher.retireDate
            const shift = p.startAge - ageAt(r.birthDate??s.birthYear+'-01-01',base)
            r.retireDate = (+base.slice(0,4)+shift) + base.slice(4)
            if(!validDate(r.retireDate)) r.retireDate = y + '-03-01'
          }
          if (p.publicMonthly !== undefined && !p.publicMode) {
            r.publicMode='manual'
            r.publicToday = p.publicMonthly / (p.inflFactorToRetire ?? r.inflFactorToRetire ?? 1)
          }
          if (p.reservePool!==undefined && p.aidInPool===undefined) r.aidInPool=Math.min(r.aidInPool??0,Math.max(0,p.reservePool))
          const teacher = p.retireDate ? {...s.teacher,retireDate:p.retireDate} : s.teacher
          return update(s,{retirement:r,teacher,retirementAsOf:now()})
        }),
      setTeacher: (p) => set(s => update(s,{ teacher:{...s.teacher,...p},teacherAsOf:now(),
          retirement:p.retireDate ? {...s.retirement,retireDate:p.retireDate} : s.retirement })),
      incomeSources: [],
      incomeSourcesAsOf: AS_OF_SEED,
      scenarios: [],
      financialIncomeAnnual: 0,
      propertyTaxBase: 20000,
      housePrice: 0, // 주택 시세 (만) — 주택연금 월지급금 추정용

      diagAsOf: AS_OF_SEED,
      setIncomeSources: (incomeSources) => set({ incomeSources, incomeSourcesAsOf: now() }),
      setDiag: (p) => set({ ...p, diagAsOf: now() }),
      ruleCheckOptIn: false,
      setRuleCheckOptIn: (ruleCheckOptIn) => set({ ruleCheckOptIn }),
      preset: 'teacher',
      officialRank: 7,
      birthYear: 1970,
      onboarded: false,
      nps: { firstYear: 2006, avgIncomeMonthly: 300, joinYears: 20 },
      spouse: { enabled: false, isEmployee: false, monthlySalary: 0, publicPensionAnnual: 0, privatePensionAnnual: 0, propertyTaxBase: 0 },
      setProfile: (p) => set(s=>{
        const r = {...s.retirement}
        if (p.birthYear && p.birthYear>=1900 && p.birthYear<=new Date().getFullYear()) r.birthDate=p.birthYear+'-01-01'
        if (p.preset && p.preset!==s.preset) Object.assign(r,{publicMode:'manual',publicToday:0,publicStartAge:65})
        return update(s,{...p,retirement:r})
      }),
      setNps: (p) => set((s) => update(s,{ nps: { ...s.nps, ...p } })),
      setSpouse: (p) => set((s) => ({ spouse: { ...s.spouse, ...p } })),
      // accrualRatePct는 변동금리 — The-K 공시 장기저축급여율로 갱신할 것. 분할급여율(payoutRatePct)과 별개
      mutualAid: { queriedTotal: 0, queriedBaseDate: '', monthlyContribution: 30, accrualRatePct: 4.95, payoutYears: 10, payoutRatePct: 3.8 },
      mutualAidAsOf: AS_OF_SEED,
      setMutualAid: (p) => set((s) => ({ mutualAid: { ...s.mutualAid, ...p }, mutualAidAsOf: now() })),
      extension: { wagePct: 70, accrue: true, rehireMonths: 12, rehireMonthly: 2_000_000, horizonAge: 85, wageOverride: 0, pensionOverride: 0 },
      setExtension: (p) => set((s) => ({ extension: { ...s.extension, ...p } })),
      saveScenario: (name) =>
        set((s) => ({
          scenarios: [
            ...s.scenarios,
            {
              id: crypto.randomUUID(),
              name,
              savedAt: now(),
              retirement: structuredClone(s.retirement),
              incomeSources: structuredClone(s.incomeSources),
            },
          ],
        })),
      loadScenario: (id) =>
        set((s) => {
          const sc = s.scenarios.find((x) => x.id === id)
          if (!sc) return {}
          return update(s,{
            retirement: {...structuredClone(sc.retirement),linked:false,publicMode:'manual',baseYear:sc.retirement.baseYear ?? (+String(sc.savedAt ?? '').slice(0,4) || undefined)},
            teacher: {...s.teacher,retireDate:sc.retirement.retireDate??s.teacher.retireDate},
            birthYear: Number(sc.retirement.birthDate?.slice(0,4)) || s.birthYear,
            incomeSources: structuredClone(sc.incomeSources),
            retirementAsOf: now(),
            incomeSourcesAsOf: now(),
          })
        }),
      deleteScenario: (id) => set((s) => ({ scenarios: s.scenarios.filter((x) => x.id !== id) })),
    }),
    { name: 'pension-compass-v1', merge: (saved, current) => {
      // 이전 버전 저장분을 처음 변환할 때 원본을 따로 보관해 되돌릴 수 있게 한다
      if (saved && !(saved as Partial<AppState>).retirement?.birthDate && !localStorage.getItem(LEGACY_BACKUP_KEY))
        localStorage.setItem(LEGACY_BACKUP_KEY, localStorage.getItem('pension-compass-v1') ?? '')
      return saved ? restore(current,saved as Partial<AppState>) : current
    } },
  ),
)

// JSON 내보내기/가져오기 — 개인 데이터는 파일로만 이동 (외부 전송 없음, NF-1)
export function exportJSON(): string {
  const s = useStore.getState()
  return JSON.stringify(
    {
      app: 'pension-compass',
      schema: 2,
      exportedAt: now(),
      data: {
        assets: s.assets,
        assetsAsOf: s.assetsAsOf,
        init: s.init,
        monthly: s.monthly,
        years: s.years,
        simAsOf: s.simAsOf,
        holdings: s.holdings,
        retirement: s.retirement,
        retirementAsOf: s.retirementAsOf,
        teacher: s.teacher,
        teacherAsOf: s.teacherAsOf,
        incomeSources: s.incomeSources,
        incomeSourcesAsOf: s.incomeSourcesAsOf,
        scenarios: s.scenarios,
        financialIncomeAnnual: s.financialIncomeAnnual,
        housePrice: s.housePrice,
        propertyTaxBase: s.propertyTaxBase,
        diagAsOf: s.diagAsOf,
        preset: s.preset,
        officialRank: s.officialRank,
        birthYear: s.birthYear,
        onboarded: s.onboarded,
        nps: s.nps,
        spouse: s.spouse,
        mutualAid: s.mutualAid,
        mutualAidAsOf: s.mutualAidAsOf,
        extension: s.extension,
      },
    },
    null,
    2,
  )
}

export function importJSON(text: string): { ok: boolean; error?: string } {
  try {
    const parsed = JSON.parse(text)
    if (parsed?.schema!==undefined && ![1,2].includes(parsed.schema)) return {ok:false,error:'지원하지 않는 백업 버전입니다.'}
    if (parsed?.app !== 'pension-compass' || !parsed?.data)
      return { ok: false, error: '연금나침반 내보내기 파일이 아닙니다' }
    const d = parsed.data
    const rowsValid = (rows:Holding[]) => Array.isArray(rows) && rows.every(h=>h && typeof h.name==='string' &&
      ['eq','safe','trf'].includes(h.cls) && ['IRP','연금저축'].includes(h.acct) && [h.amt,h.sh,h.buy,h.cur].every(v=>Number.isFinite(v) && v>=0))
    if (!d.holdingsMerge && !rowsValid(d.holdings)) return {ok:false,error:'계좌 정보를 확인하세요.'}
    // 부분 가져오기: 동기화 스크립트가 만든 계좌 단위 병합 파일
    if (d.holdingsMerge) {
      const m = d.holdingsMerge as { acct: Holding['acct']; rows: Holding[] }[]
      if (!Array.isArray(m) || !m.every(g=>['IRP','연금저축'].includes(g.acct) && rowsValid(g.rows) && g.rows.every(h=>h.acct===g.acct))) return { ok: false, error: 'holdingsMerge 구조 오류' }
      let holdings = useStore.getState().holdings
      for (const g of m) holdings = mergeHoldingsByAccount(holdings, g.acct, g.rows)
      useStore.getState().setHoldings(holdings)
      return { ok: true }
    }
    if (!Array.isArray(d.assets) || !d.assets.length || !Array.isArray(d.incomeSources) ||
      !d.retirement || !Number.isInteger(d.birthYear) || !validDate(d.teacher?.retireDate) ||
      !validDate(d.teacher?.appointedDate) || !Number.isInteger(d.retirement.startAge) ||
      d.retirement.startAge<18 || d.retirement.startAge>95 ||
      !['targetMonthly','inflation','potInitial','privateAnnual','reservePool','publicMonthly','potReturn','endAge','housingMonthly','housingStartAge'].every(k=>Number.isFinite(d.retirement[k])) ||
      !d.assets.every((a:AssetMix)=>[a.w,a.mu,a.vol].every(Number.isFinite)) ||
      !Array.isArray(d.scenarios) || !d.scenarios.every((x:SavedScenario)=>x?.retirement && Array.isArray(x.incomeSources)) ||
      !Number.isFinite(d.years) || d.years<0 || d.years>100 || !Number.isInteger(d.years) ||
      !Number.isFinite(d.teacher.currentGrade) || !Number.isFinite(d.teacher.allowanceFactor) ||
      !Number.isFinite(d.monthly) || !Number.isFinite(d.init) || !Number.isFinite(d.retirement.targetMonthly) ||
      (d.retirement.birthDate!==undefined && !validDate(d.retirement.birthDate)) ||
      (d.retirement.retireDate!==undefined && !validDate(d.retirement.retireDate)) ||
      !d.incomeSources.every((x:IncomeSource)=>x && typeof x.label==='string' && Number.isFinite(x.monthlyAmount) && Number.isInteger(x.startAge)) || !d.nps || !d.mutualAid || !d.spouse || !d.extension)
      return {ok:false,error:'필수 항목이나 날짜, 금액을 확인하세요.'}
    if (!Array.isArray(d.assets) || !Array.isArray(d.holdings) || typeof d.retirement !== 'object')
      return { ok: false, error: '파일 구조가 올바르지 않습니다' }
    const keys = Object.keys(JSON.parse(exportJSON()).data)
    const safe = Object.fromEntries(keys.filter(k=>Object.hasOwnProperty.call(d,k)).map(k=>[k,d[k]]))
    useStore.setState(restore(useStore.getInitialState(),safe))
    return { ok: true }
  } catch {
    return { ok: false, error: 'JSON 파싱 실패' }
  }
}
