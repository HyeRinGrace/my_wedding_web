# Our Vows

두 사람의 결혼 준비 앱입니다. React 화면과 FastAPI를 한 서버에서 실행하며 DB와 엑셀은 비공개 디스크에 보관합니다.

## 기존 Mac에서 처음 배포하기

1. 현재 프로젝트 폴더에서 Git준비.command를 더블클릭하세요. 기존 작업 파일은 그대로 두고 첫 커밋을 연결합니다. 이미 Git을 사용 중이라면 생략하세요.
2. GitHub Desktop에서 File → Add Local Repository로 이 폴더를 선택하고 Publish repository에서 **Keep this code private**를 체크하세요. 저장소에 .env, data, 원본 엑셀, DB가 없는지 확인하세요.
3. [Render Blueprints](https://dashboard.render.com/blueprints)에서 New Blueprint로 저장소를 연결합니다. render.yaml은 싱가포르의 유료 Starter 서버 한 대와 1GB 디스크를 사용합니다. 결제 금액과 디스크 경로 /var/data를 확인한 뒤 승인하세요.
4. 기존 Mac의 .env에서 BRIDE, GROOM, SMTP_USER, SMTP_PASSWORD 값을 Render의 동일한 키에 각각 입력하세요. 앱 비밀번호는 채팅이나 Git에 올리지 마세요. TRANSFER_KEY는 Render가 생성합니다.
5. 서비스가 Live가 되면 로컬 편집을 멈추고 기존 Mac의 배포자료이전.command를 더블클릭하세요. Render 대시보드에 나온 본인 서비스의 https://…onrender.com 주소를 입력하고 확인 후 Environment의 TRANSFER_KEY를 붙여 넣으세요. 앱 비밀번호와 다른 키입니다. 전송 직전에 현재 DB를 다시 백업합니다.
6. 터미널에 표시된 data/backup-…/link.txt 파일을 열어 두 분이 새 초대 주소로 접속하세요. Finder에서 파일이 안 보이면 Cmd+Shift+. 를 누르세요. 로그인과 일정·지출을 확인한 뒤에는 온라인 주소만 사용하세요. 로컬 DB와 서버 DB는 자동 동기화되지 않습니다. 이전 완료 후 Render에서 TRANSFER_KEY를 삭제해도 됩니다.

처음에 /health가 ready false이면 정상이며 자료 이전만 가능합니다. 이전 후에는 ready true가 되고 기존 자료를 다시 덮어쓸 수 없습니다. 연결이 중단되어 초대 주소를 잃었다면 Render의 비공개 Shell에서 `cat /var/data/planner/invite`로 확인한 값을 서비스 주소 뒤에 /#과 함께 붙이세요. 이 값은 공유하지 마세요.

## 보관 및 로컬 실행

디스크를 삭제하지 마세요. 온라인 전환 후에는 Render 디스크의 백업과 복구 설정을 확인하세요. Mac 백업은 이전 시점의 기록입니다. 세션과 메일 코드는 메모리에 있어 재시작하면 인증이 다시 필요합니다. 단일 프로세스로 운영하세요.

Mac에서만 쓸 때는 `python3 server.py`로 시작합니다. 새 환경에는 Python 3.9 이상, Node 22.12 이상, .env.example을 바탕으로 만든 .env, data/source.xlsx 및 기존 기록을 유지할 경우 data/planner.sqlite가 필요합니다. `python3 -m pip install -r requirements.txt`, `npm ci`, `npm run build` 순서로 설치합니다. Git준비.command는 최초 Mac 인계용이며 Git에서 직접 복제한 경우 필요 없습니다.

LOCAL_TEST=1은 이 Mac의 data 폴더에 코드를 쓰는 로컬 테스트 전용입니다. 실제 메일 인증은 LOCAL_TEST=0으로 설정합니다. 프로젝트 폴더나 Vite 개발 서버를 인터넷에 공개하지 마세요.

## 검증

`python3 transfer.py`는 로컬 백업만 만듭니다. 빌드 및 백업 후 `PYTHONPATH=. python3 tests/check.py`와 `PYTHONPATH=. python3 tests/cloud_check.py`를 실행합니다. 실제 데이터 이전에는 --send 옵션과 본인 서버 확인이 필요합니다.
