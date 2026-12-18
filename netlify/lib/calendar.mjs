import {createCipheriv,createDecipheriv,createHash,randomBytes,hkdfSync} from 'node:crypto'
import {ApiError,check,remote} from './database.mjs'

const appKey=()=>process.env.KAKAO_REST_API_KEY?.trim()
const secret=()=>process.env.KAKAO_CLIENT_SECRET?.trim()
const callback=()=>process.env.KAKAO_REDIRECT_URI?.trim()||process.env.URL?.replace(/\/$/,'')+'/'
export const calendarReady=()=>Boolean(appKey()&&secret()&&/^https:\/\/[a-zA-Z0-9.-]+\/$/.test(callback()))
const hash=value=>createHash('sha256').update(value).digest('hex')
const account=role=>'/rest/v1/wedding_kakao?person=eq.'+encodeURIComponent(role)
const queue=role=>'/rest/v1/wedding_push?person=eq.'+encodeURIComponent(role)
const patch=(url,body)=>remote(url,'PATCH',body,'return=representation')
const key=role=>hkdfSync('sha256',secret(),appKey(),'wedding-calendar:'+role,32)

function seal(role,tokens){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key(role),iv)
  const data=Buffer.concat([cipher.update(JSON.stringify(tokens)),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
}
function open(role,value){
  const data=Buffer.from(value,'base64')
  const cipher=createDecipheriv('aes-256-gcm',key(role),data.subarray(0,12))
  cipher.setAuthTag(data.subarray(12,28))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString())
}
async function kakao(path,params,token,method='POST'){
  const url=new URL(path,token?'https://kapi.kakao.com':'https://kauth.kakao.com')
  const headers=token?{Authorization:'Bearer '+token}:{}
  const form=new URLSearchParams(params)
  if(method!=='POST')url.search=form.toString()
  const response=await fetch(url,{method,headers,redirect:'error',signal:AbortSignal.timeout(7000),
    body:method==='POST'?form:undefined})
  if(response.status===429)throw new ApiError(429,'카카오 사용량 제한입니다. 잠시 후 다시 시도해 주세요.')
  if(!response.ok){
    if(path==='/oauth/token'||response.status===401)throw new ApiError(400,'카카오 인증이 만료됐거나 앱 설정이 맞지 않아요. 다시 연결해 주세요.')
    throw new ApiError(400,'카카오에서 요청을 거절했어요. 캘린더 권한과 일정 날짜를 확인해 주세요.')
  }
  return response.json()
}
async function exchange(fields,previous){
  const result=await kakao('/oauth/token',{client_id:appKey(),client_secret:secret(),...fields})
  if(!previous)check(result.scope?.split(' ').includes('talk_calendar'),403,'톡캘린더 일정 권한에 동의해 주세요.')
  const refresh=result.refresh_token||previous
  check(result.access_token&&refresh&&result.expires_in,400,'카카오 계정을 다시 연결해 주세요.')
  return {access:result.access_token,refresh,expires:Date.now()+result.expires_in*1000}
}

export function calendarEvent(body){
  const trip=body.kind==='trip'
  const end=new Date((body.endDate||body.date)+'T00:00:00Z')
  end.setUTCDate(end.getUTCDate()+1)
  const title='['+(body.person||'함께')+'] '+(trip&&body.time?body.time+' ':'')+body.title
  return {
    title:Array.from(title).slice(0,50).join(''),
    description:(trip
      ?['신혼여행 일정',body.time,body.place&&'📍 '+body.place,body.memo,body.transport&&'↳ 이동 · '+body.transport]
      :[body.category,body.title,body.memo]).filter(Boolean).join('\n'),
    time:{start_at:body.date+'T00:00:00Z',end_at:end.toISOString().replace('.000Z','Z'),
      all_day:true,time_zone:'Asia/Seoul'}
  }
}

export async function status(role){
  const [current]=await remote(account(role)+'&select=issue,credentials')
  check(current,503,'Supabase에서 카카오 연동 SQL을 실행해 주세요.')
  const connected=Boolean(current.credentials)
  const pending=connected?await remote(queue(role)+'&pending=eq.true&select=item'):[]
  return {connected,pending:pending.length,issue:current.issue}
}

