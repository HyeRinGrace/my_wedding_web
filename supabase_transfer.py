"""Prepare locally by default. Upload only with --send and interactive confirmation."""
import base64
import getpass
import hashlib
import json
import os
import re
import secrets
import sqlite3
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from dotenv import dotenv_values
from backend.importer import read
from transfer import snapshot

def export(folder):
    book=folder/'source.xlsx'
    sheets=read(book)
    cfg=dotenv_values('.env')
    bride,groom=[cfg[k].strip().lower() for k in ('BRIDE','GROOM')]
    if bride==groom or not all('@' in mail for mail in (bride,groom)):
        raise SystemExit('두 이메일을 확인해 주세요.')
    token=secrets.token_urlsafe(32)
    profile=dict(bride=bride,groom=groom,brideName=sheets[7]['name'].split()[0][-2:],
                 groomName=sheets[6]['name'].split()[0][-2:],wedding=sheets[0]['rows'][8]['N'],
                 invite=hashlib.sha256(token.encode()).hexdigest())
    records=[dict(id=0,kind='config',body=profile),dict(id=-1,kind='source',body=sheets)]
    with zipfile.ZipFile(book) as archive:
        for i in range(8):
            raw=archive.read(f'xl/media/image{i}.png') if i else book.read_bytes()
            records.append(dict(id=-2-i,kind='file',body={'content':base64.b64encode(raw).decode()}))
    db=sqlite3.connect(f'file:{folder}/planner.sqlite?mode=ro',uri=True)
    try:
        for i,kind,body in db.execute('select id,kind,body from items order by id'):
            if not 0<i<1000000000: raise ValueError('ID 범위를 확인해 주세요.')
            records.append(dict(id=i,kind=kind,body=json.loads(body)))
    finally:
        db.close()
    return records,token

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None

def send(folder,records,token):
    project=input('본인 Supabase Project URL > ').strip().rstrip('/')
    site=input('본인 Netlify 주소 > ').strip().rstrip('/')
    if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co',project) or not re.fullmatch(r'https://[a-z0-9-]+\.netlify\.app',site):
        raise SystemExit('https://로 시작하는 프로젝트 주소를 확인하세요.')
    if input(f'{project}에 두 계정과 결혼 자료를 등록합니다. 본인 프로젝트이면 YES 입력 > ')!='YES':
        return
    key=getpass.getpass('Supabase Secret key (sb_secret_...) > ').strip()
    if not key.startswith('sb_secret_'): raise SystemExit('Secret key를 확인하세요.')
    client=urllib.request.build_opener(NoRedirect())
    def request(path,data=None,prefer=''):
        headers={'apikey':key,'Content-Type':'application/json'}
        if prefer:headers['Prefer']=prefer
        body=json.dumps(data,ensure_ascii=False).encode() if data is not None else None
        req=urllib.request.Request(project+path,data=body,headers=headers)
        try:
            with client.open(req,timeout=90) as response:
                result=response.read()
                return json.loads(result) if result else None
        except urllib.error.HTTPError as e:
            raise SystemExit(f'HTTP {e.code} · {path.split("?")[0]} · 프로젝트 키와 SQL 실행 여부를 확인하세요.') from None
        except urllib.error.URLError:
            raise SystemExit('네트워크 연결을 확인하세요.') from None
    table='/rest/v1/wedding_rows'
    if request(table+'?select=id&limit=1'):
        raise SystemExit('이미 자료가 있습니다. 덮어쓰지 않고 종료합니다.')
    profile=records[0]['body']
    allowed={profile['bride'],profile['groom']}
    users=request('/auth/v1/admin/users?page=1&per_page=100')['users']
    existing={u.get('email','').lower() for u in users}
    if existing-allowed or any(not u.get('email_confirmed_at') for u in users):
        raise SystemExit('결혼 앱 전용 새 프로젝트를 사용하세요. 기존 계정을 변경하지 않았습니다.')
    for email in allowed-existing:
        request('/auth/v1/admin/users',{'email':email,'email_confirm':True,'password':secrets.token_urlsafe(40)})
    link=folder/'netlify-link.txt'
    link.write_text(site+'/#'+token+'\n')
    print('초대 주소 파일',link)
    ids=request(table+'?select=id',records,'return=representation')
    if sorted(r['id'] for r in ids)!=sorted(r['id'] for r in records):
        raise SystemExit('이전 건수를 확인하세요. 중복 전송하지 마세요.')
    print('전송 확인 완료. 초대 주소 파일의 링크로 로그인하세요.')

if __name__=='__main__':
    os.umask(0o077)
    folder,count=snapshot()
    records,token=export(folder)
    print('앱 내역',count,'건, 시트',len(records[1]['body']),'개, 원본 1개와 이미지 7개 준비 완료')
    if sys.argv[1:]==['--send']: send(folder,records,token)
