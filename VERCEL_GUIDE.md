# Claude·Codex와 함께 마니또를 Vercel에 배포하기

## 여기서 시작하세요

Git, Node.js 22.13 이상과 npm을 준비하세요. 아직 복제하지 않았다면 터미널에서 아래 두 줄을 실행한 뒤, 생성된 폴더를 Claude Code나 Codex에서 여세요.

```sh
git clone --branch main https://github.com/kimyongyook/manitto-six-2026.git
cd manitto-six-2026
```

**첫 메시지로 아래 문장을 복사하세요.** 직접 로그인할 수 있는 브라우저를 열어 두면 됩니다.

> VERCEL_GUIDE.md를 끝까지 읽고 이 프로젝트의 배포를 진행해 줘. 첫 질문은 어떤 버전을 원하는지 물어봐 줘. 내가 이해할 수 있게 한 단계씩 진행하고, 로그인이 필요할 때는 어떤 화면에서 뭘 누르는지 알려줘. 비밀값은 내가 직접 입력할게. 명령 실행, 코드 수정, 배포와 검증은 네가 맡아 줘. 비용이 생기는 선택이나 실제 메일 발송은 먼저 확인해 줘. 중간에 멈췄다면 현재 상태를 확인하고 이어서 진행해 줘.

기본 버전은 행사를 마친 날의 일정표예요. **새 게임을 시작하려면 B를 선택하세요.**

| 선택 | 처음 보이는 화면 | 필요한 서비스 |
| --- | --- | --- |
| A · 일정표 데모 | 예시 일정, 지도, 달력 | Vercel만 필요. 로그인·추첨·개인 앨범은 닫혀 있음 |
| B · 새 6인 게임 | 이메일 인증, 대기실, 추첨, 마을, 일일 미션, 앨범 | Vercel, 새 PostgreSQL, 메일 발송 수단. 사진은 비공개 Blob 추가 |

B에서는 공개 시각이 되면 로그인한 참가자들이 게임 안에서 결과를 봅니다. A의 일정표로 자동 전환되지는 않습니다. **실제 참가자 정보, 과거 사진, 배정 결과, 발송 계정은 저장소에 없습니다.**

---

**진행 순서**

- A는 1 → 3 → 4 → 8단계로 끝납니다.
- B는 1단계부터 8단계까지 진행합니다. 서버와 메일 설정은 5~7단계, 문제 해결은 9단계에 있어요.

## AI 진행 규칙

1. 먼저 [README](README.md), [보안 안내](SECURITY.md), [프로젝트 지침](AGENTS.md), [변수 목록](.env.example)을 읽고 현재 체크아웃을 확인한다. 아래 대화 예시를 한꺼번에 보내지 않는다. 이미 답한 사항과 직접 확인할 수 있는 값은 다시 묻지 않는다.
2. 단계마다 **확인한 결과 → 사용자가 지금 할 일 한 가지 → 완료를 판단할 기준**을 짧게 전한다. 로그인·약관·본인 인증·개인 메일 입력은 사용자에게 해당 화면을 넘긴다. 완료했다는 답이 오면 계정, 연결 상태 또는 변수 이름으로 재확인한다.
3. 비밀번호, 앱 비밀번호, OTP, 토큰, DB 연결 문자열, 메일 명단, 초대 원키를 채팅·스크린샷·Git·로그에 남기지 않는다. 값을 읽어 복창하지 않는다. `NEXT_PUBLIC_`을 붙이지 않는다. 비밀값은 사용자 직접 입력 또는 출력을 숨긴 자동 생성으로 처리한다.
4. 사용자의 새 프로젝트를 기본으로 한다. 같은 앱이라도 이전 행사의 계정이나 배포를 복구하지 않는다. 새 비용, 외부 메일, 기존 데이터 변경과 공개 범위 확대는 사용자가 요청한 범위에서만 진행한다. 무료 한도를 넘기는 설정은 가격과 대안을 먼저 제시한다.
5. 중단 시 비밀이 없는 진행 메모만 남긴다. 예시로 “B · 날짜 수정과 빌드 통과 · Vercel 연결 완료 · 다음은 5단계 비공개 Blob 연결” 정도면 충분하다. 재개 시 패치, 저장소 생성, DB 초기화, 발송을 반복하지 않는다.

