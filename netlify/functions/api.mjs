import {ApiError,check,remote} from '../lib/database.mjs'
import {calendarAction, calendarReady} from '../lib/calendar.mjs'
import { createHash, randomBytes } from 'node:crypto'

export const config = { path: [
  '/api/login', '/api/logout', '/api/state', '/api/source', '/api/save',
  '/api/kakao/:action', '/api/file/:id', '/api/events/:id/delete', '/api/trips/:id/delete'
] }
const digest = value => createHash('sha256').update(value).digest('hex')
const cookieName = '__Host-wedding'
const cookie = value => cookieName+'='+value+'; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age='+(value?86400:0)
const noCache = {'Cache-Control':'private, no-store'}
const json = (data,headers={}) => Response.json(data,{headers:{...noCache,...headers}})
const rows=(query,method,body,prefer)=>remote('/rest/v1/wedding_rows'+query,method,body,prefer)
const sessions=(query,method,body)=>remote('/rest/v1/wedding_sessions'+query,method,body)
async function record(id) {
  const [row]=await rows('?select=body&id=eq.'+id)
  check(row,503,'데이터 이전을 먼저 완료해 주세요.')
  return row.body
}
async function login({email,code=''}) {
  check(typeof email==='string'&&typeof code==='string')
  email=email.toLowerCase().trim()
  const settings=await record(0)
  const role=email===settings.bride?'신부':email===settings.groom?'신랑':null
  check(email&&role,403,'등록된 이메일 주소를 확인해 주세요.')
  if(!code){
    await remote('/auth/v1/otp','POST',{email,create_user:false})
    return json({local:false,role})
  }
  check(/^\d{6,10}$/.test(code))
  const auth=await remote('/auth/v1/verify','POST',{type:'email',email,token:code})
  check(auth?.access_token&&auth.user?.email?.toLowerCase()===email&&auth.user.email_confirmed_at,403,'이메일을 확인해 주세요.')
  const sid=randomBytes(32).toString('hex')
  await sessions('?expires_at=lt.now','DELETE')
  await sessions('','POST',{digest:digest(sid),person:role})
  return json({ok:true},{'Set-Cookie':cookie(sid)})
}
function validDay(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day=new Date(value)
  return Number.isFinite(+day)&&day.toISOString().slice(0,10)===value
}
async function save(input){
  const {id=0,kind}=input
  check(Number.isSafeInteger(id)&&id>=0&&['event','expense','task','trip'].includes(kind))
  const body={}
  for(const [field,max] of Object.entries({title:160,memo:3000,category:40,person:8,date:10,endDate:10,time:5,place:80,transport:120})){
    const value=input[field]??''
    check(typeof value==='string'&&value.length<=max)
    body[field]=value.trim()
  }
  check(body.title)
  const person=['신부','신랑'].includes(body.person)
  if(kind==='event'){
    check(!body.person||person)
    check(validDay(body.date)||(!body.date&&body.category==='청모'&&!body.endDate))
    check(!body.endDate||(validDay(body.endDate)&&body.endDate>=body.date),400,'종료일을 확인해 주세요.')
  }else if(kind==='expense'){
    check(body.category&&Number.isSafeInteger(input.amount)&&input.amount>0&&input.amount<=99999999999)
    if(!person){
      check(id&&body.person==='원본'&&body.category!=='청모')
      check((await record(id)).person==='원본')
    }
    body.amount=input.amount
  }else if(kind==='trip'){
    check(['일정','예산','선물'].includes(body.category),400,'신혼여행 기록 유형을 확인해 주세요.')
    check(!body.date||validDay(body.date),400,'날짜를 확인해 주세요.')
    check(!body.time||/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time),400,'시간을 확인해 주세요.')
    check(input.amount===undefined||(Number.isSafeInteger(input.amount)&&input.amount>=0&&input.amount<=99999999999),400,'금액을 확인해 주세요.')
    check(input.done===undefined||typeof input.done==='boolean',400,'구매 완료 여부를 확인해 주세요.')
    body.amount=input.amount===undefined?0:input.amount
    body.done=input.done===undefined?false:input.done
  }else{
    check(typeof input.done==='boolean')
    body.done=input.done
  }
  if(id){
    const changed=await rows('?id=eq.'+id+'&kind=eq.'+kind,'PATCH',{body},'return=representation')
    check(changed.length===1,404,'다른 사용자가 삭제한 항목입니다.')
  }else await rows('','POST',{kind,body})
}
async function state(role){
  const items=[]
  let upper=''
  for(;;){
    const page=await rows('?id=gt.0&order=id.desc&limit=250'+upper)
    items.push(...page.map(({id,kind,body})=>({...body,id,kind})))
    if(page.length<250)break
    upper='&id=lt.'+page.at(-1).id
  }
  const {brideName,groomName,wedding}=await record(0)
  return json({role,items,brideName,groomName,wedding,calendarEnabled:calendarReady()})
}
async function handle(req){
  const {pathname,origin}=new URL(req.url)
  const post=req.method==='POST'
  check(post||req.method==='GET',405)
  if(post){
    check(!req.headers.has('origin')||req.headers.get('origin')===origin,403)
    check(req.headers.get('content-type')?.split(';')[0]==='application/json',415)
    if(pathname==='/api/login')return login(await req.json())
  }
  const sid=req.headers.get('cookie')?.split(/;\s*/).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)
  check(sid&&/^[a-f0-9]{64}$/.test(sid),401,'인증이 필요합니다.')
  const session='?digest=eq.'+digest(sid)
  if(post&&pathname==='/api/logout'){
    await sessions(session,'DELETE')
    return json({ok:true},{'Set-Cookie':cookie('')})
  }
  const [active]=await sessions(session+'&select=person&expires_at=gt.now')
  check(active,401,'인증이 필요합니다.')
  if(post&&pathname.startsWith('/api/kakao/')){
    return json(await calendarAction(pathname.split('/').pop(),active.person,session,await req.json()))
  }
  if(!post&&pathname==='/api/source')return json(await record(-1))
  const file=pathname.match(/^\/api\/file\/([0-7])$/)
  if(!post&&file){
    const i=Number(file[1])
    const {content}=await record(-2-i)
    const headers=i?{'Content-Type':'image/png'}:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="wedding.xlsx"'}
    return new Response(Buffer.from(content,'base64'),{headers:{...noCache,...headers}})
  }
  const event=pathname.match(/^\/api\/events\/([1-9]\d*)\/delete$/)
  const trip=pathname.match(/^\/api\/trips\/([1-9]\d*)\/delete$/)
  if(post&&pathname==='/api/save')await save(await req.json())
  else if(post&&event){
    const removed=await rows('?id=eq.'+event[1]+'&kind=eq.event','DELETE',undefined,'return=representation')
    check(removed.length===1,404,'이미 삭제된 일정입니다.')
  }else if(post&&trip){
    const removed=await rows('?id=eq.'+trip[1]+'&kind=eq.trip','DELETE',undefined,'return=representation')
    check(removed.length===1,404,'이미 삭제된 기록입니다.')
  }else check(!post&&pathname==='/api/state',404)
  return state(active.person)
}
export default async function handler(req){
  try{return await handle(req)}
  catch(error){
    const known=error instanceof ApiError
    return Response.json({detail:known?error.message:'요청을 처리하지 못했습니다.'},{status:known?error.status:500,headers:noCache})
  }
}
