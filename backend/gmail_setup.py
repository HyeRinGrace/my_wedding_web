import getpass
import os
import re
import smtplib
import ssl
import sys
import tempfile
from pathlib import Path
from dotenv import dotenv_values, set_key

def configure(path):
    config = dotenv_values(path)
    users = [config['BRIDE'], config['GROOM']]
    print('발송용 Gmail 계정을 선택하세요.')
    for n, email in enumerate(users, 1):
        print(n, email)
    print('이 창에 입력하세요. 파일을 편집할 필요가 없습니다.')
    choice = input('계정 번호 1 또는 2를 입력하고 Enter를 누르세요 > ').strip()
    if choice not in ('1','2'):
        raise SystemExit('설정을 취소했습니다.')
    sender = users[int(choice)-1]
    print('선택한 계정에서 https://myaccount.google.com/apppasswords 를 열어 주세요.')
    password = ''.join(getpass.getpass('Google 앱 비밀번호 16자리 (입력 내용은 보이지 않습니다) > ').split())
    if not re.fullmatch('[a-zA-Z0-9]{16}', password):
        raise SystemExit('16자리 앱 비밀번호를 확인하세요. 기존 설정을 유지합니다.')
    try:
        with smtplib.SMTP_SSL('smtp.gmail.com', 465, context=ssl.create_default_context(), timeout=15) as smtp:
            smtp.login(sender,password)
    except smtplib.SMTPAuthenticationError:
        raise SystemExit('Gmail 인증 실패. 선택한 계정의 앱 비밀번호를 확인하세요.')
    except OSError:
        raise SystemExit('Gmail 연결 실패. 네트워크와 SSL 연결을 확인하세요.')
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_bytes(path.read_bytes())
        for name,value in {'SMTP_HOST':'smtp.gmail.com','SMTP_USER':sender,
                           'SMTP_PASSWORD':password,'LOCAL_TEST':'0'}.items():
            set_key(str(tmp),name,value,quote_mode='never')
        tmp.chmod(0o600)
        os.replace(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)
    print('Gmail 연결 성공. 초대 링크 화면을 새로고침하고 인증 코드를 요청하세요.')

if __name__=='__main__':
    if not sys.stdin.isatty():
        raise SystemExit('Mac 터미널에서 실행하세요.')
    configure(Path('.env'))