## 1. 버전과 작업 폴더 확인

> “일정표만 빨리 띄워 볼까요, 아니면 여섯 명이 이메일로 들어오는 새 게임을 열까요?”

```sh
git status --short --branch
git log -1 --oneline
git check-ignore .env.local .vercel/project.json
node --version
npm --version
```

- 두 경로가 모두 무시되는지 확인한다. 기존 수정이나 연결이 있으면 보존한다. 저장소 루트에서 작업하고 다른 사람의 파일을 초기화하지 않는다.
- A는 그대로 **3단계**로 간다. DB, 메일, 참가자 명단, 초대 키를 요구하지 않는다.
- B는 아래 단계를 따른다. GitHub에 개인 설정을 푸시할 필요가 없다. 코드 보관도 요청받았다면 대상 계정과 별도 저장소를 확인하고 예시 정보만 커밋한다.

## 2. B만 · 새 게임 준비

### 게임 코드 복원

깨끗한 복제본에서 **다른 파일을 수정하기 전에 한 번만** 실행한다. 이미 `lib/shared.ts`가 `authMode: "email"`이고 `lib/server.ts`에서 `readConfig`를 쓴다면 적용된 상태인지 먼저 확인한다.

```sh
git switch -c event/setup
git apply --check archive/playing.patch
git apply archive/playing.patch
git diff --check
git status --short
```

`--check`가 실패하면 적용을 중단하고 버전과 로컬 변경을 확인한다. 패치는 종료 화면을 걷어내고 이메일 로그인, 참여, 게임과 기록 작성을 복원한다. 일정표, `/api/outing`, `/trip.ics` 관련 파일 삭제는 의도된 변경이다. 해당 파일이 필요한 사용자는 원본 `main`을 그대로 보관한다. 배포할 때 패치가 적용된 **이 폴더**를 사용한다.

### 날짜와 명단

> “마니또를 몇 년 몇 월 며칠 몇 시에 공개할까요? 미션을 시작할 날짜도 알려주세요. 기본 시간대는 한국 시간이에요.”

공개 시각이 현재보다 미래인지 확인하고 한국 시간과 UTC를 나란히 보여 준다. **기존 날짜를 유지하면 여섯 번째 참여 직후 전체 배정표가 열릴 수 있다.** 사용자가 날짜를 정하기 전에는 실제 게임을 시작하지 않는다.

| 확인할 파일 | AI가 할 일 |
| --- | --- |
| `lib/shared.ts`, `scripts/game-schema.sql` | `REVEAL_AT`을 UTC ISO 형식으로, SQL의 `reveal_at` 기본값과 `CHECK`를 동일한 순간으로 수정한다. KST 오후 4시는 같은 날 07:00 UTC다. |
| `lib/daily-quest.ts`, `scripts/daily-quest-schema.sql` | 시작일 포함, 종료일 제외로 두 곳의 날짜 범위를 일치시킨다. 기본은 공개 당일 미션 없음. 기간 안에 평일이 있는지 확인한다. |
| `lib/daily-quest-catalog-v2.ts` | `DAILY_QUEST_V2_FIRST_DAY`를 기간 내 첫 평일로 둔다. 특정 인물, 생일, 합주, 공연, `notBefore`와 `notAfter` 등 기존 조건을 새 행사에 맞게 정리한다. |
| `lib/daily-quest-store.ts`, `lib/daily-quest-mailer.ts`, `lib/pepero-event.ts` | 과거 재발급 예외, 메일 예시 날짜, 일회성 테마를 검토한다. 연도 전체 치환은 피한다. |
| `app/page.tsx`, `app/layout.tsx`, `app/memory-album.tsx`, `app/daily-quest-card.tsx`, `lib/village-npcs.ts` | 남아 있는 예전 안내 문구와 날짜를 바꾼다. 예약 알림을 끄면 메일이 간다는 문구도 수정한다. |
| `tests/game.test.ts`, `tests/daily-quest*.test.ts` 등 | 새 기간으로 공개 직전·직후, 주말과 종료일, 전 기간 6명에게 중복 없는 미션을 줄 수 있는지 검증한다. 기존 검사를 삭제해서 통과시키지 않는다. |

```sh
git grep -nE '2026-|12월 16일|12/16|11월|REVEAL_AT|FIRST_DAY|END_DAY' -- app lib scripts tests
```

