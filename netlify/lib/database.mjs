export class ApiError extends Error {
  constructor(status,message) { super(message); this.status=status }
}
export function check(condition,status=400,message='입력 내용을 확인해 주세요.') {
  if(!condition) throw new ApiError(status,message)
}
export async function remote(path,method='GET',data,prefer='') {
  const url=process.env.SUPABASE_URL?.trim()
  const key=process.env.SUPABASE_SECRET_KEY?.trim()
  check(/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url),503,'Netlify의 SUPABASE_URL 설정을 확인해 주세요.')
  check(key?.startsWith('sb_secret_'),503,'Netlify의 SUPABASE_SECRET_KEY 설정을 확인해 주세요.')
  const headers={apikey:key,'Content-Type':'application/json'}
  if(prefer) headers.Prefer=prefer
  const res=await fetch(url.replace(/\/$/,'')+path,{
    method,headers,redirect:'error',body:data===undefined?undefined:JSON.stringify(data)
  })
  if(!res.ok){
    if(res.status===429) throw new ApiError(429,'잠시 후 인증 코드를 다시 요청해 주세요.')
    if(res.status===401) throw new ApiError(503,'Supabase 프로젝트 주소와 비밀키가 일치하는지 확인해 주세요.')
    if(path==='/auth/v1/otp') throw new ApiError(503,'인증 메일을 보내지 못했어요. Supabase의 이메일 계정과 SMTP 설정을 확인해 주세요.')
    if(path.includes('wedding_kakao')&&res.status===404) throw new ApiError(503,'Supabase의 카카오 연동 SQL을 확인해 주세요.')
    if(path.includes('wedding_kakao')&&res.status===409) throw new ApiError(409,'이미 다른 분에게 연결된 카카오 계정입니다.')
    if(path==='/auth/v1/verify') throw new ApiError(400,'인증 코드가 만료되었거나 일치하지 않아요.')
    throw new ApiError(503,'서버 설정과 연결을 확인해 주세요.')
  }
  const text=await res.text()
  return text?JSON.parse(text):null
}
