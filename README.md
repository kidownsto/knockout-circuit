# 🏆 서바이벌 8인의 전장 (16-bit Knockout Circuit)

최대 8명이 **PC 웹 브라우저 / 스마트폰 / 태블릿**에서 설치 없이 동시에 접속해 **개인전 / 2팀전(4v4) / 4팀전(2v2)**으로 실시간 경쟁하는 7종 16-bit 레트로 아레나 서바이벌 미니게임 모음입니다.

## 포함된 7종 실시간 미니게임
1. **⬡ 무너지는 타일 (Hex-A-Gone)**: 225칸 대형 벌집 발판이 약 1.3초 뒤 사라지는 경기장에서 최후 생존 (대시로 빈 구멍 점프 가능)
2. **🥊 밀어내기 링 (Sumo Ring)**: 좁아지는 스모 링에서 상대를 대시로 장외로 밀어내기 (⚡ 파워 오브 포함, 팀전 아군 보호)
3. **🚦 무궁화 꽃이 피었습니다 (Red Light Dash)**: 짧게 전환되는 초록·노랑불에 순발력 있게 반응, 빨간불 적발 시 체크포인트(50%)/출발선 복귀
4. **⚡ 레이저 & 운석 생존 (Laser Grid)**: 6단계 난이도의 예고 레이저·십자 교차 레이저·운석 회피 (기본 실드 1회 + 대시 무적 프레임)
5. **👑 왕관 쟁탈전 (Crown Keep)**: 대형 아레나 + 4개 랜덤 텔레포트 포탈 + 왕관 보유자 이속 보너스(+8%) & 마지막 15초 피버 타임 2배 점수
6. **🪑 의자 뺏기 (Safe Zone)**: 웨이브마다 생존자보다 적게 열리는 1인용 의자에 카운트다운 내 자리 잡기 및 대시 밀어내기 심리전
7. **👾 괴물 추격전 (Monster Chase)**: 분노하는 AI 보스 괴물의 추격과 예고 돌진을 기둥·부스트 패드로 따돌리는 순수 도주 서바이벌 (잡히면 즉시 아웃, 괴물이 기둥에 박치기하면 잠시 기절!)

## 조작 방법 (PC & 모바일·태블릿 모두 지원)
- **PC**: `WASD` / `방향키` 이동 · `Space` / `Shift` / `좌클릭` 대시 · `1`~`4` 이모티콘
- **스마트폰 / 태블릿 (가로 모드 전용)**: 기기를 가로로 돌리면 화면 좌측 하단 **가상 조이스틱**과 우측 하단 **`DASH`** 버튼이 표시됩니다. (세로로 들면 가로 회전 안내 표시, PC에서는 상단 `🕹️` 버튼으로 테스트 가능)

---

## 1. 무료 클라우드 배포하기 — Render.com (집·회사 어디서나 가족/팀원과 링크 접속!)

집에 PC가 없어도 **Render.com 무료 플랜**에 올려두면 스마트폰·태블릿으로 카톡 링크만 눌러 언제든 플레이할 수 있습니다.

### 단계별 배포 방법 (약 5분 소요)
1. **GitHub에 소스 코드 올리기**
   - https://github.com 로그인 → 우측 상단 `+` → `New repository` → 저장소 이름 입력(예: `knockout-circuit`) → `Create repository`
   - 이 폴더(`knockout-circuit`) 안의 파일들을 업로드합니다. (`.venv` 폴더는 업로드하지 마세요! `git`을 쓰면 `.gitignore`가 자동 제외합니다.)
   - 또는 터미널에서 바로 푸시:
     ```powershell
     cd "C:\Users\이정원\.gemini\antigravity\scratch\knockout-circuit"
     git init
     git add .
     git commit -m "Initial release of Knockout Circuit"
     git branch -M main
     git remote add origin https://github.com/<본인아이디>/knockout-circuit.git
     git push -u origin main
     ```
2. **Render.com에 3클릭 연결**
   - https://render.com 에서 **GitHub 계정으로 로그인**
   - 우측 상단 `New +` → **`Blueprint`** 클릭 (이 프로젝트에 포함된 `render.yaml`을 자동 인식합니다!)
   - 방금 만든 `knockout-circuit` 저장소 선택 → `Apply` 클릭
3. **완료 및 가족/팀원 초대**
   - 약 1~2분 뒤 빌드가 끝나면 `https://knockout-circuit-xxxx.onrender.com` 주소가 생성됩니다.
   - 스마트폰·태블릿에서 주소로 접속 → **새 게임 방 만들기** → **`🔗 초대 링크 복사`** 버튼을 눌러 가족 단톡방에 공유하면 바로 함께 플레이할 수 있습니다!

> **Render 무료 플랜 참고**: 15분간 접속이 없으면 서버가 잠시 절전 모드로 들어가며, 다시 처음 접속할 때 약 30~50초 정도 로딩 후 깨어납니다. 한 번 깨어나면 게임하는 동안에는 끊김 없이 플레이할 수 있습니다.

---

## 2. 내 PC에서 바로 실행 & 사내망 공유하기
- Windows 탐색기에서 `start.bat` 파일을 더블클릭하거나 터미널에서 아래 명령을 실행합니다:
```powershell
.\.venv\Scripts\python.exe run.py
```
- 콘솔과 첫 화면에 뜨는 사내망 주소(예: `http://192.168.x.x:8000`)로 같은 네트워크의 PC·모바일에서 바로 접속할 수 있습니다.
- 처음 실행 시 Windows 방화벽 경고에서 **"액세스 허용"**을 눌러주세요.

## 3. 테스트 실행
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