독립된 새 DB와 Blob에서는 내부 식별자 `manitto-2026`을 유지해도 된다. 여러 행사에 같은 DB를 돌려 쓰지 않는다. 일부 SQL 제약과 사진 경로가 이 식별자를 사용한다.

> “예시 별명 여섯 개를 그대로 쓸까요? 참가자에게 보여도 되는 새 별명을 쓸 수도 있어요. 이메일은 나중에 비공개 설정에 직접 입력해 주세요.”

기본은 [공유 명단](lib/shared.ts)의 가상 별명 6개다. 별명은 공개 화면에서도 보일 수 있다. 실명과 사적인 특성은 넣지 않는다. 별명을 바꿀 때는 SQL의 이름 제약, 미션 조건, 화면, 테스트, 환경변수의 키를 함께 맞춘다. 인원 변경은 별도 코드 수정이 필요하다. 실제 연락처를 소스에 넣거나 공개 브랜치에 올리지 않는다.

## 3. 로컬에서 확인

```sh
npm ci
npm run build
npm run typecheck
npm test
npm run dev
```

마지막 명령은 계속 실행된다. 브라우저에서 [로컬 홈](http://127.0.0.1:3000)과 [상태](http://127.0.0.1:3000/api/state)를 확인하고 자신이 띄운 서버만 종료한다. 포트가 달라지면 실제 주소를 따른다. 빌드와 개발 서버를 같은 폴더에서 동시에 돌리지 않는다.

- A는 일정표가 나오고 별도 설정이 없으면 `configured: false`, `authMode: "link"`가 정상이다. 참여와 예약 발송 API의 `410`도 정상이다.
- B는 메일과 DB를 붙이기 전이라면 `authMode: "email"`, `configured: false`가 정상이다. 실제 운영 전에는 반드시 `true`가 되어야 한다.
- 오류가 발생하면 첫 번째 원인을 해결하고 같은 검사를 다시 실행한다. 원문에 연결 주소나 메일이 있으면 가린다.

## 4. Vercel 로그인과 프로젝트 연결

> “Vercel의 어느 개인 계정 또는 팀에서 배포할까요? 새 프로젝트 이름은 무엇으로 할까요?”

설치되어 있으면 `vercel`을 사용한다. 없으면 아래 명령의 `vercel`을 `npx --yes vercel@latest`로 바꾼다. [로그인 안내](https://vercel.com/docs/cli/login)를 참고한다.

```sh
vercel --version
vercel whoami
# 로그인이 안 되었을 때만 실행
vercel login
vercel whoami
vercel teams ls
```

사용자가 브라우저에서 계정과 팀을 확인하고 직접 인증하도록 한다. 로그인 링크나 인증 코드가 필요한 경우 도구의 본인 확인 화면을 사용한다. 계정 비밀번호나 액세스 토큰을 채팅으로 받지 않는다. CLI로 현재 폴더를 배포할 때 GitHub 쓰기 권한은 필요 없다.

아래는 macOS·Linux 셸 예시다. `TEAM`과 `PROJECT`는 실제 팀 슬러그와 사용자가 정한 프로젝트 이름으로 설정한다. 기존 `.vercel/project.json`이 다른 프로젝트를 가리키면 진행을 멈추고 별도 폴더를 쓴다.

```sh
TEAM='your-team-slug'
PROJECT='your-new-project'
vercel project --help
# 새 프로젝트에서만 실행. 설치 버전에 따라 create 대신 add를 사용한다.
vercel project create "$PROJECT" --scope "$TEAM"
vercel link --yes --project "$PROJECT" --scope "$TEAM"
vercel project inspect "$PROJECT" --scope "$TEAM"
```

[프로젝트](https://vercel.com/docs/cli/project)와 [연결](https://vercel.com/docs/cli/link) 결과에서 소유 팀, 프로젝트 이름, 루트 폴더, Next.js 프리셋, Node.js 버전을 확인한다. 필요하면 프로젝트 설정에서 프레임워크를 Next.js로 지정한다. 도메인은 Vercel의 **Domains** 화면에서 실제 할당된 주소를 확인한다. 프로젝트 이름만으로 추측하지 않는다.

**첫 배포는 `--prod`를 생략해도 Production이 될 수 있다.** [Vercel 배포 안내](https://vercel.com/docs/cli/deploy)를 따른다. 주소가 먼저 필요하면 사용자에게 알리고, 운영 변수와 예약 발송이 없는 예시 화면만 먼저 배포한다. 실제 게임 리허설에는 별도 테스트 프로젝트와 DB를 사용한다.

**A는 8단계로 이동한다.** B는 다음 단계부터 진행한다.

단순 데모를 넘어 사용자가 보유한 행사 자료를 일정표에 연결하는 작업은 별도 요청으로 다룬다. 이 경우 `OUTING_INVITATION_SHA256`에 24바이트 난수로 만든 32자 base64url 원키의 SHA-256 해시(16진수 64자)를 저장한다. `/#invite=<원키>`를 아는 사람은 그룹 열람 권한을 얻는다. 원키를 공개하거나 개인 로그인 수단으로 쓰지 않는다. 빈 DB에서는 해당 링크를 설정해도 배정과 기록이 만들어지지 않는다.

## 5. B만 · DB, 사진 저장소와 메일 선택

> “이 프로젝트 전용으로 새 DB를 연결할게요. 사진도 올릴 수 있게 할까요?”

1. Vercel 프로젝트의 **Storage**에서 [Neon 통합](https://neon.com/docs/guides/vercel-managed-integration)을 통해 **빈 PostgreSQL**을 만든다. 기존 계정이면 새 DB의 이름과 연결 대상을 확인한다. 비용과 약관 화면은 사용자에게 보여 준다. 대상 프로젝트와 환경을 한정한다.
2. 연결 후 `DATABASE_URL`과 `DATABASE_URL_UNPOOLED`라는 이름이 보이는지 확인한다. 커스텀 접두어를 붙였다면 앱이 읽는 이름과 맞춘다. 두 연결은 같은 DB와 같은 Neon 브랜치를 가리켜야 한다.
3. 사진을 쓴다면 [Vercel Blob](https://vercel.com/docs/vercel-blob/private-storage)을 **Private**으로 만들고 해당 프로젝트에 연결한다. 공개 저장소로 바꾸지 않는다. 사진을 생략하면 업로드 버튼도 숨기고 글만으로 저장되는지 검사한다.

> “인증 메일을 보내려면 발신 계정이 하나 필요해요. 개인 Gmail이나 기존 SMTP 계정을 쓸까요, 아니면 이미 인증한 도메인으로 Resend를 쓸까요?”

- **Gmail** 사용자는 발신 계정에서 2단계 인증을 켜고 [앱 비밀번호](https://myaccount.google.com/apppasswords)를 이번 행사 전용 이름으로 만든다. [Google 안내](https://support.google.com/accounts/answer/185833?hl=ko)에서 발급 가능 여부를 확인한다. 일반 계정 비밀번호는 사용하지 않는다. 메뉴가 없으면 보안 설정을 약화하지 말고 허용된 다른 SMTP나 Resend를 선택한다.
- **기존 SMTP**는 제공자가 허용한 호스트, 포트, 인증 방법과 발신 주소를 확인한다.
- **Resend**는 [도메인 인증](https://resend.com/docs/send-with-nextjs)을 마친 발신 주소와 발송 전용 키를 쓴다. 이 앱은 개인 메일 도메인과 `resend.dev` 주소를 발신자로 받지 않는다. 새 도메인 구매는 자동으로 진행하지 않는다.

## 6. B만 · 환경변수 만들기

**프로젝트 → Settings → Environment Variables → Production**에서 등록한다. 리허설용 프로젝트와 운영 프로젝트의 값은 분리한다. 새 값은 다음 배포에 반영한다. [Vercel 환경변수 안내](https://vercel.com/docs/cli/env)와 `lib/config.ts`를 함께 확인한다.

| 변수 | 설정 방법 |
| --- | --- |
| `APP_URL` | 사용자가 실제 접속할 고정 HTTPS 주소. 경로, 쿼리, # 제외. 로컬 개발 서버는 `http://127.0.0.1:3000` |
| `PARTICIPANTS_JSON` | 사용자가 별명 6개와 서로 다른 이메일 6개를 JSON 객체로 직접 입력. 대소문자와 공백을 정리한 뒤 중복 검사 |
| `BETTER_AUTH_SECRET` | 매 환경마다 새로 생성한 32자 이상의 난수. 기존 값이 있으면 임의로 교체하지 않음 |
| `DATABASE_URL` | Neon이 제공한 PostgreSQL 풀링 주소. 초기화와 앱이 같은 DB를 사용 |
| `DATABASE_URL_UNPOOLED` | 마을 실시간 통신용 직접 연결 주소. `POSTGRES_URL_NON_POOLING`도 지원. 풀링 주소 복사 금지 |
| `BLOB_READ_WRITE_TOKEN` | 사진 사용 시 비공개 Blob 연결로 주입되는 토큰. 연결된 인증 방식으로 SDK의 비공개 읽기·쓰기 검증 |
| `MAIL_PROVIDER` | `smtp` 또는 `resend` 중 하나. 일일 알림을 꺼도 로그인 메일은 필요 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP 선택 시 필수. Gmail 예시는 `smtp.gmail.com`, `465`, 발신 계정, 앱 비밀번호, 같은 발신 주소 순서. 포트 587도 지원 |
| `RESEND_API_KEY`, `MAIL_FROM` | Resend 선택 시 필수. API 키와 인증한 도메인의 발신 주소 |
| `CRON_SECRET` | 7단계에서 예약 메일을 켤 때만 필요. 인증용 키와 별도로 생성한 32자 이상 난수 |
| `OUTING_INVITATION_SHA256` | B에서는 사용하지 않는다. A 데모에도 불필요. 별도 행사 자료가 있는 일정표에 그룹 열람 권한을 부여할 때만 검토 |

먼저 `vercel env ls production --scope "$TEAM"`으로 **이름과 대상 환경**만 확인한다. 이미 통합으로 등록된 값은 중복 생성하지 않는다. 개인 정보와 키는 Secret 또는 Sensitive로 설정한다. 비밀을 터미널 인자로 넘기지 않는다.

아래는 변수가 없을 때 AI가 인증용 키를 만들고 값 출력 없이 등록하는 예다. 먼저 `vercel env add --help`에서 대상 환경 인자와 비밀값 옵션을 확인한다. 예전 CLI에서 `--environment production`을 지원하지 않으면 위치 인자 `production`을 쓴다. 셸 추적을 끄고 파이프 전체를 한 번에 실행한다. 지원하지 않는 버전이라면 사용자가 대시보드에 직접 등록한다.

```sh
set +x
node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))' | vercel env add BETTER_AUTH_SECRET --environment production --sensitive --yes --scope "$TEAM"
```

예약 메일을 켤 때는 변수명만 `CRON_SECRET`으로 바꿔 **새 난수**를 만든다. 운영 값을 로컬로 내려받을 수 있다고 가정하지 않는다. 저장 성공 여부는 변수 목록과 배포 결과로 확인한다.

> “명단 입력 화면을 열었어요. 아래 예시의 이메일 여섯 개를 실제 수신 주소로 바꿔 직접 저장해 주세요. 주소는 채팅에 보내지 마세요. 저장이 끝나면 ‘저장 완료’라고만 알려주세요.”

```json
{"가람":"member01@example.test","나래":"member02@example.test","다온":"member03@example.test","라온":"member04@example.test","마루":"member05@example.test","바다":"member06@example.test"}
```

위 주소로는 메일이 도착하지 않는다. Vercel 값 칸에는 JSON 객체만 붙인다. 별명을 수정했다면 `NAMES`와 키가 정확히 같아야 한다.

### 빈 DB 초기화

[초기화 스크립트](scripts/init-db.ts)는 `.vercel/project.json`의 존재만 확인한다. 실제 대상은 **현재 셸과 `.env.local`의 `DATABASE_URL`**이 결정한다. 셸에 같은 이름이 있으면 파일보다 우선할 수 있다. 다른 프로젝트의 환경을 상속한 상태에서 실행하지 않는다.

1. 새 프로젝트의 DB 이름·브랜치·연결 대상과 빈 DB 여부를 확인한다. Neon의 Connect 화면에서 해당 브랜치의 연결 문자열을 사용자가 로컬 편집기에 직접 입력할 수 있다. 이메일이나 URL 전체는 출력하지 않는다. 대상이 불명확하면 멈춘다.
2. 승인된 비밀 저장소나 사용자 입력으로 초기화 프로세스에만 `APP_URL`, `DATABASE_URL`, `PARTICIPANTS_JSON`, `BETTER_AUTH_SECRET`을 제공한다. 명단은 운영 설정과 동일해야 한다. 초기화는 세션을 발급하지 않으므로 운영 Secret을 다시 읽을 수 없다면 초기화에만 쓸 별도 난수를 사용해도 된다.
3. 파일 방식이면 새로 복제한 폴더에서 아래처럼 입력용 파일을 만든다. 기존 파일을 덮어쓰지 않는다. 로컬 편집기로 입력 칸을 열어 준다. AI가 초기화용 키를 생성하면 사용자는 주소와 명단만 채우면 된다. 한 줄에 `KEY=value` 하나씩 쓰고 JSON 값 전체는 작은따옴표로 감싼다. 사용자 입력 파일을 셸에서 `source`로 실행하지 않는다. 아래 명령은 초기화용 난수를 채우고 나머지 세 칸을 비워 둔다. 앱을 실행할 때는 해당 환경의 원래 설정을 사용한다.

```sh
node -e 'require("node:fs").writeFileSync(".env.local", "APP_URL=\nDATABASE_URL=\nPARTICIPANTS_JSON=\nBETTER_AUTH_SECRET=" + require("node:crypto").randomBytes(32).toString("hex") + "\n", {flag:"wx",mode:0o600})'
git check-ignore .env.local
```

4. DB가 확실히 맞을 때 한 번 실행한다.

```sh
npm run db:init
```

성공하면 인증 테이블, 앱 스키마와 참가자 6명이 준비된다. 추첨과 메일 발송은 일어나지 않는다. **명단이 다르다는 오류가 나면 DB를 비우지 않는다.** 기존 스키마에 일부 변경이 적용됐을 수 있으므로 대상을 다시 확인한다. `scripts/migrate-*.sql`을 한꺼번에 실행하지 않는다.

원한다면 권한 있는 DB 콘솔에서 아래 읽기 전용 쿼리로 공개 시각, 추첨 여부, 인원만 확인한다. 새 행사라면 미래 시각, `false`, `6`이 나와야 한다.

```sql
SELECT reveal_at AT TIME ZONE 'Asia/Seoul' AS reveal_kst,
       drawn_at IS NOT NULL AS drawn,
       (SELECT count(*) FROM manitto_participants WHERE event_id = e.id) AS members
FROM manitto_events AS e;
```

SMTP 값을 안전하게 주입한 셸에서는 `npm run smtp:check`로 TLS와 인증을 점검한다. 로컬 전용 파일에 SMTP 값이 있다면 `node --env-file=.env.local scripts/check-smtp.mjs`도 가능하다. 메일은 발송되지 않는다. 초기화 전용 임시 파일은 사용 후 없애고, 사용자가 기존에 보유한 파일과 구분한다.

## 7. B만 · 일일 미션 알림 선택

> “미션은 사이트에서도 볼 수 있어요. 아침에 알림 메일까지 받으시겠어요? 무료로 시작하려면 사이트에서 확인하는 방식이 간단해요.”

- **기본은 사이트에서 확인**이다. 추첨이 끝나면 평일 한국 시간 07:00~08:30에 무작위로 정한 시각 이후 웹 조회로 미션을 열 수 있다. 예약 발송은 등록되어 있지 않다. 로그인 OTP는 계속 작동한다.
- **예약 메일**은 사용자가 대상과 주기를 승인했을 때만 켠다. [Vercel Hobby](https://vercel.com/docs/cron-jobs/usage-and-pricing)는 하루 한 번이고 실행 시각도 해당 시간대 안에서 달라진다. 09:00 전 발송을 보장하지 못한다. 아래 15분 주기 설정을 Hobby에 넣지 않는다.
- 15분 주기를 지원하는 플랜을 이미 사용한다면 [Vercel Cron 설정](https://vercel.com/docs/cron-jobs/quickstart)에 따라 `vercel.json`의 기존 설정을 유지하며 아래 항목을 합친다. 시간은 UTC 기준이며 한국 시간 월~금 07:00~08:45에 해당한다. 기존 `tests/daily-quest-scheduler.test.ts`의 예약 없음 검사를 경로·주기·단일 등록 검증으로 변경한다.

```json
{
  "fluid": true,
  "crons": [{"path":"/api/cron/daily-quests","schedule":"*/15 22,23 * * 0-4"}]
}
```

[Vercel이 보내는 인증 헤더](https://vercel.com/docs/cron-jobs/manage-cron-jobs)는 `Authorization: Bearer <CRON_SECRET>`이다. 사용자가 승인한 별도 스케줄러를 쓴다면 같은 헤더를 비밀 저장소에서 주입한다. 두 곳에 중복 등록하지 않는다.

배포 후 인증된 **`GET /api/cron/daily-quests?health=1`** 로만 연결 상태를 점검한다. `ok: true`, `scheduler: "ready"`는 DB 연결과 구성 확인이다. 수신까지 검증하지 않는다. 인증이 없으면 B는 401을 보낸다. 쿼리 없는 GET은 실제 미션 생성과 발송을 유발할 수 있다. 실패한 메일을 임의로 재발송하지 않는다.

## 8. 배포와 확인

> “배포할 팀과 프로젝트는 ○○이고, 첫 화면은 ○○예요. 운영 환경에 접속할 수 있는 사람은 ○○입니다. 이 범위로 진행할게요.”

이미 요청받은 배포 범위는 반복해서 묻지 않는다. 대상이나 비용, 외부 공개 범위가 달라졌다면 먼저 사용자에게 알린다. 첫 배포 전, 공개 일정표·파일명·커밋·테스트·패치의 예시 값까지 살핀다. URL 인코딩이나 유니코드 이스케이프도 풀어 보고 실제 별명이나 회사 정보가 없도록 한다. 검사 결과에 원문을 출력하지 않는다.

```sh
git status --short
git diff --check
git diff --cached --check
git ls-files -- '.env*' '.vercel/*' '.private/*'
vercel project inspect "$PROJECT" --scope "$TEAM"
```

환경 파일 목록에는 `.env.example`만 있어야 한다. Git에서 제외됐어도 CLI가 업로드할 수 있는 로컬 사진·내보내기·임시 파일은 작업 폴더 밖으로 옮기고 `.vercelignore`도 확인한다. **B에서는 `authMode: "email"`이 적용된 폴더인지 재확인**한다. 설정 과정에서 코드를 수정했다면 3단계 검사를 다시 통과시킨다.

```sh
vercel deploy --prod --scope "$TEAM"
```

배포가 끝나면 출력된 배포 URL을 `DEPLOYMENT_URL`에 넣고 `vercel inspect "$DEPLOYMENT_URL" --scope "$TEAM"`으로 상태가 `Ready`인지 확인한다. 공유할 주소는 **Domains의 고정 주소**다. B는 그 주소가 `APP_URL`과 같아야 한다. 값이 달라 수정했다면 같은 폴더에서 다시 배포한다. 배포 보호가 걸리면 [인증된 요청](https://vercel.com/docs/cli/curl)으로 진단하고 실제 참가자에게도 열리는지 별도로 확인한다. 팀 전체의 보호 설정을 임의로 끄지 않는다.

### 로그인하지 않은 상태에서 확인

새 브라우저 세션으로 홈을 연다. 아래 명령은 상태 응답 전체 대신 공개해도 되는 항목만 보여 준다. 예시 주소를 배포한 고정 주소로 바꾼다.

```sh
SITE='https://your-project.vercel.app'
node - "$SITE" <<'JS'
const site = new URL(process.argv[2])
async function check() {
  for (const path of ["/", "/api/state"]) {
    const res = await fetch(new URL(path, site), {redirect: "manual"})
    if (res.status !== 200) throw new Error(path + " HTTP " + res.status)
    if (path === "/") continue
    if (!res.headers.get("content-type")?.includes("application/json")) throw new Error("Expected JSON")
    const s = await res.json()
    if (s.viewer !== null || "pairings" in s) throw new Error("Check anonymous permissions")
    console.log({configured: s.configured, authMode: s.authMode, phase: s.phase, revealAt: s.revealAt})
  }
}
check().catch(err => { console.error(err.message); process.exitCode = 1 })
JS
```

| 버전 | 통과 기준 |
| --- | --- |
| A | 홈과 지도, 달력 다운로드가 열린다. 미설정 상태는 `link`와 `configured: false`다. 새 브라우저에서 `/api/outing`은 시간 정보만 반환한다. |
| B | `email`, `configured: true`, 새 행사라면 `phase: "waiting"`과 합의한 미래 공개 시각이 보인다. 새 브라우저에서는 개인 정보나 전체 배정표가 보이지 않는다. |

### B의 실제 동작 확인

> “테스트 계정 한 곳으로 인증 메일 한 통을 보내 볼까요? 인증번호는 이 사이트에 직접 입력해 주세요. 로그인하면 그 계정은 참가 처리돼요.”

1. 사용자 동의가 있는 테스트 계정만 사용한다. 본인이 받은 최신 6자리 코드를 5분 안에 입력한다. 재발송하면 이전 코드는 만료된다. 로그인, 새로고침, 로그아웃을 확인한다. 계정 등록과 이메일 발송을 검증하지 못했다면 그 사실을 기록한다.
2. **6인 리허설은 분리된 테스트 프로젝트에서만** 진행한다. 여섯 번째 참여로 추첨이 자동 실행되며, 공개 전에는 각자 한 명만 보인다. 운영 명단으로 가짜 로그인하거나 DB에서 상대를 조회하지 않는다.
3. 테스트 세션 두 개로 마을 이동과 채팅을 확인한다. 사진을 켰다면 개인 정보가 없는 테스트 이미지로 저장·조회·삭제를 확인한다. 로그인하지 않은 세션에서는 사진을 열 수 없어야 한다.
4. 테스트 환경의 공개 시점 전후로 노출 범위를 확인한다. 실제 공개 시각을 앞당기거나 운영 시계를 조작하지 않는다. 공개 후에도 로그인과 기록 편집이 자동 종료되지 않으므로 종료 계획을 따로 정한다.

## 9. 막혔을 때

| 증상 | 먼저 할 일 |
| --- | --- |
| 배포했는데 일정표만 보임 | 패치 적용과 배포한 폴더를 확인한다. 원본 GitHub `main`을 자동 배포하면 A가 올라간다. |
| `/api/state`가 200인데 B가 미설정 | Production에서 핵심 4개 변수와 메일 제공자별 변수를 확인한다. JSON 키 6개·중복·줄바꿈·Secret 길이를 값 노출 없이 검사하고 재배포한다. |
| API 503 또는 DB 초기화 실패 | 연결한 Neon 브랜치, 스키마, 공개 날짜 제약과 명단 일치를 확인한다. 미션만 실패하면 V2 시작일과 가능한 미션 수를 확인한다. |
| 로그인 403, 429 또는 메일 미도착 | 접속 주소와 `APP_URL`, 등록 메일, 발신 권한, 스팸함을 확인한다. 429는 대기 후 재시도한다. OTP나 요청 제한을 끄지 않는다. |
| 마을이 실시간으로 갱신되지 않음 | 직접 DB 주소가 풀링 주소와 구분되는지, 두 사용자가 같은 고정 주소와 환경에 있는지 확인한다. |
| 사진만 실패 | 비공개 Blob 연결 대상과 인증, 파일 형식·크기를 확인한다. 공개 접근 권한을 부여하지 않는다. |
| 배포 권한 또는 커밋 작성자 오류 | [팀과 Git 계정 연결](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)을 확인한다. 사용자 소유 작업본에서 본인 계정으로 실제 변경을 커밋한다. 다른 사람의 이름을 사용하지 않는다. |

### 마무리 메시지

아래 형식으로 실제 확인한 항목만 채운다. 공개할 수 있는 기본 주소만 제공하고, 이메일·OTP·초대 키·배정표는 넣지 않는다.

```text
접속 주소   …
배포 버전   일정표 데모 / 새 6인 게임
공개 시각   한국 시간 … / 해당 없음
검증 완료   빌드, 테스트, 익명 접근, …
미확인      실제 메일 수신, 사진 저장 등 아직 검증하지 못한 항목
알림과 비용 예약 사용 여부, 선택한 요금제와 확인할 한도
다음 할 일  사용자가 직접 할 일이 있을 때만 한 가지 안내
```

행사 종료 때는 먼저 발송 예약과 공개 접근을 중단한다. 자료 보존 여부를 정한 후 행사 전용 DB·Blob·배포·발신 키를 각각 정리한다. 공유 계정과 다른 프로젝트는 유지한다. 이후 재배포할 때도 새 행사에는 새 비밀값과 별도 저장소를 사용한다.
