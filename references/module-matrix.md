# Launch Legal Module Superset & Pruning Matrix

`scan_service.mjs` evaluates all 10 modules below against production source files (excluding `node_modules`, `.git`, `dist`, `build`, `.next`, `tests`, `__tests__`, `__mocks__`, `fixtures`, `docs`, `README.md`).

## 1. Core Modules (Always Included)

| Module ID | Output File | Korean Legal Baseline |
| :--- | :--- | :--- |
| `core-privacy` | `privacy-policy.md` | 개인정보보호법 제30조 필수 항목 (수집항목, 목적, 보유기간, 파기, 권리, 보호책임자/연락처, 권익침해 구제방법, 시행일) |
| `core-terms` | `terms-of-service.md` | 목적, 용어 정의, 약관 효력·변경, 서비스 제공·변경·중단, 이용자 의무, 책임 제한, 준거법·관할 |
| `core-support` | `support-center.md` | 문의 채널, 응답 기준, 장애·오류 신고 방법, 개인정보 침해 구제기관(개인정보분쟁조정위원회 1833-6972, KISA 118), 푸터 스니펫 |

## 2. Conditional Modules (Included Only When Detected)

| Module ID | Trigger Signals | Included Disclosures | Pruned When Absent |
| :--- | :--- | :--- | :--- |
| `auth-and-account` | `next-auth`, `@auth/*`, `supabase.auth`, `firebase/auth`, `@clerk/*`, GitHub/Kakao/Naver/Google OAuth, `/api/auth` | 수집 항목(이메일·닉네임·OAuth ID 등), 회원탈퇴 및 파기 절차 | 비회원/로그인 없는 서비스로 간주, 회원탈퇴 조항 제외 |
| `payment-and-refund` | `@tosspayments/*`, `@portone/*`, `iamport`, `stripe`, `@paddle/*`, `lemonsqueezy`, billing/checkout code | 전자상거래법 청약철회(7일), 환불 기준, 결제 위탁사, **사업자 푸터(상호·대표자·사업자번호·통신판매업신고번호·주소)** | 무료 서비스로 간주, 환불·청약철회·사업자번호 항목 제외 |
| `ugc-operating-policy` | 게시물/댓글/리뷰/신고/차단/프로필 편집 모델·라우트 | 별도 `operating-policy.md` 생성 (금지 행위, 신고 처리, 제재 단계, 이의 신청) | `operating-policy.md` 미생성 |
| `analytics-and-cookies` | `gtag`, `googletagmanager`, `adsbygoogle`, `posthog`, `mixpanel`, `amplitude`, `@sentry/*`, `clarity`, `@vercel/analytics`, `cookies()` | 쿠키/자동수집장치 목적·거부 방법(브라우저 설정), 행태정보/광고 고지, `cookie-notice.md` 생성 | 쿠키/애드센스/행태정보 조항 및 `cookie-notice.md` 제외 |
| `ai-processing` | `openai`, `@google/genai`, `@google/generative-ai`, `@anthropic-ai/sdk`, Vercel `ai` SDK, `langchain` | AI 입력 데이터 외부 API 전송 고지, 모델 학습 활용 여부 안내, 결과물 정확성 면책 | AI 데이터 처리·면책 조항 제외 |
| `overseas-transfer` | 해외 벤더 SDK/호스팅 감지 (`vercel`, `supabase`, `firebase`, `aws-sdk`, `cloudflare`, `upstash`, `resend`, `stripe`, `openai`, `anthropic`, `google`, `sentry`, `posthog`, `github`) | 국외 이전 항목·국가(미국 등)·이전 시점·보유기간·수탁사 표 | 국내 단독 운영으로 간주, 국외 이전 표 제외 |
| `file-and-location` | `multer`, `@aws-sdk/client-s3`, `cloudinary`, `uploadthing`, `navigator.geolocation`, `web-push`, `firebase/messaging` | 업로드 파일 보관·저작권/삭제 기준, 위치정보/푸시알림 동의 및 철회 안내 | 파일/위치/푸시 조항 제외 |

## 3. Standard Unfilled Placeholders (Never Use Fake Data)

When operator info is not yet provided, use ONLY these explicit tokens:
- Always required: `{{SERVICE_NAME}}`, `{{OPERATOR_NAME}}`, `{{SUPPORT_EMAIL}}`, `{{EFFECTIVE_DATE}}`
- Required only when `payment-and-refund` is active: `{{BUSINESS_NAME}}`, `{{CEO_NAME}}`, `{{BUSINESS_REG_NO}}`, `{{ECOMMERCE_REG_NO}}`, `{{BUSINESS_ADDRESS}}`, `{{SUPPORT_PHONE}}`

Never output `홍길동`, `123-45-67890`, `example.com`, or fake street addresses.
