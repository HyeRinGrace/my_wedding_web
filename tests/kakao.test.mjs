import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../netlify/functions/api.mjs'
import {calendarAction,calendarEvent,flush} from '../netlify/lib/calendar.mjs'

test('all-day calendar events preserve inclusive end dates',()=>{
  const item={date:'2027-01-25',endDate:'2027-02-05',title:'여행',memo:'숙소',category:'신혼여행'}
  const event=calendarEvent(item)
  assert.deepEqual(event.time,{start_at:'2027-01-25T00:00:00Z',end_at:'2027-02-06T00:00:00Z',time_zone:'Asia/Seoul',all_day:true})
  assert.equal(calendarEvent({...item,date:'2028-02-29',endDate:''}).time.end_at,'2028-03-01T00:00:00Z')
  assert.equal(Array.from(calendarEvent({...item,title:'가'.repeat(100)}).title).length,50)
})

test('session-bound OAuth, assignment, updates, retries, deletion and disconnect',async t=>{
  Object.assign(process.env,{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_demo',
    KAKAO_REST_API_KEY:'test',KAKAO_CLIENT_SECRET:'test-secret',KAKAO_REDIRECT_URI:'https://example.netlify.app/'})
  const accounts={'신부':{},'신랑':{}}
  const jobs={'신부':[],'신랑':[]}
  const source=new Map(),sent=[],nonces={}
  let retry=false,refreshes=0
  const json=Response.json.bind(Response)
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const {pathname,searchParams:q,hostname}=new URL(url)
    if(hostname==='kauth.kakao.com'){
      const code=options.body.get('code')
      const user=code||options.body.get('refresh_token')
      if(!code)refreshes++
      return json({access_token:user,refresh_token:user,expires_in:code?5:3600,scope:'talk_calendar'})
    }
    if(hostname==='kapi.kakao.com'){
      const owner=options.headers.Authorization.split(' ')[1]
      if(pathname==='/v1/user/access_token_info')return json({id:owner})
      if(retry)return new Response('',{status:429})
      const params=options.body||q
      const event_id=params.get('event_id')||'event'+sent.length
      sent.push({owner,pathname,event_id,method:options.method})
      return json({event_id})
    }
    assert.equal(hostname,'example.supabase.co')
    const data=options.body&&JSON.parse(options.body)
    const role=q.get('person')?.slice(3)
    if(pathname.endsWith('/wedding_sessions')){
      const session=q.get('digest')
      if(q.has('kakao_nonce')&&q.get('kakao_nonce')!=='eq.'+nonces[session])return json([])
      nonces[session]=data.kakao_nonce
      return json([{}])
    }
    if(pathname.endsWith('/wedding_kakao')){
      const account=accounts[role]
      if(q.has('credentials')&&!account.credentials)return json([])
      if(data?.member&&Object.values(accounts).some(a=>a!==account&&a.member===data.member))return new Response('',{status:409})
      if(data)Object.assign(account,data)
      return json([account])
    }
    if(pathname.endsWith('/wedding_push')){
      if(!data)return json(jobs[role].filter(job=>job.pending))
      const job=jobs[role].find(job=>'eq.'+job.item===q.get('item'))
      Object.assign(job,data)
      return json([job])
    }
    if(pathname.endsWith('/wedding_rows')){
      const row=source.get(Number(q.get('id').slice(3)))
      return json(row?[{kind:row.kind??'event',body:row}]:[])
    }
    throw Error('unexpected path: '+pathname)
  })
  const request=new Request('https://example.netlify.app/api/kakao/status',{method:'POST',body:'{}',headers:{'content-type':'application/json'}})
  assert.equal((await handler(request)).status,401)
  const act=(role,action,body={})=>calendarAction(action,role,'?digest=eq.'+role,body)
  const start=async role=>new URL((await act(role,'authorize')).url).searchParams.get('state')
  const state=await start('신부')
  await assert.rejects(act('신랑','callback',{state,code:'1'}),{status:403})
  const result=await act('신부','callback',{state,code:'1'})
  assert.equal(result.connected,true)
  assert.equal(result.credentials,undefined)
  assert.ok(!accounts['신부'].credentials.includes('refresh'))
  await assert.rejects(act('신부','callback',{state,code:'1'}),{status:403})
  await assert.rejects(act('신랑','callback',{state:await start('신랑'),code:'1'}),{status:409})
  await act('신랑','callback',{state:await start('신랑'),code:'2'})
  const event={date:'2027-04-05',title:'피팅',person:'신부'}
  source.set(1,event)
  for(const person of Object.keys(jobs))jobs[person].push({item:1,revision:1,pending:true})
  const mark=()=>{for(const list of Object.values(jobs))list[0].pending=true}
  await flush()
  assert.equal(sent.length,1)
  assert.equal(sent[0].owner,'1')
  assert.equal(refreshes,2)
  event.person=''
  mark()
  await flush()
  assert.equal(sent.length,3)
  assert.ok(sent.some(s=>s.pathname.endsWith('/update/event/host')&&s.event_id===sent[0].event_id))
  assert.ok(sent.some(s=>s.owner==='2'&&s.pathname.endsWith('/create/event')))
  event.person='신랑'
  mark()
  retry=true
  await flush()
  assert.match((await act('신부','status')).issue,/사용량/)
  retry=false
  await flush()
  assert.ok(sent.some(s=>s.owner==='1'&&s.method==='DELETE'&&s.event_id===sent[0].event_id))
  source.set(2,{kind:'trip',category:'일정',date:'2027-02-01',time:'09:30',title:'나리타 공항',place:'나리타 공항',transport:'KE901 인천→나리타',person:'',memo:''})
  source.set(3,{kind:'trip',category:'선물',date:'2027-02-01',title:'스카프',person:''})
  for(const list of Object.values(jobs))list.push({item:2,revision:1,pending:true},{item:3,revision:1,pending:true})
  const before=sent.length
  await flush()
  assert.equal(sent.length,before+2)
  assert.ok(sent.slice(before).every(s=>s.pathname.endsWith('/create/event')))
  source.get(2).category='선물'
  for(const list of Object.values(jobs))for(const job of list)if(job.item===2)job.pending=true
  await flush()
  assert.equal(sent.length,before+4)
  assert.ok(sent.slice(before+2).every(s=>s.method==='DELETE'))
  source.delete(1)
  mark()
  await flush()
  assert.equal(sent.at(-1).method,'DELETE')
  assert.equal(sent.at(-1).owner,'2')
  const n=sent.length
  await flush()
  assert.equal(sent.length,n)
  assert.equal((await act('신랑','disconnect')).connected,false)
  assert.equal(accounts['신랑'].credentials,null)
})
