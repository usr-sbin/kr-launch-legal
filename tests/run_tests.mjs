import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanService, formatScanMarkdown, stripComments } from '../scripts/scan_service.mjs';
import { verifyLegalDocs, compareLegalRevision } from '../scripts/verify_legal_docs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fx = (name) => path.join(__dirname, 'fixtures', name);

test('1. [Superset Pruning] Pure static indie tool prunes all 7 optional modules and ignores devDependencies/tests/README', () => {
  const scan = scanService(fx('project_indie_static'));
  const includedIds = scan.includedModules.map((m) => m.id);
  const omittedIds = scan.omittedModules.map((m) => m.id);

  assert.equal(scan.serviceTier, 'free-or-indie');
  assert.deepEqual(includedIds, ['core-privacy', 'core-terms', 'core-support']);
  assert.equal(omittedIds.length, 7);
  assert.deepEqual(scan.recommendedFiles, ['privacy-policy.md', 'terms-of-service.md', 'support-center.md']);
  assert.ok(!scan.requiredOperatorFields.includes('BUSINESS_REG_NO'));
});

test('2. [Selective Inclusion] DevMBTI OAuth project includes auth + overseas transfer and prunes payment/UGC/analytics/AI', () => {
  const scan = scanService(fx('project_devmbti_oauth'));
  const includedIds = scan.includedModules.map((m) => m.id);
  const omittedIds = scan.omittedModules.map((m) => m.id);

  assert.equal(scan.serviceTier, 'free-or-indie');
  assert.ok(includedIds.includes('auth-and-account'));
  assert.ok(includedIds.includes('overseas-transfer'));
  assert.ok(omittedIds.includes('payment-and-refund'));
  assert.ok(omittedIds.includes('ugc-operating-policy'));
  assert.ok(omittedIds.includes('analytics-and-cookies'));
  assert.ok(omittedIds.includes('ai-processing'));

  const md = formatScanMarkdown(scan);
  assert.ok(md.includes('자동 포함 모듈') && md.includes('자동 제외 모듈'));
});

test('3. [Full Commercial SaaS] Detects all 10 modules, commercial tier, operating-policy, cookie-notice, and business fields', () => {
  const scan = scanService(fx('project_full_saas'));
  const includedIds = scan.includedModules.map((m) => m.id);

  assert.equal(scan.serviceTier, 'commercial');
  assert.equal(scan.omittedModules.length, 0);
  assert.equal(includedIds.length, 10);
  assert.ok(scan.recommendedFiles.includes('operating-policy.md'));
  assert.ok(scan.recommendedFiles.includes('cookie-notice.md'));
  assert.ok(scan.requiredOperatorFields.includes('BUSINESS_REG_NO'));
  assert.ok(scan.requiredOperatorFields.includes('ECOMMERCE_REG_NO'));
});

test('4. [Cross-Verifier Positive + Negation-Aware Guard] Clean pruned DevMBTI docs with negative AdSense/OpenAI disclaimer pass', () => {
  const report = verifyLegalDocs(fx('project_devmbti_oauth'), fx('docs_devmbti_good'));
  assert.equal(
    report.passed,
    true,
    `Expected clean pruned docs (including negative disclaimers) to pass, got errors: ${JSON.stringify(report.errors)}`
  );
  assert.equal(report.pendingPlaceholders.length, 0);
});

test('5. [Over-Inclusion & Fake Data Guard] Rejects unused TossPayments/AdSense/operating-policy boilerplate and fake 홍길동/example.com', () => {
  const report = verifyLegalDocs(fx('project_devmbti_oauth'), fx('docs_devmbti_overincluded'));
  const codes = report.errors.map((e) => e.code);

  assert.equal(report.passed, false);
  assert.ok(codes.includes('OVERINCLUDED_UNUSED_BOILERPLATE'), `Expected OVERINCLUDED_UNUSED_BOILERPLATE, got: ${codes}`);
  assert.ok(codes.includes('FAKE_EXAMPLE_DATA'), `Expected FAKE_EXAMPLE_DATA, got: ${codes}`);
  assert.ok(
    report.errors.some((e) => e.file === 'operating-policy.md'),
    'Expected unnecessary operating-policy.md to be flagged'
  );
});

