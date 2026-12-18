import CalendarLink from './CalendarLink'
import {useState,useEffect,useRef,FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import './style.css'

type Kind='event'|'task'|'expense'|'trip'
interface Item {id:number;kind:Kind;title:string;memo:string;date:string;endDate?:string;time?:string;place?:string;transport?:string;category:string;person:string;amount:number;done:boolean}
interface State {calendarEnabled?:boolean;role:string;brideName:string;groomName:string;wedding:string;items:Item[]}
interface Sheet {name:string;rows:Record<string,Record<string,string|number>>;images:number[]}
const won=(n:number)=>n.toLocaleString('ko-KR')+'원'
const iso=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const lastDay=(i:Item)=>i.endDate||i.date
const inMonth=(i:Item,month:string)=>i.kind==='event'&&!!i.date&&i.date.slice(0,7)<=month&&lastDay(i).slice(0,7)>=month
const onDay=(i:Item,date:string)=>!!i.date&&i.date<=date&&date<=lastDay(i)
function weekLayout(events:Item[],dates:string[],month:string){
 const lanes:number[]=[]
 const bars=events.flatMap(item=>{
   const covered=dates.map((date,col)=>date.startsWith(month)&&onDay(item,date)?col:-1).filter(col=>col>=0)
   if(!covered.length)return []
   const start=covered[0],end=covered[covered.length-1]
   return [{item,start,end,continuesLeft:item.date<dates[start],continuesRight:lastDay(item)>dates[end]}]
 }).sort((a,b)=>a.start-b.start||b.end-a.end||a.item.id-b.item.id)
 const placed=bars.map(bar=>{
   const free=lanes.findIndex(end=>end<bar.start)
   const lane=free<0?lanes.length:free
   lanes[lane]=bar.end
   return {...bar,lane}
 })
 return {bars:placed,count:Math.max(1,lanes.length)}
}
const period=(i:Item)=>{
 if(!i.date)return '날짜 미정'
 const end=lastDay(i)
 if(end===i.date)return i.date.slice(5).replace('-','.')
 const offset=i.date.slice(0,4)===end.slice(0,4)?5:0
 return [i.date,end].map(d=>d.slice(offset).replaceAll('-','.')).join(' ~ ')
}
const today=iso(new Date())
const cats=['웨딩홀','드레스','스튜디오','예복','기타','스드메','웨딩밴드','가전','가구','이사','청모','신혼여행']
const people=['신부','신랑']
const owners=[...people,'']
const ownerColor=(person:string)=>person==='신부'?'bride':person==='신랑'?'groom':'green'
const tone=(i:Item)=>i.kind==='event'||i.category==='청모'?ownerColor(i.person):''
const labels={event:'일정',task:'준비 항목',expense:'지출',trip:'신혼여행'}
const tripNames:Record<string,string>={일정:'일정 · 동선',예산:'예산',선물:'선물'}
const tripCats=['일정','예산','선물']
async function api(path:string,body?:unknown){
 const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:path==='login'?AbortSignal.timeout(20000):undefined}:{})
 const json=await res.json().catch(()=>{throw Error('API 연결을 확인해 주세요.')})
 if(!res.ok)throw Error(res.status===401?'401':typeof json.detail==='string'?json.detail:'입력 내용을 확인해 주세요.')
 return json
}
function Bouquet(){
 return <svg viewBox="0 0 260 190" aria-hidden="true" className="flowers">
 {[[108,50,-38],[158,70,20],[199,36,42],[67,85,-57],[190,108,64]].map(([x,y,a],i)=><g key={i}>
 <path d={`M130 190 Q${x+10} 135 ${x} ${y}`} fill="none" stroke="#969775" strokeWidth="2"/>
 <g transform={`translate(${x} ${y}) rotate(${a})`}>
 <path d="M0 68 Q-30 51 -21 28 Q0 43 0 68 M0 54 Q2 24 25 22 Q19 47 0 54" fill="#9b9e7c"/>
 {Array.from({length:9},(_,j)=><ellipse key={j} rx="11" ry="20" cy="-13" transform={`rotate(${40*j})`} fill={i%2?'#f4ceb6':'#fffdf3'} stroke="#d6b79c" strokeWidth=".65"/>)}<circle r="8" fill="#c89459"/></g></g>)}
 </svg>
}
function Login({refresh}:{refresh:()=>void}){
 const [email,set]=useState(''),[sent,send]=useState(''),[error,fail]=useState(''),[busy,wait]=useState(false)
 async function submit(e:FormEvent<HTMLFormElement>){
 e.preventDefault()
 if(busy)return
 if(!e.currentTarget.checkValidity()){fail(sent?'인증 코드 숫자를 확인해 주세요.':'이메일 주소를 정확히 입력해 주세요.');return}
 wait(true);fail('')
 const code=String(new FormData(e.currentTarget).get('code')||'')
 try{const r=await api('login',{email:email.trim(),code})
 if(r.ok)refresh()
 else send(r.local?'로컬 테스트 코드 파일 · data/'+r.role+'.code':'이메일로 보낸 인증 코드를 입력해 주세요.')
 }catch(e){
 const error=e as Error
 fail(error.name==='TimeoutError'?'서버 응답이 늦어지고 있어요. 메일함을 확인한 뒤 다시 시도해 주세요.':error.name==='TypeError'?'서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.':error.message)
 }finally{wait(false)}
 }
 return <main className="login"><form noValidate onSubmit={submit}><Bouquet/><em>Our Vows</em><h1>우리의 결혼 준비</h1>
 <p>등록된 두 분의 이메일로만 입장할 수 있어요.</p>
 <label>이메일<input required type="email" placeholder="등록한 이메일 주소" readOnly={busy||!!sent} value={email} onChange={e=>set(e.target.value)}/></label>
 {sent&&<><small>{sent}</small><label>인증 코드<input name="code" autoFocus required pattern="[0-9]{6,10}" autoComplete="one-time-code" inputMode="numeric" placeholder="이메일로 받은 숫자"/></label></>}
 {error&&<p role="alert">{error}</p>}
 <button className="primary" disabled={busy}>{busy?(sent?'확인 중…':'발송 중…'):sent?'입장하기':'인증 코드 받기'}</button>
 {sent&&<button type="button" disabled={busy} onClick={()=>{send('');fail('')}}>이메일 변경 · 다시 받기</button>}</form></main>
}

