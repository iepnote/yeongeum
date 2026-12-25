import { useEffect, useState } from 'react'
import rulesJson from '../rules/rules-2026.json'
import { useStore } from '../store/useStore'

// NF-1: 네트워크는 opt-in 룰 버전 체크뿐 — 보내는 것 없음(GET 1회), 기본 꺼짐.
// 톱바용 컴팩트 버튼 — 클릭 = 옵트인 토글. 상세 신선도 점검은 진단 리포트의 갱신 체크리스트에 있다
const MANIFEST_URL = 'https://raw.githubusercontent.com/iepnote/yeongeum/main/src/rules/rules-manifest.json'

export function RuleCheck() {
  const { ruleCheckOptIn, setRuleCheckOptIn } = useStore()
  const [latestYear, setLatestYear] = useState<number | null>(null)

  useEffect(() => {
    if (!ruleCheckOptIn) {
      setLatestYear(null)
      return
    }
    const controller = new AbortController()
    fetch(MANIFEST_URL,{signal:controller.signal,cache:'no-store'})
      .then((r) => {if(!r.ok)throw Error();return r.json()})
      .then((m: { latestYear: number; revision?: number }) => setLatestYear(m.latestYear*1000+(m.revision??0)))
      .catch(() => {if(!controller.signal.aborted)setLatestYear(-1)})
    return ()=>controller.abort()
  }, [ruleCheckOptIn])

  const outdated = latestYear !== null && latestYear > rulesJson.year*1000+rulesJson.revision
  return (
    <button
      onClick={() => setRuleCheckOptIn(!ruleCheckOptIn)}
      title="켜면 룰 버전만 온라인으로 확인합니다 (개인정보 전송 없음). 다시 누르면 끔"
      style={outdated ? { color: 'var(--crit)', borderColor: 'var(--crit)' } : undefined}
    >
      {!ruleCheckOptIn ? '계산 기준 업데이트 확인'
        : latestYear===null ? '확인 중…' : latestYear<0 ? '확인 실패 · 눌러서 끄기'
        : outdated ? '새 계산 기준이 있습니다' : '앱 배포본과 비교 완료 · 눌러서 끄기'}
    </button>
  )
}
