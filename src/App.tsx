import { useRef, useState } from 'react'
import rules from './rules/rules-2026.json'
import { exportJSON, importJSON, useStore } from './store/useStore'
import { LockGate, LockSettings, getLock } from './ui/LockGate'
import { AllocationCard } from './ui/AllocationCard'
import { SimulationCard } from './ui/SimulationCard'
import { HoldingsCard } from './ui/HoldingsCard'
import { RetirementCard } from './ui/RetirementCard'
import { TeacherCard } from './ui/TeacherCard'
import { NpsCard } from './ui/NpsCard'
import { ReportCard } from './ui/ReportCard'
import { RuleCheck } from './ui/FreshnessBar'
import { OnboardingWizard } from './ui/OnboardingWizard'
import { HomeCard } from './ui/HomeCard'
import { IncomeSourcesCard } from './ui/IncomeSourcesCard'
import { MutualAidCard } from './ui/MutualAidCard'
import { TaxGuideCard } from './ui/TaxGuideCard'
import { OpinionCard } from './ui/OpinionCard'
import { AccountGuideCard } from './ui/AccountGuideCard'
import { ExtensionCard } from './ui/ExtensionCard'

const MAIN_TABS = ['홈', '내 자산', '은퇴 설계', '진단'] as const
const SUB_TABS = ['자산 구성', '시뮬레이션 · 스트레스', '보유 현황'] as const
const RETIRE_SUB_TABS = ['공적연금', '교직원 공제회', '추가 수입원', '정년연장', '생활비 계획'] as const