async function connect(role,session,{state,code}){
  check(typeof state==='string'&&typeof code==='string'&&state&&code,400,'연결 요청이 취소됐어요.')
  const used=await patch('/rest/v1/wedding_sessions'+session+'&kakao_nonce=eq.'+hash(state)+'&kakao_deadline=gt.now',
    {kakao_nonce:null,kakao_deadline:null})
  check(used.length===1,403,'연결 요청이 만료됐어요. 다시 시도해 주세요.')
  const tokens=await exchange({grant_type:'authorization_code',code,redirect_uri:callback()})
  const info=await kakao('/v1/user/access_token_info',{},tokens.access,'GET')
  check(info.id&&/^\d+$/.test(String(info.id)),400,'카카오 계정을 확인하지 못했어요.')
  const member=hash(String(info.id))
  const updated=await patch(account(role)+'&lease_until=lt.now&or=(member.is.null,member.eq.'+member+')',
    {member,credentials:seal(role,tokens),issue:null})
  check(updated.length,409,'동기화 중이거나 이전과 다른 카카오 계정입니다. 기존 계정으로 다시 시도해 주세요.')
}

// Read the latest event for each queued ID. A newer revision stays pending.
async function push(role,job,access){
  const [row]=await remote('/rest/v1/wedding_rows?id=eq.'+job.item+'&kind=in.(event,trip)&select=kind,body')
  const body=row?.body
  const wanted=body?.date&&(row.kind==='trip'?body.category==='일정':(!body.person||body.person===role))
  const target=queue(role)+'&item=eq.'+job.item
  let id=job.remote_id
  if(wanted){
    const params={event:JSON.stringify(calendarEvent({...body,kind:row.kind}))}
    if(id)params.event_id=id
    else params.calendar_id='primary'
    const result=await kakao('/v2/api/calendar/'+(id?'update/event/host':'create/event'),params,access)
    id=result.event_id
    check(id,502,'카카오 일정 번호를 받지 못했어요.')
  }else if(id){
    await kakao('/v2/api/calendar/delete/event',{event_id:id},access,'DELETE')
    id=null
  }
  const changed=await patch(target+'&revision=eq.'+job.revision,{remote_id:id,pending:false})
  if(!changed.length)await patch(target,{remote_id:id})
}

async function drain(role){
  const jobs=await remote(queue(role)+'&pending=eq.true&select=item&limit=1')
  if(!jobs.length)return
  const lock=new Date(Date.now()+90000).toISOString()
  const [current]=await patch(account(role)+'&credentials=not.is.null&lease_until=lt.now',{lease_until:lock})
  if(!current)return
  let issue=null
  try{
    const until=Date.now()+8500
    let tokens=open(role,current.credentials)
    if(tokens.expires<Date.now()+60000){
      tokens=await exchange({grant_type:'refresh_token',refresh_token:tokens.refresh},tokens.refresh)
      await patch(account(role),{credentials:seal(role,tokens)})
    }
    // Re-read under the lease in case a different worker just finished.
    const pending=await remote(queue(role)+'&pending=eq.true&order=attempted_at.asc,revision.desc,item.asc&limit=6')
    for(const job of pending){
      if(Date.now()>until)break
      try{await push(role,job,tokens.access)}
      catch(e){
        issue=e instanceof ApiError?e.message:'톡캘린더 전송을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
        await patch(queue(role)+'&item=eq.'+job.item+'&revision=eq.'+job.revision,{attempted_at:new Date().toISOString()})
        if(e.status===429||!(e instanceof ApiError))break
      }
    }
  }catch(e){
    issue=e instanceof ApiError?e.message:'카카오 연결을 다시 확인해 주세요.'
  }finally{
    await patch(account(role)+'&lease_until=eq.'+encodeURIComponent(lock),{lease_until:'-infinity',issue})
  }
}
export async function flush(){
  if(calendarReady())await Promise.all(['신부','신랑'].map(drain))
}
export async function calendarAction(action,role,session,body){
  check(calendarReady(),503,'카카오 앱 설정이 필요합니다.')
  if(action==='authorize'){
    const state=randomBytes(32).toString('hex')
    await patch('/rest/v1/wedding_sessions'+session,{kakao_nonce:hash(state),kakao_deadline:new Date(Date.now()+600000).toISOString()})
    const params=new URLSearchParams({response_type:'code',client_id:appKey(),redirect_uri:callback(),scope:'talk_calendar',state})
    return {url:'https://kauth.kakao.com/oauth/authorize?'+params}
  }else if(action==='callback')await connect(role,session,body)
  else if(action==='disconnect'){
    const changed=await patch(account(role)+'&lease_until=lt.now',{credentials:null,issue:null})
    check(changed.length,409,'전송이 끝난 후 다시 해제해 주세요.')
  }else if(action==='bulk'){
    const current=await status(role)
    check(current.connected,400,'먼저 카카오 계정을 연결하세요.')
    await remote('/rest/v1/rpc/wedding_bulk','POST',{p_person:role})
  }else if(action==='sync')await flush()
  else check(action==='status',404)
  return status(role)
}
