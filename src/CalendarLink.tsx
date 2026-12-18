import {useEffect,useRef,useState} from 'react'

interface Status { connected:boolean; pending:number; issue?:string }
interface Props {
  enabled:boolean
  name:string
  count:number
  changes:number
  request:(path:string,body:unknown)=>Promise<any>
}

export default function CalendarLink({enabled,name,count,changes,request}:Props){
  const [status,setStatus]=useState<Status>()
  const [message,notify]=useState('')
  const [busy,setBusy]=useState(false)
  const details=useRef<HTMLDetailsElement>(null)
  const running=useRef(false)
  const queued=useRef(false)
  const lastChange=useRef(changes)
  const started=useRef(false)

  async function run(action:string,body:unknown={}){
    if(running.current){
      if(action==='sync')queued.current=true
      return
    }
    running.current=true
    setBusy(true)
    notify('')
    try{
      const result=await request('kakao/'+action,body)
      if(action==='authorize'){
        location.assign(result.url)
        return
      }
      setStatus(result)
      if(action==='callback')notify('연결됐어요. 기존 일정은 아래 버튼으로 보낼 수 있어요.')
      if(action==='disconnect')notify('연결이 해제됐어요. 이미 보낸 일정은 톡캘린더에 남아 있어요.')
      if(action==='sync'&&!result.pending&&result.connected)notify('전송 대기 중인 일정이 없어요.')
    }catch(e){
      notify((e as Error).message==='401'?'이메일 인증 후 다시 연결해 주세요.':(e as Error).message)
      if(details.current)details.current.open=true
    }finally{
      running.current=false
      setBusy(false)
      if(queued.current){
        queued.current=false
        void run('sync')
      }
    }
  }

  useEffect(()=>{
    if(!enabled||started.current)return
    started.current=true
    const search=new URLSearchParams(location.search)
    const state=search.get('state')
    if(state&&(search.has('code')||search.has('error'))){
      history.replaceState(null,'',location.pathname+location.hash)
      if(details.current)details.current.open=true
      void run('callback',{state,code:search.get('code')})
    }else void run('status')
  },[enabled])
  useEffect(()=>{
    if(!enabled||lastChange.current===changes)return
    lastChange.current=changes
    void run('sync')
  },[enabled,changes])
  useEffect(()=>{
    if(busy||!status?.pending||status.issue||message)return
    const timer=setTimeout(()=>void run('sync'),1800)
    return ()=>clearTimeout(timer)
  },[busy,status,message])

  const label=!enabled?'설정 필요':busy?'처리 중…':status?.issue?'확인 필요':
    status?.pending?('전송 대기 '+status.pending+'건'):status?.connected?'연결됨':'연결하기'
  return <details className="calendarLink" ref={details}>
    <summary><strong>톡캘린더</strong> {name} · {label}</summary>
    {!enabled?<p>배포 서버에서 카카오 앱 설정을 완료하면 연결할 수 있어요.</p>:<>
      <p>{name} 담당 일정과 함께하는 일정, 그리고 신혼여행 일정의 제목·시간·장소·메모를 내 카카오 기본 캘린더로 보내요. 톡캘린더에서 변경한 내용은 여기에 반영되지 않아요.</p>
      <div className="calendarActions">
        <button disabled={busy} onClick={()=>run('authorize')}>{status?.connected?'다시 연결':'카카오 계정 연결'}</button>
        {status?.connected&&<>
          <button disabled={busy||!count} onClick={()=>{
            if(confirm('지난 일정 포함 '+count+'건을 내 톡캘린더에 보내고 기존 연결 일정을 갱신할까요?'))void run('bulk')
          }}>기존 일정 보내기 ({count})</button>
          <button disabled={busy} onClick={()=>run('sync')}>전송 재시도</button>
          <button disabled={busy} onClick={()=>{
            if(confirm('내 연결을 해제할까요? 이미 전송된 일정은 유지됩니다.'))void run('disconnect')
          }}>연결 해제</button>
        </>}
      </div>
      {status?.issue&&<p role="alert">{status.issue}</p>}
      <small aria-live="polite">{message}</small>
    </>}
  </details>
}