test('6. [Under-Disclosure & Placeholder Guard] Rejects SaaS docs missing OpenAI/GA4/TossPayments/operating-policy and unfilled placeholders', () => {
  const strictReport = verifyLegalDocs(fx('project_full_saas'), fx('docs_saas_missing'));
  const strictCodes = strictReport.errors.map((e) => e.code);

  assert.equal(strictReport.passed, false);
  assert.ok(strictCodes.includes('MISSING_REQUIRED_FILE'), `Expected MISSING_REQUIRED_FILE, got: ${strictCodes}`);
  assert.ok(strictCodes.includes('UNDECLARED_DETECTED_CAPABILITY'), `Expected UNDECLARED_DETECTED_CAPABILITY, got: ${strictCodes}`);
  assert.ok(strictCodes.includes('UNFILLED_PLACEHOLDER'), `Expected UNFILLED_PLACEHOLDER in strict mode, got: ${strictCodes}`);

  const draftReport = verifyLegalDocs(fx('project_full_saas'), fx('docs_saas_missing'), {
    allowPlaceholders: true,
  });
  assert.ok(!draftReport.errors.some((e) => e.code === 'UNFILLED_PLACEHOLDER'));
  assert.ok(draftReport.warnings.some((w) => w.code === 'UNFILLED_PLACEHOLDER'));
});

test('7. [v1.1 Monorepo + Self-Auth + Comment Stripping + AWS Seoul + Cloudflare] Accurate detection with zero comment/@next/third-parties false positives', () => {
  const scan = scanService(fx('project_monorepo_korea'));
  const includedIds = scan.includedModules.map((m) => m.id);
  const omittedIds = scan.omittedModules.map((m) => m.id);

  assert.equal(scan.packageJsonCount, 2, 'Must scan both root and apps/web/package.json');
  assert.ok(includedIds.includes('auth-and-account'), 'Must detect bcryptjs self-built auth in sub-package');
  assert.ok(includedIds.includes('file-and-location'), 'Must detect S3 in sub-package');
  assert.ok(includedIds.includes('overseas-transfer'), 'Must detect Cloudflare via wrangler.toml');

  // AWS Seoul (ap-northeast-2) must NOT add S3 to overseas-transfer
  const ovMod = scan.includedModules.find((m) => m.id === 'overseas-transfer');
  assert.ok(ovMod.vendors.some((v) => v.vendor.includes('Cloudflare')));
  assert.ok(!ovMod.vendors.some((v) => v.vendor.includes('S3')), 'AWS ap-northeast-2 S3 should stay domestic');

  // Channel.io detected under core-support
  const supMod = scan.includedModules.find((m) => m.id === 'core-support');
  assert.ok(supMod.vendors.some((v) => v.vendor.includes('Channel.io')));

  // Commented-out GA4, Stripe, OpenAI + YouTube-only @next/third-parties must NOT trigger false positives!
  assert.ok(omittedIds.includes('analytics-and-cookies'), 'YouTube-only @next/third-parties and commented GA4 must be omitted');
  assert.ok(omittedIds.includes('payment-and-refund'), 'Commented-out stripe must be omitted');
  assert.ok(omittedIds.includes('ai-processing'), 'Commented-out OpenAI must be omitted');
});

test('8. [v1.1 Comment Stripper] Preserves https:// URLs while stripping // and /* */ comments', () => {
  const sample = `
    // TODO: GA_MEASUREMENT_ID
    const url = 'https://github.com/login/oauth/authorize';
    /* STRIPE_SECRET_KEY */
  `;
  const stripped = stripComments(sample, '.ts', 'auth.ts');
  assert.ok(stripped.includes('https://github.com/login/oauth/authorize'));
  assert.ok(!stripped.includes('GA_MEASUREMENT_ID'));
  assert.ok(!stripped.includes('STRIPE_SECRET_KEY'));
});

