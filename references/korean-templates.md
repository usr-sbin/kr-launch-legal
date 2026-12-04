# Korean Launch Policy Clause Skeletons

Write in calm, clear, plain Korean (`합니다체`). Keep clauses concise for free side projects and comprehensive for commercial services. Include **only** the sections matching `includedModules` from `scan_service.mjs`.

## 1. `privacy-policy.md` Structure

1. **총칙 및 시행일**: `{{SERVICE_NAME}}`(운영자: `{{OPERATOR_NAME}}`) 개인정보처리방침, 시행일 `{{EFFECTIVE_DATE}}`
2. **수집하는 개인정보 항목 및 수집 방법**
   - `auth-and-account` 포함 시: 감지된 소셜 로그인/인증 수단과 실제 수집 범위 명시 (예: GitHub `read:user`는 공개 프로필 정보만 조회하며 비공개 저장소 코드는 접근하지 않음)
   - 미포함 시: 별도 회원가입 없이 이용 가능하며, 서비스 이용 과정에서 서버 접속 로그 등 최소 정보만 처리함을 명시
3. **개인정보의 처리 목적**: 서비스 제공, 본인 식별(인증 시), 문의 응대, 오류 분석(분석 툴 감지 시), 결제·환불 처리(결제 감지 시)
4. **보유 및 이용 기간**: 목적 달성 또는 탈퇴 시 지체 없이 파기. (`payment-and-refund` 포함 시에만 전자상거래법상 계약/대금결제 기록 5년, 소비자 불만/분쟁 기록 3년 명시)
5. **개인정보 처리 위탁 및 국외 이전** (`overseas-transfer` 또는 외부 벤더 감지 시 포함)
   - 감지된 벤더만 표로 나열 (수탁사/이전 국가/이전 항목/목적/보유기간)
6. **AI 기능 입력 데이터 처리** (`ai-processing` 포함 시에만 추가)
   - 감지된 AI 제공사 명시, 민감 개인정보 입력 자제 안내, API 정책상 학습 사용 여부
7. **쿠키 등 자동 수집 장치의 설치·운영 및 거부** (`analytics-and-cookies` 포함 시에만 추가)
   - 감지된 분석/광고 도구 명시 + 브라우저별 쿠키 차단 방법 안내
8. **개인정보의 파기 절차 및 방법**: 전자적 파일 복구 불가 삭제, 출력물 분쇄
9. **개인정보의 안전성 확보 조치 (법 제30조 제1항 제7호)**: 전송 구간 HTTPS 암호화, 비밀번호 단방향 암호화(자체 로그인 시), 접근 권한 최소화 및 접속 기록 관리
10. **만 14세 미만 아동의 개인정보 처리 (법 제22조의2)**: 만 14세 미만 아동의 개인정보를 수집하지 않음을 명시 (아동 대상 서비스인 경우 법정대리인 동의 절차 명시)
11. **정보주체의 권리·의무 및 행사 방법**: 열람·정정·삭제·처리정지 요구 (`{{SUPPORT_EMAIL}}` 접수)
12. **개인정보 보호책임자 및 권익침해 구제방법**
    - 담당자: `{{OPERATOR_NAME}}` / 이메일: `{{SUPPORT_EMAIL}}`
    - 개인정보분쟁조정위원회: 1833-6972 (`www.kopico.go.kr`)
    - 개인정보침해신고센터(KISA): 118 (`privacy.kisa.or.kr`)

## 2. `terms-of-service.md` Structure

1. 목적 및 적용 대상 (`{{SERVICE_NAME}}`, `{{OPERATOR_NAME}}`)
2. 약관의 효력 및 변경 (적용 7일 전 공지, 불리한 변경 시 30일 전 공지)
3. 서비스의 제공·변경·중단
4. 이용자의 의무 (비정상 자동화 남용 금지, 타인 권리 침해 금지)
5. **유료 서비스·청약철회 및 환불** (`payment-and-refund` 포함 시에만 추가 — 결제일로부터 7일 이내 미사용 시 청약철회, 디지털 콘텐츠 즉시 제공 시 제한 사유 고지)
6. **AI 생성 결과물에 대한 안내** (`ai-processing` 포함 시에만 추가 — 참고용이며 정확성 보장 제한)
7. 책임의 제한 및 면책
8. 준거법 및 관할 (대한민국 법률)
9. 부칙: 시행일 `{{EFFECTIVE_DATE}}`

## 3. `operating-policy.md` (Generate ONLY if `ugc-operating-policy` is included)

1. 운영 원칙 및 적용 범위
2. 금지 행위 (불법·유해 콘텐츠, 개인정보 무단 노출, 스팸·도배, 저작권 침해)
3. 신고 접수 및 처리 절차 (`{{SUPPORT_EMAIL}}` 또는 서비스 내 신고 기능)
4. 위반 시 제재 기준 (경고 → 게시물 숨김/삭제 → 기간 정지 → 영구 이용 제한)
5. 이의 신청 방법

## 4. `support-center.md` (Always Generate)

1. 문의 채널: `{{SUPPORT_EMAIL}}` (운영 시간·평균 응답 기준 안내)
2. 자주 묻는 질문(FAQ): 감지된 기능에 맞춘 항목만 포함 (예: OAuth 권한 철회 방법, 데이터 삭제 요청, 결제 시 환불 문의 방법)
3. 서비스 푸터 법적 고지 스니펫:
   - 무료 서비스: 서비스명 · 운영자 · 문의 이메일 · 개인정보처리방침 · 이용약관 링크
   - `payment-and-refund` 포함 시: 상호(`{{BUSINESS_NAME}}`) · 대표자(`{{CEO_NAME}}`) · 사업자등록번호(`{{BUSINESS_REG_NO}}`) · 통신판매업신고번호(`{{ECOMMERCE_REG_NO}}`) · 사업장 주소(`{{BUSINESS_ADDRESS}}`) · 고객센터(`{{SUPPORT_PHONE}}` / `{{SUPPORT_EMAIL}}`)
