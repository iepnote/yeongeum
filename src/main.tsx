import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// 글꼴은 조각 분할 파일로 함께 빌드해 같은 주소에서 내려준다 (외부 서버 접속 없음)
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
