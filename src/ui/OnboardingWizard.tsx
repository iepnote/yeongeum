import { useState } from 'react'
import { useStore, now, importJSON } from '../store/useStore'
import { ageAt, derive, validDate } from '../engine/plan'
import { npsOpenAge } from '../engine/pension/nps'
import { openAgeOf } from '../engine/pension/teacher'
import type { Rules } from '../engine/types'
import raw from '../rules/rules-2026.json'
const rules=raw as unknown as Rules

export function OnboardingWizard() {
  const {onboarded} = useStore()
  const [step,next] = useState(0)
  const [birth,B] = useState('')
  const [date,D] = useState('')
  const [appointed,A] = useState('')
  const [job,J] = useState<'teacher'|'official'|'employee'|'self'>('teacher')
  const [couple,C] = useState(false)
  const [house,H] = useState(false)
  const [v,V] = useState<Record<string,string>>({})
  if (onboarded) return null
  const civil=job==='teacher'||job==='official'
  const year=+birth.slice(0,4)
  const open=civil?openAgeOf(+date.slice(0,4),rules.publicPensionTeacher):npsOpenAge(year,rules)
  const amount=(key:string)=>Number(v[key]||0)
  const field=(key:string,label:string,placeholder='0')=><label className="field">{label}
    <input type="number" min="0" step="any" placeholder={placeholder} value={v[key]??''}
      onChange={e=>{const value=e.target.value; V(prev=>({...prev,[key]:value}))}}/></label>
  const demoPlan=()=>{
    const base=useStore.getInitialState()
    const sample={...base, onboarded:true, retirement:{...base.retirement,demo:true,retireDate:base.teacher.retireDate,birthDate:'1970-01-01'}}
    useStore.setState({...sample,...derive(sample)})
  }
  const build=()=>{
    const base=useStore.getInitialState()
    const stamp=now()
    const cfg={...base, onboarded:true, birthYear:year,preset:job,
      spouse:{...base.spouse,enabled:couple},propertyTaxBase:0,housePrice:house?amount('home'):0,
      nps:{firstYear:Math.max(1988,year+23),avgIncomeMonthly:0,joinYears:0},
      teacher:{...base.teacher,appointedDate:civil?appointed:date,retireDate:date,currentGrade:amount('grade')||1,asOfDate:stamp},
      mutualAid:{...base.mutualAid,monthlyContribution:0},
      monthly:amount('deposit'),teacherAsOf:stamp,simAsOf:stamp,retirementAsOf:stamp,
      holdings:base.holdings.filter((_,i)=>i===1||i===4).map((h,i)=>({...h,name:'계좌 합계 · 구성 미입력',amt:amount(i?'irp':'saving'),asOf:stamp})),
      retirement:{...base.retirement,birthDate:birth,retireDate:date,targetMonthlyToday:amount('goal'),
        publicToday:amount('public'),publicStartAge:amount('open')||open,linked:true,publicMode:'manual' as const,
        privateAnnual:amount('annual'),reservePool:amount('pool'),demo:false}}
    return {...cfg,...derive(cfg)}
  }
  // 인출 계획 제안값: 퇴직 시 예상 잔액을 수령 햇수로 나눈 금액, 저율 과세 한도 이내. 칸에 보이게 채워 사용자가 고칠 수 있다
  const suggestAnnual=()=>{
    const r=build().retirement
    const years=r.endAge-Math.max(rules.pensionOpenAge.privatePensionEarliest,r.startAge)+1
    return Math.min(rules.tax.privatePension.annualLimit/10000,Math.floor(r.potInitial/Math.max(1,years)/10)*10)
  }
  const steps=['기본 정보','연금','자산과 저축','생활비']
  return <div className="veil"><form className="card wizard" role="dialog" aria-modal="true" aria-label="시작 설정"
    onSubmit={e=>{
      e.preventDefault()
      if(!validDate(birth)||!validDate(date)||ageAt(birth,date)<18||ageAt(birth,date)>95||year<1900||year>new Date().getFullYear()||date.slice(0,4)<String(new Date().getFullYear())||
        (civil&&(!validDate(appointed)||appointed>=date||appointed<=birth))) return alert('생년월일과 임용일, 퇴직일 순서를 확인해 주세요. 올해 이후 퇴직, 만 18~95세를 지원합니다.')
      if(amount('grade')>40 || !Number.isInteger(amount('grade')))return alert('호봉은 1~40 사이의 정수로 입력해 주세요.')
      if(amount('open') && (amount('open')<40||amount('open')>100||!Number.isInteger(amount('open'))))return alert('개시 나이를 40~100세 정수로 입력해 주세요.')
      if(step===3 && !amount('goal'))return alert('목표 생활비를 입력해 주세요.')
      if(step===2 && v.annual===undefined){const n=suggestAnnual(); if(n>0)V(prev=>({...prev,annual:String(n)}))}
      if(step<3)next(step+1)
      else useStore.setState(build())
    }}>
    {useStore.getState().retirement.birthDate && <button type="button" onClick={()=>useStore.getState().setProfile({onboarded:true})}>← 기존 계획으로 돌아가기</button>}
    <div className="eyebrow">연금나침반　/　{step+1} of 4</div>
    <progress value={step+1} max={4}/>
    <h1>{['언제 은퇴하시나요?','매달 받을 공적연금은요?','지금 얼마를 모으셨나요?','한 달에 얼마가 필요할까요?'][step]}</h1>
    <p className="sub">{steps[step]} · 금액은 만원 단위입니다. 비워 둔 금액은 0원으로 시작해요.</p>
    {step===0&&<>
      <label className="field">직업<select value={job} onChange={e=>J(e.target.value as typeof job)}>
        <option value="teacher">교사</option><option value="official">일반직 공무원</option><option value="employee">회사원</option><option value="self">자영업</option></select></label>
      <label className="field">생년월일<input type="date" required value={birth} onChange={e=>B(e.target.value)}/></label>
      {civil&&<label className="field">임용일<input type="date" required value={appointed} onChange={e=>A(e.target.value)}/></label>}
      <label className="field">퇴직 예정일<input type="date" required value={date} onChange={e=>D(e.target.value)}/></label>
      <label><input type="checkbox" checked={couple} onChange={e=>C(e.target.checked)}/> 배우자 정보도 관리</label>
    </>}
    {step===1&&<>
      {field('public','공단 예상연금 월액 · 현재 가치')}
      {field('open','받기 시작할 나이 · 만 세',String(open))}
      {civil&&field('grade','현재 호봉 · 간편 추정용','미입력 시 1호봉')}
      <p className="note">조회액이 없으면 나중에 은퇴 설계의 공적연금에서 추정할 수 있어요. 개시 나이는 일반 기준이며 특례는 직접 확인해 주세요.</p>
    </>}
    {step===2&&<>
      {field('saving','연금저축 잔액')}{field('irp','IRP 잔액')}{field('deposit','두 계좌 월 납입액 합계')}
      {field('pool','퇴직 시 비상자금 · 연금계좌 제외')}
      <label><input type="checkbox" checked={house} onChange={e=>H(e.target.checked)}/> 자가 보유</label>
      {house&&field('home','주택 시세 · 주택연금은 별도 선택')}
    </>}
    {step===3&&<>
      {field('goal','현재 기준 월 목표 생활비','필수')}{field('annual','퇴직 후 연간 사적연금 인출 계획 · 세전')}
      <p className="note">인출 계획에는 퇴직 시 예상 잔액을 {rules.pensionOpenAge.privatePensionEarliest}세 이후 수령 햇수로 나눈 제안값을 넣었어요(연 {(rules.tax.privatePension.annualLimit/10000).toLocaleString('ko-KR')}만 원 이내). 바꾸거나 비울 수 있습니다. 초기 투자 가정은 예시 배분을 사용합니다. 내 자산에서 조정하세요. 비상자금 소진 후 개시한 사적연금에서 추가 인출하는 설정을 변경할 수 있습니다.</p>
    </>}
    <div className="actions">
      {step===0?<button type="button" onClick={demoPlan}>예시로 둘러보기</button>:<button type="button" onClick={()=>next(step-1)}>이전</button>}
      <button className="primary">{step===3?'내 계획 보기':'다음'}</button>
    </div>
    {step===0&&<details><summary>저장한 백업으로 시작하기</summary>
      <input type="file" aria-label="백업 파일" accept=".json" onChange={async e=>{
        const f=e.target.files?.[0]
        if(!f||!confirm('전체 백업으로 기존 설정을 교체할까요?'))return
        const text=await f.text()
        try{if(!JSON.parse(text)?.data?.retirement)return alert('전체 백업 파일을 선택해 주세요.')}catch{return alert('JSON 형식을 확인하세요.')}
        const res=importJSON(text)
        if(!res.ok)alert(res.error)
      }}/></details>}
    <p className="note">이 브라우저에 저장됩니다. 결과는 가정에 따른 추정치로, 실제 지급액과 세금은 공단과 전문가에게 확인하세요.</p>
  </form></div>
}