test('9. [v1.1 Document-Scoped & Keyword Collision Guard] Fails when GitHub is only in support-center or Gemini is missing despite Google OAuth', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-legal-test9-'));
  const projDir = path.join(tmpRoot, 'proj');
  const docsDir = path.join(tmpRoot, 'docs');
  fs.mkdirSync(path.join(projDir, 'src'), { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });

  fs.writeFileSync(
    path.join(projDir, 'src', 'app.ts'),
    `export const g = 'https://accounts.google.com/o/oauth2/v2/auth';\nexport const ai = process.env.GEMINI_API_KEY;\n`
  );
  fs.writeFileSync(
    path.join(docsDir, 'privacy-policy.md'),
    `# 개인정보처리방침\n시행일: 2026-12-04\n수집 항목: Google 로그인\n처리 목적: 제공\n보유 기간: 탈퇴 시\n파기 절차: 영구 삭제\n안전성 확보 조치: HTTPS 암호화\n만 14세 미만 아동 미수집\n정보주체의 권리: 열람 삭제\n국외 이전: 미국 Google\n보호책임자: 김개발 (a@b.kr) KISA 118\n`
  );
  fs.writeFileSync(
    path.join(docsDir, 'terms-of-service.md'),
    `# 이용약관\n시행일: 2026-12-04\n## 목적\n약관의 변경, 이용자의 의무, 책임의 제한. AI 결과물은 참고용입니다.\n`
  );
  fs.writeFileSync(path.join(docsDir, 'support-center.md'), `# 고객센터\n문의: a@b.kr\n`);

  const report = verifyLegalDocs(projDir, docsDir);
  assert.equal(report.passed, false);
  assert.ok(
    report.errors.some((e) => e.code === 'UNDECLARED_DETECTED_CAPABILITY' && e.vendor === 'Google Gemini'),
    `Expected Google Gemini to fail even though Google OAuth is mentioned, got: ${JSON.stringify(report.errors)}`
  );
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('10. [v1.1 Manual Overrides] --include activates external payments and prevents over-inclusion false error', () => {
  const scan = scanService(fx('project_indie_static'), { include: ['payment-and-refund'] });
  assert.equal(scan.serviceTier, 'commercial');
  assert.ok(scan.includedModules.some((m) => m.id === 'payment-and-refund' && m.manualOverride === 'included'));
  assert.ok(scan.requiredOperatorFields.includes('BUSINESS_REG_NO'));

  // --exclude removes detected module
  const excludedScan = scanService(fx('project_devmbti_oauth'), { exclude: ['overseas-transfer'] });
  assert.ok(excludedScan.omittedModules.some((m) => m.id === 'overseas-transfer' && m.reason.includes('--exclude')));
});

test('11. [v1.1 Korean PIPA Mandatory Sections] Catches missing 안전성 확보 조치 and 만 14세 미만 아동', () => {
  const report = verifyLegalDocs(fx('project_full_saas'), fx('docs_saas_missing'), { allowPlaceholders: true });
  const missingSections = report.errors.filter((e) => e.code === 'MISSING_REQUIRED_SECTION').map((e) => e.section);

  assert.ok(missingSections.includes('security'), `Expected missing 'security' section, got: ${missingSections}`);
  assert.ok(missingSections.includes('children'), `Expected missing 'children' section, got: ${missingSections}`);
});

test('12. [v1.1 Revision Diff] compareLegalRevision summarizes added/deleted/changed policy files', () => {
  const diffMd = compareLegalRevision(fx('docs_devmbti_good'), fx('docs_devmbti_overincluded'));
  assert.ok(diffMd.includes('## 법적 문서 개정 비교'));
  assert.ok(diffMd.includes('[신규] operating-policy.md'));
  assert.ok(diffMd.includes('[개정] privacy-policy.md'));
  assert.ok(diffMd.includes('**이전**:') && diffMd.includes('**변경**:'));
});
