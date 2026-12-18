# Our Vows

두 사람이 등록된 이메일로 받은 인증 코드로 접속하는 결혼 준비 앱입니다. 온라인 버전은 Netlify에서 화면과 API를 함께 실행하고 Supabase에서 인증과 자료 저장을 담당합니다. Mac에서 사용하던 FastAPI와 SQLite도 그대로 사용할 수 있습니다.

## Netlify와 Supabase에 처음 배포하기

1. **GitHub**에서 비공개 저장소의 main에 이번 변경을 올리세요. GitHub Desktop에서 변경 파일을 확인하고 Commit to main, Push origin을 누르면 됩니다. data 폴더와 .env는 올리지 마세요.
2. [Supabase 새 프로젝트](https://supabase.com/dashboard/new)를 결혼 앱 전용으로 만드세요. SQL Editor에서 [setup.sql](supabase/setup.sql) 전체를 실행하세요. Data API는 켜 두고 RLS는 해제하지 마세요.
3. **Supabase Authentication**에서 이메일 로그인을 켜고 일반 회원가입과 익명 로그인을 끄세요. [SMTP 설정](https://supabase.com/docs/guides/auth/auth-smtp)에서 Custom SMTP를 켜고 기존 Mac .env에 있는 SMTP_USER를 발신 주소와 사용자 이름에, SMTP_PASSWORD를 비밀번호에 넣으세요. 호스트 smtp.gmail.com, 포트 465, 발신 이름 Our Vows를 사용하세요. Google에서 앱 비밀번호를 다시 발급했다면 최신 값으로 입력하세요. [Email Templates](https://supabase.com/docs/guides/auth/auth-email-passwordless)의 Magic Link 본문은 아래처럼 코드가 보이도록 저장하세요.

   ```html
   <p>Our Vows 인증 코드 <strong>{{ .Token }}</strong></p>
   ```

4. [Netlify](https://app.netlify.com/)에서 Import an existing project로 GitHub 저장소와 main을 선택하세요. 빌드 설정은 netlify.toml을 사용합니다. dist 폴더만 드래그하면 API가 빠집니다. 아래 두 값을 환경변수로 설정하고 배포하세요. 설정 후에는 다시 배포해야 반영됩니다.

   | 변수 | Supabase에서 가져올 값 |
   |---|---|
   | SUPABASE_URL | Project URL, https://프로젝트ID.supabase.co 형식 |
   | SUPABASE_SECRET_KEY | Settings → API Keys의 Secret key, sb_secret_로 시작하는 값 |

   키는 서버 전용입니다. VITE_ 접두사를 붙이거나 코드에 넣지 마세요. 전용 프로젝트의 운영 배포에서만 사용하고 신뢰할 수 없는 미리보기 배포에는 공유하지 마세요.

5. **자료 이전**은 기존 자료가 있는 Mac에서 한 번만 진행합니다. 로컬 편집을 멈추고 Supabase이전.command를 더블클릭하세요. 위 Project URL, 배포된 https://이름.netlify.app 주소, YES, Supabase Secret key 순서로 입력하세요. 비밀번호를 포함한 .env 전체는 전송하지 않습니다. 두 이메일을 인증 계정으로 등록하고 엑셀과 이미지, 일정·지출·체크리스트를 한 트랜잭션으로 저장합니다. 기존 데이터가 있으면 덮어쓰지 않습니다.
6. 배포된 사이트의 기본 주소를 열고 두 기기에서 각자 이메일 인증 후 같은 내역이 보이는지 확인하세요. 기존 초대 링크도 열리며 주소의 # 뒤 문자열은 인증에 사용하지 않습니다.

## 사용 및 확인

- 온라인에서는 자기 변경을 저장 직후 반영하고 상대방 변경을 화면이 보일 때 약 15초마다 확인합니다. 인증 세션은 24시간입니다. 로컬과 온라인은 별도이며 이전 후에는 온라인에서 관리하세요.
- 엑셀은 원본 사본입니다. 앱 변경 사항은 Supabase의 wedding_rows에 별도로 보존됩니다. 이전 직전의 로컬 백업은 이후 변경을 포함하지 않습니다. 정기적으로 온라인 DB도 백업하세요.
- 무료 플랜의 메일·요청·대역폭 제한 및 비활성 프로젝트 중단 여부는 각 서비스의 사용량 화면에서 확인하세요.
- 개발 검증은 `npm ci`, `npm run build`, `node --test tests/*.test.mjs` 순으로 실행합니다. `python3 supabase_transfer.py`는 로컬 백업과 이전 준비만 수행하며 외부 전송은 하지 않습니다.
- 기존 Mac에서 `python3 server.py`로 실행할 때는 로컬 DB를 사용합니다. Netlify 배포에 Docker나 Render는 필요 없습니다.

## 신혼여행 관리

'신혼여행' 탭에서 일정과 지출을 함께 계획합니다.

- **일정 · 이동 동선**: 장소·시간·이동수단(항공편·대중교통·택시 등)을 저장하면 날짜별로 시간 순 동선이 정리됩니다. 첫 출발일은 D-배지가 표시되고, 장소의 '지도' 버튼은 구글지도 검색을 새 창으로 엽니다.
- **예산 · 금액대**: 계획 예산을 설정하면 '지출 내역'의 '신혼여행' 카테고리 지출과 비교해 남은 예산(또는 초과액)을 보여줍니다. '＋ 신혼여행 지출 입력'으로 바로 지출을 남길 수 있어요.
- **선물**: 수취인·금액·구매 완료 여부를 체크리스트로 관리합니다.
- **톡캘린더 동기화**: 날짜가 있는 신혼여행 일정은 결혼식 일정과 함께 카카오 기본 캘린더로도 보내집니다. 제목에 시간, 메모에 장소·이동수단이 포함되고, 예산·선물은 보내지 않아요. 톡캘린더 연동을 이미 사용한 경우 '기존 일정 보내기' 버튼으로 기존 신혼여행 일정도 보낼 수 있습니다.

온라인(Supabase) 버전을 이미 사용 중인 경우, 신혼여행 기록 저장을 허용하도록 [trip.sql](supabase/trip.sql)을 SQL Editor에서 한 번 실행하세요. 톡캘린더 연동도 사용 중이라면 [kakao_trips.sql](supabase/kakao_trips.sql)을 함께 실행해야 신혼여행 일정이 캘린더로 전송됩니다. 새로 만드는 프로젝트는 setup.sql·kakao.sql에 이미 반영되어 있습니다.

## 안드로이드 앱으로 설치하기

별도 설치 없이 Chrome에서 앱처럼 쓸 수 있어요(PWA).

1. 두 기기에서 Chrome으로 배포 주소를 엽니다.
2. Chrome 메뉴(우상단 ⋮)에서 '앱 설치' 또는 '홈 화면에 추가'를 선택합니다.
3. 홈 화면의 Our Vows 아이콘이 전체화면 앱 형태로 실행됩니다. 인터넷이 불안정할 때 이전에 본 화면은 캐시에서 열립니다. 로그인과 데이터는 항상 온라인 기준으로 동작합니다.

<details>
<summary>기존 Render 배포 및 로컬 개발 참고</summary>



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

</details>
