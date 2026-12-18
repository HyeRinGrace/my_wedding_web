import os, re, secrets, sqlite3, json, time, smtplib, ssl, zipfile, threading
from datetime import date
from email.message import EmailMessage
from pathlib import Path
from typing import Literal
from dotenv import load_dotenv, dotenv_values
from fastapi import FastAPI, HTTPException, Request, Response, Depends
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
from .importer import read, initial, meetings
# 
load_dotenv('.env')
env=os.environ
people={env[k].strip().lower():v for k,v in [('BRIDE','신부'),('GROOM','신랑')]}
if len(people)!=2 or '' in people: raise ValueError('두 이메일을 설정하세요')
local=env.get('LOCAL_TEST')=='1'
mail_config = {k:env.get(k,'') for k in ('SMTP_USER','SMTP_PASSWORD','SMTP_HOST')}
root=Path(env.get('WEDDING_DATA','data'))
book=root/'source.xlsx'
sheets=read(book)
key=root/'invite'
if not key.exists(): key.write_text(secrets.token_urlsafe(32))
invite=key.read_text().strip()
db=sqlite3.connect(root/'planner.sqlite',check_same_thread=False)
lock=threading.Lock()
with db:
    db.execute('create table if not exists items(id integer primary key autoincrement, kind text, body text)')
    if not db.execute('select 1 from items').fetchone():
        db.executemany('insert into items(kind,body) values(?,?)',[(k,json.dumps(r)) for k,r in initial(sheets)])
    db.execute('create table if not exists migrations(name text primary key)')
    if db.execute("insert or ignore into migrations values ('meetings_v1')").rowcount:
        db.executemany("insert into items(kind,body) values('event',?)",
                       [(json.dumps(r),) for r in meetings(sheets)])
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
codes={}
sessions={}
# WOV
@app.middleware('http')
async def restrict(req:Request,call_next):
    if env.get('WEDDING_DATA') and req.url.path=='/api/instance':
        return Response(status_code=404)
    if local and (req.client.host!='127.0.0.1' or req.url.hostname not in ('127.0.0.1','localhost')):
        return Response(status_code=403)
    if req.method=='POST' and req.headers.get('content-type')!='application/json':
        return Response(status_code=415)
    res=await call_next(req)
    res.headers.update({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'})
    return res

class Login(BaseModel):
    email:str
    code:str=''

@app.post('/api/login')
def login(body:Login,res:Response,req:Request):
    global local
    if local:
        with lock:
            config = dotenv_values('.env')
            if local and config.get('LOCAL_TEST') == '0' and all(config.get(k) for k in ('SMTP_USER','SMTP_PASSWORD','SMTP_HOST')):
                for k in ('SMTP_USER','SMTP_PASSWORD','SMTP_HOST'):
                    mail_config[k] = config[k]
                codes.clear()
                sessions.clear()
                local = False
    email=body.email.strip().lower()
    if email not in people: raise HTTPException(403,'등록된 이메일 주소를 확인해 주세요.')
    now=time.time()
    with lock:
        code,issued,tries=codes.get(email,('',0,0))
        if body.code:
            if now-issued>300 or tries>=5: raise HTTPException(400,'코드를 다시 요청해 주세요.')
            codes[email]=(code,issued,tries+1)
            if body.code!=code: raise HTTPException(400,'인증 코드가 일치하지 않아요.')
            codes.pop(email)
            sid=secrets.token_urlsafe()
            sessions[sid]=(people[email],now+86400)
            res.set_cookie('sid',sid,httponly=True,secure=bool(env.get('WEDDING_DATA')) or not local and req.url.hostname not in ('127.0.0.1','localhost'),samesite='strict',max_age=86400)
            return {'ok':True}
        if now-issued<60: raise HTTPException(429,'1분 후 다시 요청해 주세요.')
        code=f'{secrets.randbelow(1000000):06d}'
        codes[email]=(code,now,0)
    if local:
        (root/(people[email]+'.code')).write_text(code)
    else:
        try:
            msg=EmailMessage()
            msg['From']=mail_config['SMTP_USER']
            msg['To']=email
            msg['Subject']='Our Vows 인증 코드'
            msg.set_content(f'인증 코드 {code} (5분간 유효)')
            with smtplib.SMTP_SSL(mail_config['SMTP_HOST'],465,context=ssl.create_default_context(),timeout=12) as smtp:
                smtp.login(mail_config['SMTP_USER'],mail_config['SMTP_PASSWORD'])
                smtp.send_message(msg)
        except Exception:
            with lock: codes.pop(email,None)
            raise HTTPException(503,'메일 발송 설정을 확인해 주세요.')
    return {'local':local,'role':people[email]}

def auth(req:Request):
    role,expires=sessions.get(req.cookies.get('sid'),('',0))
    if expires<time.time(): raise HTTPException(401,'인증이 필요합니다.')
    return role

@app.post('/api/logout')
def logout(req:Request,res:Response):
    sessions.pop(req.cookies.get('sid'),None)
    res.delete_cookie('sid')

@app.get('/api/source')
def source(role=Depends(auth)): return sheets

@app.get('/api/file/{i}')
def file(i:int,role=Depends(auth)):
    if i==0: return FileResponse(book,filename='결혼준비 체크리스트.xlsx')
    if i not in range(1,8): raise HTTPException(404)
    with zipfile.ZipFile(book) as archive:
        return Response(archive.read(f'xl/media/image{i}.png'),media_type='image/png')

@app.get('/api/state')
def state(role=Depends(auth)):
    with lock:
        return dict(role=role,brideName=sheets[7]['name'].split()[0][-2:],
                    groomName=sheets[6]['name'].split()[0][-2:],wedding=sheets[0]['rows'][8]['N'],items=[dict(id=i,kind=k,**json.loads(b)) for i,k,b in db.execute('select * from items order by id desc')])

class Item(BaseModel):
    model_config=ConfigDict(str_strip_whitespace=True)
    id:int=0
    kind:Literal['event','expense','task','trip']
    title:str=Field(min_length=1,max_length=160)
    memo:str=Field('',max_length=3000)
    category:str=Field('',max_length=40)
    date:str=''
    endDate:str=''
    time:str=''
    place:str=Field('',max_length=80)
    transport:str=Field('',max_length=120)
    amount:int=Field(0,ge=0,le=99999999999)
    person:str=Field('',max_length=8)
    done:bool=False

@app.post('/api/save')
def save(item:Item,role=Depends(auth)):
    if item.kind=='event' and item.person and item.person not in people.values():
        raise HTTPException(400,'일정 담당자를 확인해 주세요.')
    if item.kind=='event' and (item.date or item.endDate or item.category!='청모'):
        try:
            item.date=date.fromisoformat(item.date).isoformat()
            if item.endDate:
                item.endDate=date.fromisoformat(item.endDate).isoformat()
                if item.endDate<item.date:
                    raise HTTPException(400,'종료일은 시작일보다 빠를 수 없습니다.')
        except ValueError: raise HTTPException(400,'날짜를 확인해 주세요.')
    if item.kind=='expense' and (item.amount<1 or not item.category):
        raise HTTPException(400,'금액과 입력자를 확인해 주세요.')
    if item.kind=='trip':
        if item.category not in ('일정','예산','선물'):
            raise HTTPException(400,'신혼여행 기록 유형을 확인해 주세요.')
        if item.time and not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',item.time):
            raise HTTPException(400,'시간을 확인해 주세요.')
        if item.date:
            try: item.date=date.fromisoformat(item.date).isoformat()
            except ValueError: raise HTTPException(400,'날짜를 확인해 주세요.')
    body=item.model_dump_json(exclude={'id','kind'})
    with lock,db:
        if item.kind=='expense' and item.person not in people.values():
            original=db.execute("select body from items where id=? and kind='expense'",(item.id,)).fetchone()
            if (item.person!='원본' or item.category=='청모' or not original
                    or json.loads(original[0]).get('person')!='원본'):
                raise HTTPException(400,'지출 입력자를 선택해 주세요.')
        if item.id:
            if not db.execute('update items set body=? where id=? and kind=?',(body,item.id,item.kind)).rowcount: raise HTTPException(404)
        else: db.execute('insert into items(kind,body) values(?,?)',(item.kind,body))
    return state(role)

@app.post('/api/events/{event_id}/delete')
def delete_event(event_id:int,role=Depends(auth)):
    with lock,db:
        deleted=db.execute("DELETE FROM items WHERE kind='event' AND id=?", (event_id,))
        if not deleted.rowcount:
            raise HTTPException(404,'이미 삭제됐거나 찾을 수 없는 일정입니다.')
    return state(role)

@app.post('/api/trips/{trip_id}/delete')
def delete_trip(trip_id:int,role=Depends(auth)):
    with lock,db:
        deleted=db.execute("DELETE FROM items WHERE kind='trip' AND id=?",(trip_id,))
        if not deleted.rowcount:
            raise HTTPException(404,'이미 삭제됐거나 찾을 수 없는 기록입니다.')
    return state(role)

@app.get('/api/instance')
def instance():
    import hashlib
    return Response(hashlib.sha256(invite.encode()).hexdigest())

app.mount('/',StaticFiles(directory='dist',html=True))

def run():
    import errno
    import socket
    from http.client import HTTPConnection, HTTPException as HTTPError
    import uvicorn

    host, port = '127.0.0.1', 8123
    url = f'http://{host}:{port}/'
    with socket.socket() as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind((host, port))
            listener.listen()
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:
                raise
            conn = HTTPConnection(host, port, timeout=2)
            try:
                conn.request('GET', '/api/instance')
                response = conn.getresponse()
                if response.status == 200 and response.read(65) == instance().body:
                    print('이미 실행 중입니다.', url)
                    return
            except (OSError, HTTPError):
                pass
            finally:
                conn.close()
            raise SystemExit(f'{port} 포트 사용 중입니다. 기존 프로세스를 확인해 주세요.') from None

        config = uvicorn.Config(app, host=host, port=port, access_log=False, proxy_headers=False)
        print(url, flush=True)
        uvicorn.Server(config).run(sockets=[listener])

if __name__ == '__main__':
    run()
