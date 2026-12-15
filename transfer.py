"""Create a private SQLite backup, optionally transfer it to a new Render disk."""
import datetime
import getpass
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile

def snapshot():
    root=Path('data')
    folder=Path(tempfile.mkdtemp(prefix='backup-'+datetime.date.today().isoformat()+'-',dir=root))
    shutil.copyfile(root/'source.xlsx',folder/'source.xlsx')
    source=sqlite3.connect('file:data/planner.sqlite?mode=ro',uri=True)
    copy=sqlite3.connect(folder/'planner.sqlite')
    try:
        source.backup(copy)
        if copy.execute('pragma integrity_check').fetchone()[0]!='ok':
            raise RuntimeError('백업 검증 실패')
        count=copy.execute('select count(*) from items').fetchone()[0]
    finally:
        source.close()
        copy.close()
    print('백업 완료',folder,count,'건')
    return folder,count

def payload(folder):
    book=(folder/'source.xlsx').read_bytes()
    return len(book).to_bytes(4,'big')+book+(folder/'planner.sqlite').read_bytes()

def transfer():
    host=input('내 Render 서비스 주소 > ').strip().removeprefix('https://').rstrip('/')
    if not re.fullmatch(r'[a-z0-9-]+\.onrender\.com',host):
        raise SystemExit('Render 서비스 주소를 확인하세요.')
    if input(f'{host}에 엑셀과 현재 DB를 전송합니다. 본인 서비스가 맞으면 YES 입력 > ')!='YES':
        return
    key=getpass.getpass('Render의 TRANSFER_KEY > ').strip()
    folder,count=snapshot()
    conn=http.client.HTTPSConnection(host,timeout=90)
    try:
        conn.request('POST','/setup',payload(folder),{'Authorization':'Bearer '+key,'Content-Type':'application/octet-stream'})
        response=conn.getresponse()
        if response.status!=200:
            raise SystemExit(f'전송 실패 HTTP {response.status}. 서비스 주소, 키, 이전 여부를 확인하세요.')
        result=json.load(response)
    finally:
        conn.close()
    if result['count']!=count:
        raise SystemExit('저장 건수를 확인하세요.')
    link='https://'+host+'/#'+result['invite']
    (folder/'link.txt').write_text(link)
    print('이전 완료. 두 분만 사용할 초대 링크는',folder/'link.txt','에 저장했습니다.')

if __name__=='__main__':
    os.umask(0o077)
    if sys.argv[1:]==['--send']:
        transfer()
    else:
        snapshot()
