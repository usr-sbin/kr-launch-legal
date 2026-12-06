# kr-launch-legal

한국 웹 서비스를 배포하기 전에 필요한 개인정보처리방침, 이용약관, 운영정책, 고객센터 문서를 프로젝트 코드 기준으로 만들어 주는 에이전트 스킬입니다.

템플릿을 통째로 복붙하는 대신, 먼저 코드베이스를 스캔해 실제로 쓰는 기능만 포함하고 안 쓰는 조항은 자동으로 뺍니다. 별도 패키지 설치 없이 Node.js 20 이상에서 바로 실행됩니다.

## 설치 및 실행

### 에이전트 스킬로 설치

가장 간단한 방법은 `skills` CLI로 설치하는 것입니다. 사용 중인 AI 툴(Antigravity, Claude Code, Codex, Cursor 등) 경로에 맞춰 자동으로 설치되며 중첩 `.git` 폴더가 남지 않습니다.

```bash
# 권장: 한 줄 설치
npx skills add usr-sbin/kr-launch-legal

# 모든 프로젝트에서 전역으로 쓰려면
npx skills add usr-sbin/kr-launch-legal -g
```

수동으로 클론해서 넣고 싶다면 사용 중인 에이전트 폴더에 바로 받을 수 있습니다.

```bash
# Antigravity / Codex / Agent Skills 표준 경로
git clone https://github.com/usr-sbin/kr-launch-legal.git .agents/skills/kr-launch-legal

# Claude Code 경로
git clone https://github.com/usr-sbin/kr-launch-legal.git .claude/skills/kr-launch-legal

# Cursor 경로
git clone https://github.com/usr-sbin/kr-launch-legal.git .cursor/skills/kr-launch-legal
```

설치 후에는 사용 중인 AI 툴의 호출 기호로 바로 불러오거나, 자연어로 배포 전 법적 문서 작성을 요청하면 자동으로 적용됩니다.

| AI 툴 | 직접 호출 | 예시 프롬프트 |
| :--- | :--- | :--- |
| Antigravity | `/kr-launch-legal` | `/kr-launch-legal 이 프로젝트 코드 스캔해서 필요한 법적 문서 만들어줘` |
| Claude Code | `/kr-launch-legal` | `/kr-launch-legal 개인정보처리방침이랑 이용약관 초안 만들고 검증해줘` |
| Codex | `$kr-launch-legal` | `$kr-launch-legal 코드 기준으로 약관 문서 생성하고 누락 체크해줘` |
| Cursor | `/kr-launch-legal` | `/kr-launch-legal 배포 전 필요한 정책 문서들 정리해줘` |

모든 프로젝트에서 공통으로 쓰려면 프로젝트 폴더 대신 전역 스킬 경로(`~/.agents/skills/kr-launch-legal` 또는 `~/.claude/skills/kr-launch-legal`)에 클론해 두면 됩니다.

### 실행 결과 예시

`scan_service.mjs --format markdown`을 돌리면 코드 근거가 있는 모듈만 추리고 나머지는 제외 목록으로 보여줍니다.

```markdown
# 서비스 법적 문서 분석 결과 (dev-mbti)

- 스캔 파일 수: 3개 (테스트·문서·주석·실제 .env 제외)
- 서비스 유형 추정: **무료/개인 서비스**
- 생성 권장 문서: `privacy-policy.md`, `terms-of-service.md`, `support-center.md`

## 자동 포함 모듈
- **개인정보처리방침 (필수)** (`core-privacy`): 기본 필수
- **서비스 이용약관 (필수)** (`core-terms`): 기본 필수
- **고객센터 · 문의 안내 (필수)** (`core-support`): 기본 필수
- **인증 · 수집항목 · 탈퇴** (`auth-and-account`): GitHub OAuth [src/lib/auth.ts]
- **개인정보 처리 위탁 · 국외 이전** (`overseas-transfer`): Upstash Redis [package.json]; Vercel [vercel.json]; GitHub (미국) [src/lib/auth.ts]

## 자동 제외 모듈 (코드 미감지 — 외부 도구 사용 시 `--include`로 추가)
- ~~유료 결제 · 청약철회 · 사업자 푸터~~ (`payment-and-refund`): 코드베이스에서 관련 SDK·라우트·설정 미감지
- ~~커뮤니티 운영정책 (게시물/신고/제재)~~ (`ugc-operating-policy`): 코드베이스에서 관련 SDK·라우트·설정 미감지
- ~~분석 · 광고 · 쿠키 배너~~ (`analytics-and-cookies`): 코드베이스에서 관련 SDK·라우트·설정 미감지
- ~~AI 입력 데이터 처리 · 면책 고지~~ (`ai-processing`): 코드베이스에서 관련 SDK·라우트·설정 미감지
```

### 스크립트만 직접 실행하기

