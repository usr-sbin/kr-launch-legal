#!/usr/bin/env node
/**
 * Zero-dependency cross-verifier for kr-launch-legal.
 * Compares codebase scan truth against generated Korean launch documents to catch:
 * 1. Missing required files or Korean legal sections (개인정보보호법 제30조).
 * 2. Under-disclosure: SDK/capability detected in code but missing from docs.
 * 3. Over-inclusion: unused boilerplate (payments, AdSense, UGC, AI) left in docs.
 * 4. Fake fabricated operator info (홍길동, 123-45-67890, example.com) & unfilled placeholders.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanService } from './scan_service.mjs';

const PRIVACY_REQUIRED_SECTIONS = [
  { id: 'collection', label: '수집 항목', regex: /(?:수집하는\s*개인정보|수집\s*항목|수집\s*범위)/ },
  { id: 'purpose', label: '처리 목적', regex: /(?:처리\s*목적|이용\s*목적)/ },
  { id: 'retention', label: '보유 및 이용 기간', regex: /(?:보유\s*및\s*이용\s*기간|보유\s*기간|보관\s*기간)/ },
  { id: 'destruction', label: '파기 절차 및 방법', regex: /(?:파기\s*절차|파기\s*방법|지체\s*없이\s*파기)/ },
  { id: 'rights', label: '정보주체 권리', regex: /(?:정보주체의\s*권리|이용자의\s*권리|열람.*삭제)/ },
  { id: 'officer', label: '보호책임자/연락처', regex: /(?:보호책임자|개인정보\s*보호\s*담당|문의\s*이메일)/ },
  { id: 'remedy', label: '권익침해 구제방법', regex: /(?:개인정보분쟁조정위원회|1833-6972|118|권익침해\s*구제)/ },
  { id: 'effectiveDate', label: '시행일', regex: /시행일/ },
];

const TERMS_REQUIRED_SECTIONS = [
  { id: 'purpose', label: '목적', regex: /목적/ },
  { id: 'changes', label: '약관 변경', regex: /(?:약관의?\s*효력|약관의?\s*변경)/ },
  { id: 'obligations', label: '이용자 의무', regex: /(?:이용자의?\s*의무|금지\s*행위)/ },
  { id: 'liability', label: '책임 제한/면책', regex: /(?:책임의?\s*제한|면책)/ },
  { id: 'effectiveDate', label: '시행일', regex: /시행일/ },
];

const FAKE_DATA_PATTERNS = [
  { label: '가짜 성명(홍길동/김철수/아무개)', regex: /(?:홍길동|김철수|김영희|아무개)/g },
  { label: '가짜 사업자번호', regex: /(?:123-45-67890|000-00-00000|111-11-11111)/g },
  { label: '가짜 예시 도메인/이메일', regex: /(?:example\.com|test@test\.com|your-?email@)/gi },
  { label: '가짜 샘플 주소', regex: /(?:테헤란로\s*123|서울특별시\s*강남구\s*테헤란로\s*000)/g },
];

const OVERINCLUDED_CHECKS = [
  {
    omittedModule: 'payment-and-refund',
    label: '미사용 결제·환불·통신판매 조항',
    regex: /(?:통신판매업\s*신고번호|청약철회|토스페이먼츠|Toss\s*Payments|포트원|PortOne|Stripe)/i,
  },
  {
    omittedModule: 'analytics-and-cookies',
    label: '미사용 광고·분석 쿠키 조항',
    regex: /(?:애드센스|AdSense|Google\s*Analytics|GA4|맞춤형\s*광고|행태정보)/i,
  },
  {
    omittedModule: 'ai-processing',
    label: '미사용 AI 데이터 처리 조항',
    regex: /(?:OpenAI|Anthropic|ChatGPT\s*API|생성형\s*AI\s*입력\s*데이터)/i,
  },
];

export function verifyLegalDocs(projectRoot, docsDir, options = {}) {
  const allowPlaceholders = Boolean(options.allowPlaceholders);
  const scan = scanService(projectRoot);
  const absDocs = path.resolve(docsDir);

  const errors = [];
  const warnings = [];

  if (!fs.existsSync(absDocs)) {
    return {
      passed: false,
      scanSummary: {
        serviceTier: scan.serviceTier,
        includedModules: scan.includedModules.map((m) => m.id),
        omittedModules: scan.omittedModules.map((m) => m.id),
      },
      pendingPlaceholders: [],
      errors: [{ code: 'MISSING_DOCS_DIR', message: `문서 디렉터리가 존재하지 않습니다: ${absDocs}` }],
      warnings: [],
    };
  }

  const readIfExists = (name) => {
    const p = path.join(absDocs, name);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  };

  const docMap = new Map();
  for (const entry of fs.readdirSync(absDocs, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      docMap.set(entry.name, fs.readFileSync(path.join(absDocs, entry.name), 'utf8'));
    }
  }

  const includedMap = new Map(scan.includedModules.map((m) => [m.id, m]));
  const omittedSet = new Set(scan.omittedModules.map((m) => m.id));

  // 1. Required files check
  for (const reqFile of scan.recommendedFiles) {
    if (!docMap.has(reqFile)) {
      // cookie-notice.md can be satisfied inside privacy-policy.md if cookies section exists
      if (reqFile === 'cookie-notice.md' && docMap.has('privacy-policy.md') && /쿠키/.test(docMap.get('privacy-policy.md'))) {
        continue;
      }
      errors.push({
        code: 'MISSING_REQUIRED_FILE',
        message: `필수 문서가 생성되지 않았습니다: ${reqFile}`,
        file: reqFile,
      });
    }
  }

  // Pruned file check: operating-policy.md should not exist if ugc-operating-policy is omitted
  if (omittedSet.has('ugc-operating-policy') && docMap.has('operating-policy.md')) {
    errors.push({
      code: 'OVERINCLUDED_UNUSED_BOILERPLATE',
      message: `코드에서 커뮤니티/UGC 기능이 감지되지 않았는데 operating-policy.md가 생성되었습니다. 불필요한 운영정책 파일은 제외하세요.`,
      file: 'operating-policy.md',
    });
  }

  const privacyText = readIfExists('privacy-policy.md') || '';
  const termsText = readIfExists('terms-of-service.md') || '';
  const allDocsText = [...docMap.values()].join('\n\n');

  // 2. Mandatory Korean legal sections
  if (privacyText) {
    for (const sec of PRIVACY_REQUIRED_SECTIONS) {
      if (!sec.regex.test(privacyText)) {
        errors.push({
          code: 'MISSING_REQUIRED_SECTION',
          message: `privacy-policy.md에 개인정보보호법 필수 항목("${sec.label}")이 누락되었습니다.`,
          file: 'privacy-policy.md',
          section: sec.id,
        });
      }
    }
  }

  if (termsText) {
    for (const sec of TERMS_REQUIRED_SECTIONS) {
      if (!sec.regex.test(termsText)) {
        errors.push({
          code: 'MISSING_REQUIRED_SECTION',
          message: `terms-of-service.md에 필수 항목("${sec.label}")이 누락되었습니다.`,
          file: 'terms-of-service.md',
          section: sec.id,
        });
      }
    }
  }

  // 3. Under-disclosure check: code detected capability MUST appear in docs
  if (includedMap.has('payment-and-refund')) {
    if (!/(?:청약철회|환불)/.test(allDocsText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `코드에서 결제 SDK가 감지되었으나 청약철회/환불 조항이 문서에 누락되었습니다.`,
        module: 'payment-and-refund',
      });
    }
    if (!/(?:사업자등록번호|통신판매업)/.test(allDocsText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `유료 결제가 감지되었으나 사업자 정보 고지 항목(사업자등록번호/통신판매업)이 누락되었습니다.`,
        module: 'payment-and-refund',
      });
    }
  }

  if (includedMap.has('analytics-and-cookies')) {
    if (!/쿠키/.test(privacyText) || !/(?:거부|차단)/.test(privacyText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `코드에서 분석/쿠키 도구가 감지되었으나 privacy-policy.md에 쿠키 수집 및 거부 방법이 누락되었습니다.`,
        module: 'analytics-and-cookies',
      });
    }
  }

  if (includedMap.has('overseas-transfer')) {
    if (!/(?:국외\s*이전|해외\s*이전|처리\s*위탁)/.test(privacyText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `해외 인프라/SDK가 감지되었으나 privacy-policy.md에 국외 이전 또는 처리 위탁 안내가 누락되었습니다.`,
        module: 'overseas-transfer',
      });
    }
  }

  if (includedMap.has('ai-processing')) {
    if (!/(?:AI|인공지능)/.test(allDocsText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `AI SDK가 감지되었으나 AI 입력 데이터 처리/면책 안내가 누락되었습니다.`,
        module: 'ai-processing',
      });
    }
  }

  // Vendor-level mention check across conditional modules
  for (const mod of scan.includedModules) {
    if (mod.core) continue;
    for (const v of mod.vendors) {
      if (!v.docKeywords || v.docKeywords.length === 0) continue;
      const mentioned = v.docKeywords.some((kw) => allDocsText.toLowerCase().includes(kw.toLowerCase()));
      if (!mentioned) {
        errors.push({
          code: 'UNDECLARED_DETECTED_CAPABILITY',
          message: `코드에서 감지된 "${v.vendor}"(근거: ${v.evidence[0]})가 생성된 정책 문서 어디에도 명시되지 않았습니다.`,
          module: mod.id,
          vendor: v.vendor,
        });
      }
    }
  }

  // 4. Over-inclusion check: unused module boilerplate MUST NOT remain
  for (const check of OVERINCLUDED_CHECKS) {
    if (omittedSet.has(check.omittedModule)) {
      for (const [fileName, content] of docMap.entries()) {
        const m = content.match(check.regex);
        if (m) {
          errors.push({
            code: 'OVERINCLUDED_UNUSED_BOILERPLATE',
            message: `${fileName}에 코드에서 사용하지 않는 ${check.label}("${m[0]}")이 남아 있습니다. 해당 조항을 제거하세요.`,
            file: fileName,
            omittedModule: check.omittedModule,
          });
        }
      }
    }
  }

  // 5. Fake fabricated operator info & unfilled placeholders
  for (const [fileName, content] of docMap.entries()) {
    for (const fake of FAKE_DATA_PATTERNS) {
      const matches = [...content.matchAll(fake.regex)];
      if (matches.length > 0) {
        errors.push({
          code: 'FAKE_EXAMPLE_DATA',
          message: `${fileName}에 가짜 샘플 데이터(${fake.label}: "${matches[0][0]}")가 들어 있습니다. 실제 정보나 {{PLACEHOLDER}}로 교체하세요.`,
          file: fileName,
        });
      }
    }
  }

  const pendingPlaceholders = [...new Set(allDocsText.match(/\{\{[A-Z0-9_]+\}\}/g) || [])];
  if (pendingPlaceholders.length > 0) {
    const item = {
      code: 'UNFILLED_PLACEHOLDER',
      message: `배포 전 채워야 할 미입력 항목이 ${pendingPlaceholders.length}개 남아 있습니다: ${pendingPlaceholders.join(', ')}`,
      placeholders: pendingPlaceholders,
    };
    if (allowPlaceholders) {
      warnings.push(item);
    } else {
      errors.push(item);
    }
  }

  return {
    passed: errors.length === 0,
    scanSummary: {
      serviceTier: scan.serviceTier,
      includedModules: scan.includedModules.map((m) => m.id),
      omittedModules: scan.omittedModules.map((m) => m.id),
    },
    pendingPlaceholders,
    errors,
    warnings,
  };
}

// CLI entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const positional = args.filter((a) => !a.startsWith('--'));
  if (positional.length < 2 || args.includes('--help') || args.includes('-h')) {
    console.error('Usage: node scripts/verify_legal_docs.mjs <project-root> <docs-dir> [--allow-placeholders]');
    process.exit(positional.length >= 2 ? 0 : 1);
  }
  const allowPlaceholders = args.includes('--allow-placeholders');
  const result = verifyLegalDocs(positional[0], positional[1], { allowPlaceholders });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 2);
}
