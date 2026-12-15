"""Run from the project root in a separate process, with no network calls."""
import asyncio
import json
import os
import secrets
import sqlite3
import tempfile
from pathlib import Path
from backend.cloud import create_app
from transfer import payload

async def call(app,path,body=b'',key='',method='GET'):
    scope=dict(type='http',asgi={'version':'3.0','spec_version':'2.4'},method=method,
               scheme='https',path=path,headers=[(b'host',b'test.local'),(b'authorization',('Bearer '+key).encode())],
               client=('127.0.0.1',1234),query_string=b'',http_version='1.1')
    output=[]
    async def send(msg):output.append(msg)
    async def receive():return dict(type='http.request',body=body)
    await app(scope,receive,send)
    return output[0]['status'],b''.join(m.get('body',b'') for m in output)

async def check():
    key=secrets.token_urlsafe(32)
    os.environ.update(BRIDE='a@example.org',GROOM='b@example.org',SMTP_USER='a@example.org',
                      SMTP_PASSWORD='test',SMTP_HOST='smtp.gmail.com',TRANSFER_KEY=key)
    with tempfile.TemporaryDirectory() as tmp:
        disk=Path(tmp)
        app=create_app(disk)
        assert (await call(app,'/setup',key='no',method='POST'))[0]==403
        assert (await call(app,'/setup',b'invalid',key,'POST'))[0]==400
        folder=max(Path('data').glob('backup-*/'),key=lambda p:p.stat().st_mtime)
        status,result=await call(app,'/setup',payload(folder),key,'POST')
        assert status==200
        assert (await call(app,'/setup',key=key,method='POST'))[0]==409
        assert (await call(app,'/api/state'))[0]==401
        assert (await call(app,'/api/file/0'))[0]==401
        assert (await call(app,'/api/instance'))[0]==404
        assert (await call(app,'/'))[0]==200
        with sqlite3.connect(disk/'planner/planner.sqlite') as db:
            db.execute('attach ? as original',(str(folder/'planner.sqlite'),))
            assert not list(db.execute('select * from original.items except select * from main.items'))
            assert json.loads(result)['count']==db.execute('select count(*) from items').fetchone()[0]
        assert (disk/'planner/invite').read_text()==json.loads(result)['invite']
        import subprocess,sys
        subprocess.run([sys.executable,'-c',"""from backend.cloud import create_app
from pathlib import Path
import sys
a=create_app(Path(sys.argv[1]))
assert not any(r.path=='/setup' for r in a.routes)
from backend.app import db
assert db.execute('select count(*) from items').fetchone()[0]==int(sys.argv[2])""",tmp,str(json.loads(result)['count'])],check=True)
        print('Cloud import PASS',json.loads(result)['count'])
asyncio.run(check())
