"""Single-process Render entry point. A blank disk only accepts the initial import."""
import os
import secrets
import sqlite3
import tempfile
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from .importer import read

def create_app(disk: Path):
    if not disk.is_dir():
        raise RuntimeError('Persistent disk missing')
    for key in ('BRIDE','GROOM','SMTP_USER','SMTP_PASSWORD','SMTP_HOST'):
        if not os.environ.get(key,'').strip():
            raise RuntimeError(f'Missing {key}')
    if os.environ['BRIDE'].strip().lower()==os.environ['GROOM'].strip().lower():
        raise RuntimeError('Two distinct emails required')
    target=disk/'planner'
    os.environ.update(WEDDING_DATA=str(target), LOCAL_TEST='0')
    server=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)

    @server.get('/health')
    def health():
        return {'ready':target.is_dir()}

    def start():
        from .app import app
        server.mount('/',app)

    if target.exists():
        start()
        return server

    key=os.environ.get('TRANSFER_KEY','')
    if len(key)<24:
        raise RuntimeError('Transfer key missing')

    @server.post('/setup')
    async def setup(req:Request):
        if target.exists():
            raise HTTPException(409)
        if not secrets.compare_digest(req.headers.get('authorization','').encode(),('Bearer '+key).encode()):
            raise HTTPException(403)
        data=bytearray()
        async for part in req.stream():
            if len(part)+len(data)>32*1024*1024:
                raise HTTPException(413)
            data.extend(part)
        if target.exists():
            raise HTTPException(409)
        split=4+int.from_bytes(data[:4],'big')
        with tempfile.TemporaryDirectory(dir=disk) as tmp:
            folder=Path(tmp)
            book=folder/'source.xlsx'
            dbfile=folder/'planner.sqlite'
            book.write_bytes(data[4:split])
            dbfile.write_bytes(data[split:])
            try:
                sheets=read(book)
                if len(sheets)!=8 or not sheets[0]['rows'][8]['N']:
                    raise ValueError()
                db=sqlite3.connect(dbfile)
                try:
                    count=db.execute('select count(*) from items').fetchone()[0]
                    if not count or db.execute('pragma integrity_check').fetchone()[0]!='ok':
                        raise ValueError()
                finally:
                    db.close()
            except Exception:
                raise HTTPException(400,'Invalid transfer')
            invite=secrets.token_urlsafe(32)
            (folder/'invite').write_text(invite)
            folder.rename(target)
        start()
        return {'count':count,'invite':invite}

    return server

if __name__=='__main__':
    os.umask(0o077)
    uvicorn.run(create_app(Path('/var/data')),host='0.0.0.0',port=int(os.getenv('PORT','10000')),
                access_log=False,proxy_headers=False)