```bash
# 1. 프로젝트 코드 스캔 (포함/제외 모듈과 근거 파일 확인, 모노레포 지원)
node scripts/scan_service.mjs path/to/your-project --format markdown

# 코드 바깥에서 쓰는 기능을 수동으로 켜고 싶을 때
node scripts/scan_service.mjs path/to/your-project --include payment-and-refund,analytics-and-cookies

# 2. 생성된 법적 문서와 코드 교차 검증 (배포 전 엄격 모드)
node scripts/verify_legal_docs.mjs path/to/your-project path/to/docs/legal

# 3. 초안 단계 검증 또는 기존 약관 대비 개정 비교 출력
node scripts/verify_legal_docs.mjs path/to/your-project path/to/docs/legal --allow-placeholders --diff-against path/to/old-docs

# 4. 전체 테스트 실행
npm test
```

## 동작 방식

웹사이트를 올릴 때 가장 흔한 실수는 두 가지입니다. 실제로 쓰는 외부 도구(GA4, OpenAI, 토스페이먼츠 등)를 약관에 빠뜨리거나, 반대로 무료 사이드프로젝트에 환불과 통신판매업 조항까지 그대로 복붙해 두는 경우입니다.

`scripts/scan_service.mjs`는 모노레포 하위 패키지를 포함한 프로덕션 코드, `package.json`의 `dependencies`, `.env.example`을 읽어 10개 모듈을 검사합니다. 테스트 폴더(`tests/`, `__mocks__/`), `devDependencies`, 코드 주석, `README.md`, 실제 `.env` 파일은 제외합니다. 근거가 없는 모듈은 제외 목록으로 빼서 보여주고, 코드 밖에서 쓰는 기능(예: 외부 태그 매니저, 수동 계좌이체)은 `--include` 옵션으로 직접 켤 수 있습니다.

문서 초안이 만들어지면 `scripts/verify_legal_docs.mjs`가 코드와 문서를 대조합니다. 감지된 SDK가 해당 문서(`privacy-policy.md` 등)에서 빠졌는지(`UNDECLARED_DETECTED_CAPABILITY`), 쓰지도 않는 결제나 광고 조항이 남아 있는지(`OVERINCLUDED_UNUSED_BOILERPLATE`, 단 `"사용하지 않습니다"` 같은 부정 고지는 허용), `홍길동`이나 `example.com` 같은 가짜 정보가 섞였는지(`FAKE_EXAMPLE_DATA`), 개인정보보호법 필수 항목(안전성 확보 조치, 만 14세 미만 아동 고지 포함)이 비었는지 확인합니다. 기존 약관을 개정할 때는 `--diff-against`로 변경 요약을 바로 뽑을 수 있습니다.

## 전체 모듈 구성 (없으면 자동 제외)

| 모듈 | 기본 여부 | 코드 감지 대상 | 미감지 시 처리 |
| :--- | :--- | :--- | :--- |
| `core-privacy` | 필수 | 항상 포함 (개인정보보호법 제30조 기본 항목) | 유지 |
| `core-terms` | 필수 | 항상 포함 (기본 이용약관) | 유지 |
| `core-support` | 필수 | 항상 포함 (문의 안내, 권익침해 구제기관, 푸터 스니펫) | 유지 |
| `auth-and-account` | 조건부 | GitHub, 카카오, 네이버, Google OAuth, NextAuth, Supabase/Firebase Auth, Clerk | 비회원 서비스로 처리 |
| `payment-and-refund` | 조건부 | 토스페이먼츠, 포트원, Stripe, Paddle, Lemon Squeezy | 환불 조항과 사업자 푸터 제외 |
| `ugc-operating-policy` | 조건부 | 게시물, 댓글, 리뷰, 신고 모델 또는 API 라우트 | `operating-policy.md` 미생성 |
| `analytics-and-cookies` | 조건부 | GA4, AdSense, PostHog, Sentry, Clarity, Vercel Analytics | 쿠키 조항과 `cookie-notice.md` 제외 |
| `ai-processing` | 조건부 | OpenAI, Gemini, Anthropic Claude SDK | AI 입력 데이터 고지 제외 |
| `overseas-transfer` | 조건부 | Vercel, Supabase, Upstash, Resend, Cloudflare 등 해외 인프라/SDK | 국외 이전 표 제외 |
| `file-and-location` | 조건부 | S3, Cloudinary, UploadThing, Multer, Geolocation, Web Push | 업로드/위치/푸시 조항 제외 |

## 주의사항

이 스킬이 만드는 문서는 코드 분석 기반의 런칭 초안이며 정식 법률 자문이 아닙니다. 유료 결제를 운영하거나 민감정보를 다루는 서비스는 배포 전에 법률 전문가의 검토를 받으세요.

## 디렉터리 구조

```text
kr-launch-legal/
├── SKILL.md                        # 에이전트 지시서
├── references/
│   ├── module-matrix.md            # 10개 모듈 기준 및 플레이스홀더 규칙
│   └── korean-templates.md         # 문서별 한국어 조항 골격
├── scripts/
│   ├── scan_service.mjs            # 코드베이스 스캐너
│   └── verify_legal_docs.mjs       # 코드-문서 교차 검증기
└── tests/
    ├── fixtures/                   # 무료 정적/OAuth/유료 SaaS 샘플 및 문서 픽스처
    └── run_tests.mjs               # node:test 테스트 스위트
```

## License

MIT
