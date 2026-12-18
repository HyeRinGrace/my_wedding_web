import asyncio,json,sqlite3,tempfile
from pathlib import Path
import backend.app as a

async def call(path,body=None,cookie='',status=200):
    headers=[(b'host',b'127.0.0.1'),(b'content-type',b'application/json'),(b'cookie',cookie.encode())]
    scope=dict(type='http',asgi={'version':'3.0','spec_version':'2.4'},method='GET' if body is None else 'POST',scheme='http',path=path,headers=headers,client=('127.0.0.1',1234),query_string=b'',http_version='1.1')
    replies=[]
    async def send(msg):replies.append(msg)
    async def receive():return dict(type='http.request',body=json.dumps(body).encode())
    await a.app(scope,receive,send)
    assert replies[0]['status']==status,(path,replies[0])
    sid=dict(replies[0]['headers']).get(b'set-cookie',b'').decode().split(';')[0]
    content=b''.join(x['body'] for x in replies[1:])
    return sid,json.loads(content) if content.startswith((b'{',b'[')) else content

async def check():
    a.local=True
    a.dotenv_values=lambda _: {'LOCAL_TEST':'1'}
    with tempfile.TemporaryDirectory() as d:
        a.root=Path(d)
        db=sqlite3.connect(a.root/'test.sqlite',check_same_thread=False)
        db.execute(a.db.execute("select sql from sqlite_master where type='table' and name='items'").fetchone()[0])
        with db:
            seed=list(a.initial(a.sheets))+[('event',r) for r in a.meetings(a.sheets)]
            db.executemany('insert into items(kind,body) values(?,?)',[(k,json.dumps(r)) for k,r in seed])
        a.db=db
        await call('/')
        for url in ('/api/state','/api/source','/api/file/1'):await call(url,status=401)
        await call('/data/source.xlsx',status=404)
        await call('/api/login',dict(email='x@example.com'),status=403)
        users=[]
        for email,role in a.people.items():
            body=dict(email=email)
            await call('/api/login',dict(body,code='111111'),status=400)
            await call('/api/login',body)
            body['code']=(a.root/(role+'.code')).read_text()
            sid,_=await call('/api/login',body)
            await call('/api/login',body,status=400)
            users.append(sid)
        x,y=users
        assert len((await call('/api/source',cookie=x))[1])==8
        for i in range(8):assert (await call('/api/file/'+str(i),cookie=x))[1]
        async def items():return (await call('/api/state',cookie=y))[1]['items']
        initial=await items()
        def total(rows,category=None,person=None):
            return sum(r['amount'] for r in rows if r['kind']=='expense'
                       and (not category or r['category']==category)
                       and (not person or r['person']==person))
        assert total(initial)==29561330
        original=next(r for r in initial if r['kind']=='expense' and r['person']=='원본')
        change=dict(original,amount=original['amount']+500,title='지출 정정',memo='확인')
        await call('/api/save',dict(change,id=0),x,status=400)
        await call('/api/save',dict(change,category='청모'),x,status=400)
        await call('/api/save',change,x)
        edited=await items()
        assert len(edited)==len(initial) and total(edited)==total(initial)+500
        assert next(r for r in edited if r['id']==original['id'])['person']=='원본'
        await call('/api/save',dict(change,category='청모',person='신부'),y)
        await call('/api/save',dict(change,category='청모',person='신랑'),x)
        edited=await items()
        assert total(edited,'청모','신랑')==total(initial,'청모','신랑')+change['amount']
        assert total(edited,'청모','신부')==total(initial,'청모','신부')
        assert total(edited,original['category'])==total(initial,original['category'])-original['amount']
        assert len(edited)==len(initial)
        await call('/api/save',change,x,status=400)
        meetings=[r for r in initial if r['kind']=='event' and r['category']=='청모']
        assert {r['person'] for r in meetings}=={'신랑','신부'}
        pending=next(r for r in meetings if not r['date'])
        await call('/api/save',dict(pending,endDate='2027-02-05'),x,status=400)
        trip=dict(kind='event',title='기간 테스트',date='2027-01-25',endDate='2027-02-05')
        for bad in ('2027-01-24','2027-02-30'):
            await call('/api/save',dict(trip,endDate=bad),x,status=400)
        await call('/api/save',trip,x)
        saved=(await items())[0]
        assert saved['endDate']==trip['endDate']
        await call('/api/save',dict(saved,endDate=''),y)
        assert not (await items())[0]['endDate']
        await call('/api/save',dict(saved,endDate='2027-02-06'),y)
        await call('/api/save',dict(pending,person='invalid'),x,status=400)
        await call('/api/save',dict(pending,date='2027-02-11',person='신랑',title='일정 변경'),x)
        updated=next(r for r in await items() if r['id']==pending['id'])
        assert updated['date']=='2027-02-11' and updated['title']=='일정 변경' and updated['person']=='신랑'
        for owner in ('신부','신랑',''):
            await call('/api/save',dict(updated,person=owner),x)
            assert next(r for r in await items() if r['id']==pending['id'])['person']==owner
        path='/api/events/%d/delete'
        target=path%pending['id']
        await call(target,{},status=401)
        for kind in ('expense','task'):
            protected=next(r for r in initial if r['kind']==kind)
            await call(path%protected['id'],{},x,status=404)
        await call(target,{},x)
        assert all(r['id']!=pending['id'] for r in await items())
        await call(target,{},y,status=404)
        t=next(r for r in initial if r['kind']=='task')
        t['done']=not t['done']
        await call('/api/save',t,x)
        assert next(r for r in await items() if r['id']==t['id'])['done']==t['done']
        await call('/api/save',dict(kind='event',date='2027-01-01',title='테스트'),x)
        await call('/api/save',dict((await items())[0],title='수정'),y)
        await call('/api/save',dict(kind='expense',category='기타',amount=100,person='신랑',title='test'),x)
        db.close()
        a.db=sqlite3.connect(a.root/'test.sqlite',check_same_thread=False)
        rows=await items()
        assert all(r['id']!=pending['id'] for r in rows)
        savedExpense=next(r for r in rows if r['id']==original['id'])
        assert savedExpense['title']=='지출 정정' and savedExpense['memo']=='확인'
        assert savedExpense['amount']==change['amount'] and savedExpense['person']=='신랑'
        assert rows[0]['amount']==100 and rows[1]['title']=='수정'
        assert next(r for r in rows if r['id']==saved['id'])['endDate']=='2027-02-06'
        await call(path%saved['id'],{},y)
        assert all(r['id']!=saved['id'] for r in await items())
        stop=dict(kind='trip',category='일정',title='나리타 공항',date='2027-02-01',time='09:30',place='나리타 공항',transport='KE901 인천→나리타')
        await call('/api/save',dict(stop,category='기타'),x,status=400)
        await call('/api/save',dict(stop,time='25:00'),x,status=400)
        await call('/api/save',dict(stop,date='2027-02-30'),x,status=400)
        await call('/api/save',stop,x)
        savedStop=(await items())[0]
        assert savedStop['kind']=='trip' and savedStop['time']=='09:30' and savedStop['place']=='나리타 공항'
        await call('/api/save',dict(savedStop,time=''),x)
        assert not (await items())[0]['time']
        await call('/api/save',dict(kind='trip',category='예산',title='신혼여행 예산',amount=5000000),x)
        await call('/api/save',dict(kind='trip',category='선물',title='스카프',person='외숙모',amount=80000,done=True),x)
        gift=next(r for r in await items() if r['category']=='선물')
        await call('/api/save',dict(gift,done=False),y)
        assert not next(r for r in (await items()) if r['id']==gift['id'])['done']
        tpath='/api/trips/%d/delete'
        await call(tpath%savedStop['id'],{},status=401)
        for kind in ('event','task','expense'):
            other=next(r for r in (await items()) if r['kind']==kind)
            await call(tpath%other['id'],{},x,status=404)
        await call(tpath%savedStop['id'],{},x)
        assert all(r['id']!=savedStop['id'] for r in await items())
        await call(tpath%savedStop['id'],{},x,status=404)
        await call('/api/logout',{},x)
        await call('/api/state',cookie=x,status=401)
        print('PASS',len(initial))
asyncio.run(check())