// 테마 (백로그 5): 자동(OS) → 다크 → 라이트 순환, localStorage 유지
const THEME_KEY = 'pension-compass-theme'
type Theme = 'auto' | 'dark' | 'light'
function applyTheme(t: Theme) {
  if (t === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}

export default function App() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [lockOpen, setLockOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [subTab, setSubTab] = useState(0)
  const [retireSubTab, setRetireSubTab] = useState(4)
  const [advice, setAdvice] = useState(false)
  function navigate(i:number) {
    setTab(i)
    if(i===2)setRetireSubTab(4)
    if(i===1)setSubTab(2)
    if(i===3)setAdvice(false)
    window.scrollTo(0,0)
  }
  const [theme, setTheme] = useState<Theme>(() => {
    const t = (localStorage.getItem(THEME_KEY) as Theme) ?? 'auto'
    applyTheme(t)
    return t
  })
  const cycleTheme = () => {
    const next: Theme = theme === 'auto' ? 'dark' : theme === 'dark' ? 'light' : 'auto'
    localStorage.setItem(THEME_KEY, next)
    applyTheme(next)
    setTheme(next)
  }
  const { preset, setProfile, retirement, onboarded, setRetirement } = useStore()

  const onExport = () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `연금나침반_${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    e.target.value = ''
    if(!confirm('백업 내용으로 현재 정보를 변경합니다. 계속할까요?'))return
    const r = importJSON(await f.text())
    if (!r.ok) alert(`가져오기 실패: ${r.error}`)
    e.target.value = ''
  }

  return (
    <LockGate>
      <div className="wrap">
        {!onboarded ? <OnboardingWizard/> : <>
        <header className="topbar">
          <h1 className="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="var(--btn)"/><path d="M23 7 18 18 9 25 14 14Z" fill="var(--meter)"/><path d="M23 7 18 18 14 14Z" fill="var(--on-btn)"/></svg>연금나침반</h1>
          <nav className="tabs main" aria-label="주요 메뉴">
            {MAIN_TABS.map((t,i)=><button key={t} aria-current={tab===i?'page':undefined} className={tab===i?'active':''} onClick={()=>navigate(i)}>{t}</button>)}
          </nav>
          <details className="settings"><summary>설정 · 도움말</summary>
          <div className="menu" onClick={e=>{if((e.target as HTMLElement).tagName==='BUTTON' && (e.target as HTMLElement).dataset.guide)e.currentTarget.closest('details')?.removeAttribute('open')}}>
            <b>이 기기에서 관리 · {rules.year} 기준</b>
            <button data-guide="1" onClick={()=>navigate(5)}>분리과세 안내</button>
            <button data-guide="1" onClick={()=>navigate(6)}>연금계좌 알아보기</button>
            <button onClick={onExport}>내 정보 백업</button>
            <button onClick={() => fileRef.current?.click()}>백업 복원</button>
            <button onClick={() => setLockOpen((v) => !v)}>{getLock() ? '🔒 잠금 변경' : '🔓 잠금 설정'}</button>
            <button onClick={cycleTheme} title="테마 전환 (자동/다크/라이트)">
              {theme === 'auto' ? '🌗 자동' : theme === 'dark' ? '🌙 다크' : '☀️ 라이트'}
            </button>
            <RuleCheck />
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={onImport} />
            {lockOpen && <LockSettings onClose={() => setLockOpen(false)} />}
            <small>잠금은 열람을 제한합니다. 저장 정보와 백업 파일은 암호화되지 않습니다.</small>
            <button onClick={()=>{if(confirm('새 계획을 완성하면 기존 계획과 저장한 시나리오가 교체됩니다. 먼저 백업하셨나요?'))setProfile({onboarded:false})}}>처음부터 다시 설정</button>
          </div></details>
        </header>
        {(tab===5||tab===6)&&<button onClick={()=>navigate(0)}>← 홈으로</button>}
        {(retirement.demo||retirement.legacy)&&<div className="notice">
          {retirement.demo?'예시 계획입니다. 개인 자산과 무관한 가상 금액입니다.':'이전 버전의 계획입니다. 날짜와 예시 금액, 연금 잔액을 확인하세요.'}
          {retirement.demo?<button onClick={()=>setProfile({onboarded:false})}>내 정보로 시작</button>:<button onClick={()=>setRetirement({legacy:false})}>확인했어요</button>}
        </div>}
        {tab === 0 && <HomeCard goTab={navigate} />}

        {tab === 1 && (
          <>
            <div className="tabs sub">
              {[2,0,1].map(i => (
                <button key={i} className={i === subTab ? 'active' : ''} onClick={() => setSubTab(i)}>
                  {SUB_TABS[i]}
                </button>
              ))}
            </div>
            {subTab === 0 && <AllocationCard />}
            {subTab === 1 && <SimulationCard />}
            {subTab === 2 && <HoldingsCard />}
          </>
        )}

        {tab === 2 && (
          <>
            <div className="tabs sub">
              {[4,0,1,2,3].map(i => (
                <button key={i} className={i === retireSubTab ? 'active' : ''} onClick={() => setRetireSubTab(i)}>
                  {RETIRE_SUB_TABS[i]}
                </button>
              ))}
            </div>
            {retireSubTab === 0 && (
              <>
                <div className="controls" style={{ marginBottom: 12 }}>
                  <div className="ctl">
                    <label>직업 선택 · 변경 시 주 연금 재설정</label>
                    <select value={preset} onChange={(e) => setProfile({ preset: e.target.value as typeof preset })}>
                      <option value="teacher">교사 (공무원연금)</option>
                      <option value="official">일반직 공무원 (공무원연금)</option>
                      <option value="employee">회사원 (국민연금)</option>
                      <option value="self">자영업 (국민연금 지역)</option>
                    </select>
                  </div>
                </div>
                {preset === 'teacher' || preset === 'official' ? <TeacherCard /> : <NpsCard />}
              </>
            )}
            {retireSubTab === 1 && <MutualAidCard />}
            {retireSubTab === 2 && <IncomeSourcesCard />}
            {retireSubTab === 3 && <ExtensionCard />}
            {retireSubTab === 4 && <RetirementCard />}
          </>
        )}

        {tab===3&&<>
          <div className="tabs sub"><button className={!advice?'active':''} onClick={()=>setAdvice(false)}>진단 결과</button>
          <button className={advice?'active':''} onClick={()=>setAdvice(true)}>종합 의견</button></div>
          {advice?<OpinionCard/>:<ReportCard/>}
        </>}



        {tab === 5 && <TaxGuideCard />}

        {tab === 6 && <AccountGuideCard />}



        <div className="note">
          민예원선생님(iepnote@gmail.com)이 대책 없는 노후를 걱정하며 만들어보았습니다. 모든 수치는 가정에 따른
          근사치이며 투자자문·세무대리가 아니니 꼭 전문가와 상담하세요.
        </div>
        </>}
      </div>
    </LockGate>
  )
}
