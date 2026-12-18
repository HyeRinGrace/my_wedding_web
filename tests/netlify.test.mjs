import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../netlify/functions/api.mjs'

test('Netlify API with in-memory Supabase responses',async t=>{
  process.env.SUPABASE_URL='https://example.supabase.co'
  process.env.SUPABASE_SECRET_KEY='sb_secret_mock'
  const config={bride:'a@example.org',groom:'b@example.org',brideName:'A',groomName:'B',wedding:'2027-01-23'}
  const data=[{id:0,kind:'config',body:config},{id:-1,kind:'source',body:[{name:'자료'}]},
    {id:-2,kind:'file',body:{content:Buffer.from('file').toString('base64')}},
    {id:1,kind:'expense',body:{title:'홀',category:'웨딩홀',amount:100,person:'원본'}}]
  const sessions=new Map()
  let otpCount=0,next=10
  const answer=body=>Response.json(body)
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.headers.apikey,process.env.SUPABASE_SECRET_KEY)
    const {pathname,searchParams:p}=new URL(url)
    const {method}=options
    const body=options.body&&JSON.parse(options.body)
    if(pathname==='/auth/v1/otp'){
      assert.equal(body.create_user,false)
      otpCount++
      return answer({})
    }
    if(pathname==='/auth/v1/verify')return body.token==='123456'
      ?answer({access_token:'secret',user:{email:body.email,email_confirmed_at:'confirmed'}})
      :new Response('',{status:403})
    if(pathname==='/rest/v1/wedding_sessions'){
      const key=p.get('digest')?.slice(3)
      if(method==='POST')sessions.set(body.digest,body)
      if(method==='DELETE')sessions.delete(key)
      return answer(sessions.has(key)?[sessions.get(key)]:[])
    }
    assert.equal(pathname,'/rest/v1/wedding_rows')
    if(method==='POST'){data.push({...body,id:next++});return answer(null)}
    if(p.get('id')==='gt.0')return answer(data.filter(r=>r.id>0))
    const hit=data.find(r=>r.id===Number(p.get('id').slice(3))&&(!p.has('kind')||p.get('kind').slice(3)===r.kind))
    if(!hit)return answer([])
    if(method==='PATCH')hit.body=body.body
    if(method==='DELETE')data.splice(data.indexOf(hit),1)
    return answer([hit])
  })
  async function call(path,body,cookie='',status=200){
    const response=await handler(new Request('https://demo.netlify.app/api/'+path,{
      method:body?'POST':'GET',headers:{cookie,'content-type':'application/json',origin:'https://demo.netlify.app'},
      body:body&&JSON.stringify(body)
    }))
    assert.equal(response.status,status,path)
    return response
  }
  for(const path of ['source','file/0','state'])await call(path,null,'',401)
  const login={email:config.bride}
  process.env.SUPABASE_SECRET_KEY='sb_publishable_mock'
  assert.match((await (await call('login',login,'',503)).json()).detail,/SUPABASE_SECRET_KEY/)
  process.env.SUPABASE_SECRET_KEY='sb_secret_mock'
  process.env.SUPABASE_URL='invalid'
  assert.match((await (await call('login',login,'',503)).json()).detail,/SUPABASE_URL/)
  process.env.SUPABASE_URL='https://example.supabase.co'
  await call('login',{email:'x@example.org',code:'123456',token:'legacy'},'',403)
  await call('login',{...login,email:'x@example.org'},'',403)
  assert.equal(otpCount,0)
  await call('login',login)
  await call('login',{email:config.groom,token:'legacy'})
  assert.equal(otpCount,2)
  assert.equal(sessions.size,0)
  await call('login',{...login,code:'222222'},'',400)
  async function enter(email){
    const response=await call('login',{...login,email,code:'123456'})
    const cookie=response.headers.get('set-cookie')
    assert.match(cookie,/Secure; HttpOnly/)
    return cookie.split(';')[0]
  }
  const a=await enter(config.bride),b=await enter(config.groom)
  const state=async cookie=>(await call('state',null,cookie)).json()
  assert.equal((await state(a)).role,'신부')
  assert.equal((await state(b)).role,'신랑')
  assert.ok(!JSON.stringify(await state(b)).includes(config.bride))
  assert.equal(await (await call('file/0',null,a)).text(),'file')
  assert.equal((await (await call('source',null,b)).json())[0].name,'자료')
  const event={kind:'event',title:'test',date:'2027-01-25',endDate:'2027-02-05',person:'신랑'}
  await call('save',{...event,endDate:'2026-12-24'},a,400)
  await call('save',event,a)
  assert.equal((await state(b)).items[1].endDate,event.endDate)
  await call('save',{kind:'expense',id:1,title:'홀',amount:50,person:'원본',category:'기타'},b)
  assert.equal((await state(a)).items[0].amount,50)
  await call('events/1/delete',{},b,404)
  await call('events/10/delete',{},b)
  await call('save',{kind:'task',title:'준비',done:true},b)
  assert.equal((await state(a)).items[1].done,true)
  const stop={kind:'trip',category:'일정',title:'나리타 공항',date:'2027-02-01',time:'09:30',place:'나리타 공항',transport:'KE901 인천→나리타'}
  await call('save',{...stop,time:'25:00'},a,400)
  await call('save',{...stop,category:'기타'},a,400)
  await call('save',{...stop,date:'2027-02-30'},a,400)
  await call('save',stop,a)
  await call('save',{kind:'trip',category:'예산',title:'신혼여행 예산',amount:5000000},a)
  await call('save',{kind:'trip',category:'선물',title:'스카프',person:'외숙모',amount:80000,done:true},a)
  const tripRows=async cookie=>(await state(cookie)).items.filter(i=>i.kind==='trip')
  const savedTrips=await tripRows(a)
  assert.equal(savedTrips.length,3)
  assert.equal(savedTrips[0].time,'09:30')
  assert.equal(savedTrips.at(-1).category,'선물')
  assert.equal(savedTrips.at(-1).done,true)
  await call('save',{...savedTrips.at(-1),done:false},b)
  assert.equal((await tripRows(a)).at(-1).done,false)
  const stopId=savedTrips[0].id
  const tripTarget='trips/'+stopId+'/delete'
  await call(tripTarget,{},b)
  assert.ok(!(await tripRows(a)).some(i=>i.id===stopId))
  await call(tripTarget,{},b,404)
  await call('logout',{},a)
  await call('state',null,a,401)
})