function Archive(){
 const [sheets,set]=useState<Sheet[]>([]),[index,pick]=useState(0)
 useEffect(()=>{api('source').then(set).catch(()=>alert('자료를 불러올 수 없습니다.'))},[])
 const s=sheets[index]
 const cols=s?Array.from(new Set(Object.values(s.rows).flatMap(r=>Object.keys(r)))).sort():[]
 return <section><header><h2>원본 자료</h2><a href="/api/file/0">엑셀 다운로드 ↓</a></header>
 <select aria-label="시트 선택" value={index} onChange={e=>pick(+e.target.value)}>{sheets.map((v,i)=><option key={i} value={i}>{v.name}</option>)}</select>
 <p>가져온 시점의 자료입니다. 앱에서 변경한 내용은 별도로 저장됩니다.</p>
 {s&&<><div className="scroll"><table><tbody>{Object.entries(s.rows).map(([n,row])=><tr key={n}><th>{n}</th>{cols.map(c=><td key={c}>{typeof row[c]==='number'?row[c].toLocaleString():row[c]}</td>)}</tr>)}</tbody></table></div>
 {s.images.map(i=><a key={i} href={'/api/file/'+i} target="_blank"><img alt={s.name+' 자료 '+i} src={'/api/file/'+i}/></a>)}</>}
 </section>
}
function openEditor(dialog:HTMLDialogElement|null){
 if(dialog && !dialog.open) dialog.showModal()
}

