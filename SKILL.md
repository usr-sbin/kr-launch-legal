---
name: kr-launch-legal
description: >-
  Scans a web project's codebase to detect authentication, payments, analytics,
  cookies, AI APIs, overseas infrastructure, and user-generated content, then
  generates tailored Korean launch documents (privacy policy, terms of service,
  operating policy, support center, footer notices) while pruning unused modules
  and cross-verifying code-to-policy consistency. Use when preparing a Korean
  web service for launch or review.
---

# Korean Launch Legal & Policy Pack (`kr-launch-legal`)

Analyze the full set of Korean web-launch legal/operational modules against the actual codebase, **include every module backed by code evidence, and prune everything the project does not use**.

## Hard Invariants (Never Violate)

1. **Evidence First, Prune Unused**: Always run `scan_service.mjs` first. Include disclosures for every detected SDK/capability and omit unused modules (never paste refund clauses into a free app or AdSense cookie notices into an ad-free app).
2. **Zero Fabricated Operator Info**: Never invent fake placeholders like `홍길동`, `123-45-67890`, `서울시 강남구 테헤란로`, or `support@example.com`. Ask the user for missing operator fields (at most 3–5 concise questions) or leave explicit `{{...}}` tokens so the verifier flags them before launch.
3. **Not Legal Advice**: Clearly state in your summary that generated documents are launch drafts based on codebase analysis and require professional legal review for commercial payments or sensitive data.
4. **Ignore Tests & Docs When Scanning**: Never treat SDK names inside `tests/`, `__mocks__/`, or `README.md` as live production data collection.
5. **Cross-Verify Before Finishing**: Always run `verify_legal_docs.mjs` to catch both **under-disclosure** (used in code, missing in docs) and **over-inclusion** (absent in code, left in docs).

## Workflow

### Step 1: Scan the Project Codebase
Run the zero-dependency service scanner on the target repository:

```bash
node ./scripts/scan_service.mjs <project-root> [--format markdown] [--include mod1,mod2] [--exclude mod1]
```

Inspect the JSON output:
* `includedModules`: modules backed by file/line evidence (covers monorepo sub-packages and strips comments before scanning).
* `omittedModules`: modules automatically pruned because no evidence was found.
* `requiredOperatorFields`: fields that cannot be inferred from code (e.g., service name, operator name, support email, effective date; plus business registration fields **only** if `payment-and-refund` is included).

If the user uses tools outside code (for example, external GTM scripts or manual bank transfers), pass `--include <module-id>` to both `scan_service.mjs` and `verify_legal_docs.mjs`.

### Step 2: Collect Only Missing Operator Fields
Check `package.json`, site config, or existing docs first. Only ask the user for fields still missing from `requiredOperatorFields`. If the user wants a draft immediately without supplying them yet, insert exact `{{...}}` tokens listed in [module-matrix.md](./references/module-matrix.md).

### Step 3: Generate Only Applicable Korean Documents
Use [korean-templates.md](./references/korean-templates.md) and write clean, readable Korean documents into `<project-root>/docs/legal/` (or the user's requested path):

* Always generate:
  * `privacy-policy.md` (개인정보처리방침 — tailored to detected auth, cookies, AI, overseas vendors)
  * `terms-of-service.md` (서비스 이용약관 — includes refund/e-commerce clauses only when `payment-and-refund` is active)
  * `support-center.md` (고객센터 · 문의 안내 + 법적 푸터 스니펫)
* Generate conditionally:
  * `operating-policy.md` (운영정책) — **only** when `ugc-operating-policy` is included
  * `cookie-notice.md` (쿠키 배너 문구) — **only** when `analytics-and-cookies` is included

Keep the Korean clear and restrained (avoid bloated legalese when the project is a small free service).

### Step 4: Cross-Verify Code vs Generated Documents
Run the zero-dependency cross-verifier:

```bash
node ./scripts/verify_legal_docs.mjs <project-root> <generated-docs-dir> [--allow-placeholders] [--include mod1] [--exclude mod2] [--diff-against old-docs-dir]
```

Fix every error before replying:
* `UNDECLARED_DETECTED_CAPABILITY`: Add the missing disclosure for a detected SDK/service in the required document (privacy vendors must appear in `privacy-policy.md`).
* `OVERINCLUDED_UNUSED_BOILERPLATE`: Remove clauses copied for unused features (payments, ads, UGC, AI, etc.). Explicit negative disclaimers ("애드센스를 사용하지 않습니다") are allowed.
* `MISSING_REQUIRED_SECTION`: Add the missing mandatory Korean PIPA/e-commerce section (including 안전성 확보 조치 and 만 14세 미만 아동 고지).
* `FAKE_EXAMPLE_DATA`: Replace fabricated names/emails/business numbers with real values or `{{...}}` tokens.
* `UNFILLED_PLACEHOLDER`: Highlight remaining `{{...}}` tokens for the user to fill before deployment (pass `--allow-placeholders` only for draft stage).
* When updating existing policies, pass `--diff-against <old-docs-dir>` and include the revision comparison summary in your reply.

### Step 5: Present Transparent Launch Summary
Report:
1. **자동 포함 항목 (근거 파일 요약)**
2. **자동 제외 항목** (코드 미감지 — 혹시 코드 바깥에서 쓰는 기능이 있으면 알려달라고 1줄 안내)
3. **생성된 파일 목록 및 `verify_legal_docs.mjs` 검증 결과**
4. **배포 전 채워야 할 항목** (미입력 `{{...}}` 목록 + 정식 법률 자문 아님 안내)
