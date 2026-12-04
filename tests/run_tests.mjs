import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanService, formatScanMarkdown } from '../scripts/scan_service.mjs';
import { verifyLegalDocs } from '../scripts/verify_legal_docs.mjs';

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

test('4. [Cross-Verifier Positive] Properly pruned DevMBTI docs pass all checks with 0 errors', () => {
  const report = verifyLegalDocs(fx('project_devmbti_oauth'), fx('docs_devmbti_good'));
  assert.equal(
    report.passed,
    true,
    `Expected clean pruned docs to pass, got errors: ${JSON.stringify(report.errors)}`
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

  // Draft mode (--allow-placeholders) demotes UNFILLED_PLACEHOLDER from error to warning
  const draftReport = verifyLegalDocs(fx('project_full_saas'), fx('docs_saas_missing'), {
    allowPlaceholders: true,
  });
  assert.ok(!draftReport.errors.some((e) => e.code === 'UNFILLED_PLACEHOLDER'));
  assert.ok(draftReport.warnings.some((w) => w.code === 'UNFILLED_PLACEHOLDER'));
});