function App(){
 const [data,set]=useState<State|null>(null),[err,fail]=useState(''),[tab,go]=useState(0),[draft,edit]=useState<Item|null>(null),[busy,wait]=useState(false)
 const [month,move]=useState(today.slice(0,7)),[filter,choose]=useState('')
 const serial=useRef(0)
 const [changes,markChange]=useState(0)
 async function refresh(){
 const n=++serial.current
 try{const v=await api('state');if(n===serial.current){set(v);fail('')}}catch(e){if(n!==serial.current)return;if((e as Error).message==='401'){edit(null);set(null);}else fail('연결을 확인하고 있어요.')}
 }
 useEffect(()=>{refresh()},[])
 useEffect(()=>{
 if(!data)return
 const sync=()=>{if(!document.hidden)void refresh()}
 const local=['localhost','127.0.0.1'].includes(location.hostname)
 const timer=setInterval(sync,local?1500:15000)
 document.addEventListener('visibilitychange',sync)
 return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
 },[!!data])
 if(!data)return <Login refresh={refresh}/>
 const {role,items,brideName,groomName,wedding}=data
 const nameOf=(person:string)=>person==='신부'?brideName:person==='신랑'?groomName:'함께'
 const tasks=items.filter(i=>i.kind==='task').reverse(),done=tasks.filter(t=>t.done).length
 const events=items.filter(i=>inMonth(i,month)).sort((a,b)=>a.date.localeCompare(b.date))
 const pending=items.filter(i=>i.kind==='event'&&!i.date)
 const expenses=items.filter(i=>i.kind==='expense')
 const sum=(cat='')=>expenses.reduce((s,i)=>s+(!cat||i.category===cat?i.amount:0),0)
 const trips=items.filter(i=>i.kind==='trip')
 const schedule=trips.filter(t=>t.category==='일정').sort((a,b)=>(a.date||'9999-99-99').localeCompare(b.date||'9999-99-99')||(a.time||'99:99').localeCompare(b.time||'99:99')||a.id-b.id)
 const tripDates=[...new Set(schedule.filter(t=>t.date).map(t=>t.date))]
 const tripLeft=tripDates.length?Math.round((Date.parse(tripDates[0])-Date.parse(today))/86400000):null
 const budget=trips.find(t=>t.category==='예산')
 const gifts=trips.filter(t=>t.category==='선물')
 const tripExpenses=expenses.filter(i=>i.category==='신혼여행')
 const tripSpent=tripExpenses.reduce((s,i)=>s+i.amount,0)
 const dow=(d:string)=>'일월화수목금토'[new Date(d+'T00:00:00').getDay()]
 const [year,m]=month.split('-').map(Number)
 const first=new Date(year,m-1,1).getDay()
 const days=Math.ceil((first+new Date(year,m,0).getDate())/7)*7
 const left=Math.round((Date.parse(wedding)-Date.parse(today))/86400000)
 function add(kind:Kind,date=today,category=''){edit({kind,date,id:0,title:'',memo:'',category:category||(kind==='event'?'예약':filter||cats[0]),amount:0,person:kind==='trip'?'':role,done:false,time:'',place:'',transport:''})}
 async function deleteEvent(item:Item){
 if(busy||!window.confirm(period(item)+' · '+item.title+'\n두 사람의 달력에서 이 일정을 삭제할까요? 지출 내역은 유지됩니다.'))return
 wait(true)
 try{
 const updated=await api('events/'+item.id+'/delete',{})
 serial.current++
 set(updated)
 markChange(n=>n+1)
 edit(null)
 }catch(e){alert((e as Error).message)}finally{wait(false)}
 }
 async function deleteTrip(item:Item){
 if(busy||!window.confirm(item.title+'\n이 신혼여행 기록을 삭제할까요?'))return
 wait(true)
 try{
 const updated=await api('trips/'+item.id+'/delete',{})
 serial.current++
 set(updated)
 edit(null)
 }catch(e){alert((e as Error).message)}finally{wait(false)}
 }
 async function save(item:Item){
 if(busy)return
 wait(true)
 try{const v=await api('save',item);serial.current++;set(v);edit(null)
 if(item.kind==='event')markChange(n=>n+1)
 if(item.kind==='event'&&item.date&&!inMonth(item,month))move(item.date.slice(0,7))
 if(item.kind==='expense'&&filter)choose(item.category)
 }catch(e){alert((e as Error).message)}finally{wait(false)}
 }
 const totals=<div className="totals">{people.map(person=><div key={person} className={person==='신부'?'bride':'groom'}><span>{nameOf(person)} 청모</span><b>{won(expenses.filter(i=>i.category==='청모'&&i.person===person).reduce((n,i)=>n+i.amount,0))}</b></div>)}</div>
 const eventRows=(rows:Item[])=>rows.map(i=><button className="row" key={i.id} onClick={()=>edit(i)}>
 <b className="period">{period(i)}</b><div><small className={'tag '+tone(i)}>{nameOf(i.person)} · {i.category}</small>{i.title}<small>{i.memo}</small></div><span className="edit">수정</span></button>)
 const expenseRows=(rows:Item[])=>rows.map(i=><div className="row expenseRow" key={i.id}>
 <div>{i.title}<small className={tone(i)}>{i.category} · {i.category==='청모'?nameOf(i.person):i.person}{tab===3&&i.memo?' · '+i.memo:''}</small></div>
 <b>{won(i.amount)}</b>
 <button type="button" className="edit" aria-label={i.title+' '+won(i.amount)+' 지출 수정'} onClick={()=>edit(i)}>수정</button>
 </div>)
 const checklist=<section><header><h2>준비 체크리스트</h2><button onClick={()=>add('task')}>＋ 항목 추가</button></header>
 <header><small>완료 {done} / {tasks.length}</small><b>{Math.round(done/tasks.length*100)}%</b></header><progress max={tasks.length} value={done}/>
 {tasks.map(t=><label key={t.id} className="check"><input type="checkbox" checked={t.done} disabled={busy} onChange={()=>save({...t,done:!t.done})}/><span>{t.title}<small>{t.memo}</small></span></label>)}</section>
 const stop=(t:Item)=><div className="stop" key={t.id}>
 {t.transport&&<small className="move">↳ 이동 · {t.transport}</small>}
 <div className="stopRow">
 <span className="stopTime">{t.time||''}</span>
 <button type="button" className="stopMain" onClick={()=>edit(t)}>
 <b>{t.title}</b>{t.place&&<small>📍 {t.place}</small>}{t.memo&&<small>{t.memo}</small>}
 </button>
 {t.place&&<a className="edit mapBtn" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(t.place)} target="_blank" rel="noreferrer">지도</a>}
 <button type="button" className="edit" onClick={()=>edit(t)}>수정</button>
 </div></div>
 const honeymoon=<section><header><h2>신혼여행</h2>
 {tripLeft!==null&&<strong>{tripLeft===0?'D-DAY':tripLeft>0?'D−'+tripLeft:'D+'+(-tripLeft)}</strong>}
 <div><button onClick={()=>add('trip',today,'일정')}>＋ 일정·동선</button><button onClick={()=>add('trip',today,'선물')}>＋ 선물</button></div></header>
 <h3>일정 · 이동 동선</h3>
 {!schedule.length&&<p>장소와 이동수단(항공편·대중교통·택시 등)을 추가하면 날짜별로 시간 순 동선이 정리돼요. 일정을 누르면 수정하고, '지도' 버튼으로 구글지도 검색을 열 수 있어요.</p>}
 {tripDates.map(d=><div className="tripDay" key={d}><header><b>{+d.slice(5,7)}월 {+d.slice(8,10)}일 ({dow(d)})</b>{d===tripDates[0]&&<small>첫날</small>}</header>
 {schedule.filter(t=>t.date===d).map(stop)}</div>)}
 {schedule.some(t=>!t.date)&&<div className="tripDay"><header><b>날짜 미정</b></header>
 {schedule.filter(t=>!t.date).map(stop)}</div>}
 <header><h3>예산 · 금액대</h3><button onClick={()=>budget?edit(budget):edit({kind:'trip',date:'',id:0,title:'신혼여행 예산',memo:'',category:'예산',amount:0,person:'',done:false,time:'',place:'',transport:''})}>{budget?'예산 수정':'예산 설정'}</button></header>
 {budget?<>
 <div className="budget">
 <div><small>계획 예산</small><b>{won(budget.amount)}</b></div>
 <div><small>신혼여행 지출</small><b>{won(tripSpent)}</b></div>
 <div className={tripSpent>budget.amount?'over':''}><small>{tripSpent>budget.amount?'예산 초과':'남은 예산'}</small><b>{won(Math.abs(budget.amount-tripSpent))}</b></div>
 </div>
 <progress max={Math.max(budget.amount,1)} value={Math.min(tripSpent,budget.amount)}/>
 <button className="primary" onClick={()=>edit({kind:'expense',date:today,id:0,title:'',memo:'',category:'신혼여행',amount:0,person:role,done:false,time:'',place:'',transport:''})}>＋ 신혼여행 지출 입력</button>
 {expenseRows(tripExpenses)}</>:<p>전체 예산 금액대를 정해 두면 '지출 내역'의 신혼여행 항목 지출과 비교해 남은 예산을 보여줘요.</p>}
 <header><h3>선물</h3><small>구매 완료 {gifts.filter(g=>g.done).length} / {gifts.length}</small></header>
 {!gifts.length&&<p>신혼여행에서 준비하는 선물(가족·친구 선물, 신혼 선물 등)을 체크리스트로 남겨 두세요.</p>}
 {gifts.map(g=><div className="giftRow" key={g.id}>
 <input type="checkbox" checked={g.done} disabled={busy} aria-label={g.title+' 구매 완료 표시'} onChange={()=>save({...g,done:!g.done})}/>
 <div><b>{g.title}</b><small>{[g.person?'수취인 '+g.person:'',g.memo].filter(Boolean).join(' · ')}</small></div>
 {g.amount>0&&<b>{won(g.amount)}</b>}
 <button type="button" className="edit" onClick={()=>edit(g)}>수정</button>
 </div>)}</section>
 return <><nav><em>Our Vows</em><div>{['대시보드','체크리스트','신혼여행','지출 내역','원본 자료'].map((t,i)=><button key={i} className={tab===i?'active':''} onClick={()=>go(i)}>{t}</button>)}</div>
 <button onClick={async()=>{await api('logout',{});location.reload()}}>{role} · 나가기</button></nav>
 <main className="layout"><div className="content">
 {data.calendarEnabled!==undefined&&<CalendarLink key={role} enabled={data.calendarEnabled}
  name={nameOf(role)} request={api} changes={changes}
  count={items.filter(i=>i.date&&(!i.person||i.person===role)&&(i.kind==='event'||(i.kind==='trip'&&i.category==='일정'))).length}/>}
 {err&&<p>{err}</p>}
 {tab===0?<><div className="hero"><Bouquet/><small>OUR WEDDING DAY　 /　 {wedding.replaceAll('-','. ')}</small><h1>{groomName}와 {brideName}의 결혼 준비</h1><strong>{left===0?'D-DAY':left>0?'D−'+left:'D+'+(-left)}</strong></div>
 <section><header><div><button aria-label="이전 달" onClick={()=>move(iso(new Date(year,m-2,1)).slice(0,7))}>‹</button><h2>{year}년 {m}월</h2><button aria-label="다음 달" onClick={()=>move(iso(new Date(year,m,1)).slice(0,7))}>›</button></div>
 <div><button onClick={()=>move(today.slice(0,7))}>오늘</button><button className="primary" onClick={()=>add('event',month===today.slice(0,7)?today:month+'-01')}>＋ 일정 추가</button></div></header>
 <div className="legend">{owners.map(p=><span key={p} className={ownerColor(p)}>{nameOf(p)}</span>)}</div>
 <div className="grid">{[...'일월화수목금토'].map(d=><small key={d}>{d}</small>)}
 {Array.from({length:days/7},(_,week)=>{
 const dates=Array.from({length:7},(_,col)=>iso(new Date(year,m-1,week*7+col-first+1)))
 const {bars,count}=weekLayout(events,dates,month)
 return <div className="week" key={dates[0]} style={{gridTemplateRows:'34px repeat('+count+', auto) 6px'}}>
 {dates.map((date,col)=><button key={date} style={{gridColumn:col+1}}
 className={'day '+(date.startsWith(month)?'':'muted ')+(today===date?'today':'')}
 aria-label={date+' 일정 추가'} onClick={()=>add('event',date)}><span>{+date.slice(-2)}</span></button>)}
 {bars.map(({item:i,start,end,lane,continuesLeft,continuesRight})=>{
 const label=nameOf(i.person)+(i.category==='청모'?' 청모':'')+' · '+i.title
 const description=period(i)+' · '+label+' 수정'
 return <button key={i.id} type="button" style={{gridColumn:(start+1)+' / '+(end+2),gridRow:lane+2}}
 className={'chip '+tone(i)+(continuesLeft?' fromPrev':'')+(continuesRight?' toNext':'')}
 title={description} aria-label={description} onClick={()=>edit(i)}>
 <span>{label}</span></button>
 })}
 </div>})}</div>
 <small className="hint">날짜를 누르면 일정을 추가하고, 일정 이름을 누르면 수정할 수 있어요.</small></section>
 <section><h2>{m}월 일정 · {events.length}</h2>{!events.length&&<p>달력에서 날짜를 눌러 첫 일정을 추가해 보세요.</p>}
 {eventRows(events)}
 {pending.length>0&&<details><summary>날짜 미정 · {pending.length}건</summary>{eventRows(pending)}</details>}
 </section>{checklist}</>:tab===1?checklist:tab===2?honeymoon:tab===3?<section><header><h2>지출 내역</h2><button onClick={()=>add('expense')}>＋ 지출 추가</button></header>
 <select value={filter} aria-label="항목별 보기" onChange={e=>choose(e.target.value)}><option value="">전체</option>{cats.map(c=><option key={c}>{c}</option>)}</select>
 <p>결제 완료액과 청모 비용 기준입니다. 이사·청소를 포함하며 신혼여행 상세표는 중복 합산하지 않습니다.</p>
 {(!filter||filter==='청모')&&totals}
 {expenseRows(expenses.filter(i=>!filter||i.category===filter))}</section>:<Archive/>}
 </div>
 <aside><section><header><h2>예산 요약</h2><small>총 지출액</small></header><h1>{won(sum())}</h1><button className="primary" onClick={()=>add('expense')}>＋ 지출 추가</button>
 <h3>항목별 지출</h3>{cats.map((c,i)=><button key={c} className="cat" onClick={()=>{choose(c);go(3);window.scrollTo(0,0)}}><i style={{background:['#bc795e','#dbac93','#989e80','#af9480','#d4b874'][i%5]}}/>{c}<b>{won(sum(c))}</b></button>)}
 {totals}<header><h3>최근 입력</h3><button onClick={()=>{choose('');go(3)}}>전체 보기 ›</button></header>{expenseRows(expenses.slice(0,3))}</section></aside></main>
 {draft&&<dialog ref={openEditor} aria-labelledby="editorTitle" onCancel={()=>edit(null)}>
 <header><h2 id="editorTitle">{draft.kind==='trip'?(tripNames[draft.category]||'신혼여행'):labels[draft.kind]} {draft.id?'수정':'추가'}</h2><button type="button" onClick={()=>edit(null)}>닫기 ×</button></header>
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);save({...draft,...Object.fromEntries(f),amount:Number(f.get('amount'))})}}>
 {draft.kind==='trip'&&<label>구분<select name="category" value={draft.category} onChange={e=>edit({...draft,category:e.target.value})}>{tripCats.map(c=><option key={c}>{c}</option>)}</select></label>}
 {draft.kind==='event'&&<>
 <div className="dateFields">
 <label>시작일<input type="date" name="date" value={draft.date} required={draft.category!=='청모'||!!draft.endDate} onChange={e=>edit({...draft,date:e.target.value})}/></label>
 <label>종료일 (선택)<input type="date" name="endDate" min={draft.date||undefined} value={draft.endDate||''} onChange={e=>edit({...draft,endDate:e.target.value})}/></label>
 </div>
 <small>{draft.endDate&&draft.date&&draft.endDate<draft.date?'종료일은 시작일과 같거나 이후여야 해요.':'종료일을 비우면 하루 일정으로 저장돼요.'}</small>
 </>}
 {(draft.kind!=='trip'||draft.category!=='예산')&&<label>{draft.kind==='expense'?'내역':draft.kind==='trip'?(draft.category==='선물'?'선물 이름':'제목'):'제목'}<input autoFocus name="title" required maxLength={160} defaultValue={draft.title}/></label>}
 {draft.kind!=='task'&&draft.kind!=='trip'&&<label>{draft.kind==='event'?'유형':'항목'}<select name="category" value={draft.category} onChange={e=>edit({...draft,category:e.target.value})}>{(draft.kind==='event'?['청모','예약','피팅','촬영','본식','결제','신혼여행','기타']:cats).map(c=><option key={c}>{c}</option>)}</select></label>}
 {draft.kind==='trip'&&draft.category==='일정'&&<div className="dateFields">
 <label>날짜 (선택)<input type="date" name="date" value={draft.date||''} onChange={e=>edit({...draft,date:e.target.value})}/></label>
 <label>시간 (선택)<input type="time" name="time" value={draft.time||''} onChange={e=>edit({...draft,time:e.target.value})}/></label>
 </div>}
 {draft.kind==='trip'&&draft.category==='일정'&&<small>날짜와 시간을 비워도 저장돼요. 시간 순서대로 동선이 정리됩니다.</small>}
 {draft.kind==='trip'&&draft.category==='일정'&&<>
 <label>장소<input name="place" maxLength={80} defaultValue={draft.place} placeholder="예) 나리타 공항, 그랜드 하얏트 도쿄"/></label>
 <label>이동 (선택)<input name="transport" maxLength={120} defaultValue={draft.transport} placeholder="예) KE901 인천→나리타 / 호텔까지 공항철도"/></label>
 </>}
 {draft.kind==='trip'&&draft.category==='선물'&&<>
 <label>수취인 (선택)<input name="person" maxLength={8} defaultValue={draft.person} placeholder="예) 외숙모, 친구 모두"/></label>
 <label>금액 (원)<input type="number" name="amount" defaultValue={draft.amount||undefined} min="0" max="99999999999"/></label>
 <label>구매 여부<select value={draft.done?'done':''} onChange={e=>edit({...draft,done:e.target.value==='done'})}><option value="">구매 전</option><option value="done">구매 완료</option></select></label>
 </>}
 {draft.kind==='trip'&&draft.category==='예산'&&<label>예산 금액대 (원)<input autoFocus type="number" name="amount" defaultValue={draft.amount||undefined} min="0" max="99999999999" required/></label>}
 {draft.kind==='event'&&draft.category==='청모'&&<small>두 날짜를 모두 비우면 날짜 미정으로 저장돼요.</small>}
 {draft.kind==='event'&&<fieldset className="owners"><legend>담당자</legend>
 {owners.map(p=><label className={ownerColor(p)} key={p}><input type="radio" name="person" value={p} checked={(draft.person||'')===p} onChange={()=>edit({...draft,person:p})}/>{nameOf(p)}</label>)}
 </fieldset>}
 {draft.kind==='expense'&&<label>{draft.category==='청모'?'누구의 청모인가요?':'입력자'}<select name="person" required value={draft.person} onChange={e=>edit({...draft,person:e.target.value})}>
 {items.some(i=>i.id===draft.id&&i.person==='원본')&&<option value="원본" disabled={draft.category==='청모'}>{draft.category==='청모'?'청모 주인공을 선택하세요':'원본'}</option>}
 {people.map(p=><option key={p} value={p}>{nameOf(p)} ({p})</option>)}</select></label>}
 {draft.kind==='expense'&&<><label>금액 (원)<input type="number" name="amount" defaultValue={draft.amount||undefined} min="1" max="99999999999" required/></label></>}
 <label>메모<textarea name="memo" maxLength={3000} defaultValue={draft.memo}/></label><button disabled={busy||(draft.kind==='expense'&&draft.category==='청모'&&draft.person==='원본')} className="primary">저장하기</button>
 {draft.kind==='event'&&draft.id>0&&<button className="removeEvent" type="button" disabled={busy} onClick={()=>deleteEvent(draft)}>일정 삭제</button>}
 {draft.kind==='trip'&&draft.id>0&&<button className="removeEvent" type="button" disabled={busy} onClick={()=>deleteTrip(draft)}>기록 삭제</button>}</form></dialog>}
 </>
}
if('serviceWorker' in navigator&&import.meta.env.PROD)addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{})})
createRoot(document.getElementById('root')!).render(<App/>)
