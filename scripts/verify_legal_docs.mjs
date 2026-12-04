#!/usr/bin/env node
/**
 * Zero-dependency cross-verifier for kr-launch-legal (v1.1).
 * Improvements over v1.0:
 * - Per-document scoping (privacy vendors must appear in privacy-policy.md, not stray FAQ text)
 * - Negation-aware over-inclusion guard ("애드센스를 사용하지 않습니다" is allowed!)
 * - Adds Korean PIPA mandatory checks: 안전성 확보 조치(제30조 1항 7호) & 만 14세 미만 아동(제22조의2)
 * - Checks overseas transfer destination country disclosure
 * - Supports --include / --exclude overrides and --diff-against <old-docs-dir> revision diffing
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
  { id: 'security', label: '안전성 확보 조치 (제30조)', regex: /(?:안전성\s*확보|암호화|접근\s*권한|접근\s*통제|HTTPS|SSL)/i },
  { id: 'children', label: '만 14세 미만 아동 (제22조의2)', regex: /(?:만\s*14세|14세\s*미만|아동의\s*개인정보|법정대리인)/ },
  { id: 'rights', label: '정보주체 권리', regex: /(?:정보주체의\s*권리|이용자의\s*권리|열람.*삭제)/ },
  { id: 'officer', label: '보호책임자/연락처', regex: /(?:보호책임자|개인정보\s*보호\s*담당|문의\s*이메일)/ },
  { id: 'remedy', label: '권익침해 구제방법', regex: /(?:개인정보분쟁조정위원회|1833-6972|118|권익침해\s*구제)/ },
  { id: 'effectiveDate', label: '시행일', regex: /시행일/ },
];

const TERMS_REQUIRED_SECTIONS = [
  { id: 'purpose', label: '목적', regex: /(?:^#+\s*.*목적|제\s*1\s*조.*목적|본\s*약관은)/m },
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

const NEGATIVE_DISCLAIMER_REGEX =
  /(?:사용하지\s*않|수집하지\s*않|제공하지\s*않|전송하지\s*않|적용하지\s*않|운영하지\s*않|포함하지\s*않|없습니다|해당\s*없음|미사용|미운영|제외합니다)/;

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
  const scan = scanService(projectRoot, {
    include: options.include || [],
    exclude: options.exclude || [],
  });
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

  // 3. Under-disclosure checks (document-scoped!)
  if (includedMap.has('payment-and-refund')) {
    if (!/(?:청약철회|환불)/.test(termsText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `유료 결제가 활성화되었으나 terms-of-service.md에 청약철회/환불 조항이 누락되었습니다.`,
        module: 'payment-and-refund',
        file: 'terms-of-service.md',
      });
    }
    if (!/(?:사업자등록번호|통신판매업)/.test(allDocsText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `유료 결제가 활성화되었으나 사업자 정보 고지 항목(사업자등록번호/통신판매업)이 누락되었습니다.`,
        module: 'payment-and-refund',
      });
    }
  }

  if (includedMap.has('analytics-and-cookies')) {
    if (!/쿠키/.test(privacyText) || !/(?:거부|차단)/.test(privacyText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `분석/쿠키 기능이 활성화되었으나 privacy-policy.md에 쿠키 수집 및 거부 방법이 누락되었습니다.`,
        module: 'analytics-and-cookies',
        file: 'privacy-policy.md',
      });
    }
  }

  if (includedMap.has('overseas-transfer')) {
    if (!/(?:국외\s*이전|해외\s*이전|처리\s*위탁)/.test(privacyText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `해외 인프라/SDK가 감지되었으나 privacy-policy.md에 국외 이전 또는 처리 위탁 안내가 누락되었습니다.`,
        module: 'overseas-transfer',
        file: 'privacy-policy.md',
      });
    } else if (!/(?:미국|싱가포르|일본|유럽|EU|영국|해외)/.test(privacyText)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `privacy-policy.md 국외 이전 안내에 이전 국가(예: 미국, 싱가포르 등) 명시가 누락되었습니다.`,
        module: 'overseas-transfer',
        file: 'privacy-policy.md',
      });
    }
  }

  if (includedMap.has('ai-processing')) {
    if (!/(?:AI|인공지능)/.test(`${privacyText}\n${termsText}`)) {
      errors.push({
        code: 'UNDECLARED_DETECTED_CAPABILITY',
        message: `AI SDK가 감지되었으나 privacy-policy.md 또는 terms-of-service.md에 AI 입력 데이터 처리/면책 안내가 누락되었습니다.`,
        module: 'ai-processing',
      });
    }
  }

  // Vendor-level mention check (scoped to privacy-policy.md for privacy vendors!)
  for (const mod of scan.includedModules) {
    if (mod.core && mod.vendors.length === 0) continue;
    for (const v of mod.vendors) {
      if (!v.docKeywords || v.docKeywords.length === 0) continue;
      const scopeText = v.targetDoc === 'privacy' ? privacyText : allDocsText;
      const scopeLabel = v.targetDoc === 'privacy' ? 'privacy-policy.md' : '생성된 정책 문서';
      const mentioned = v.docKeywords.some((kw) => scopeText.toLowerCase().includes(kw.toLowerCase()));
      if (!mentioned) {
        errors.push({
          code: 'UNDECLARED_DETECTED_CAPABILITY',
          message: `코드에서 감지된 "${v.vendor}"(근거: ${v.evidence[0]})가 ${scopeLabel}에 명시되지 않았습니다.`,
          module: mod.id,
          vendor: v.vendor,
        });
      }
    }
  }

  // 4. Over-inclusion check (negation-aware line-by-line!)
  for (const check of OVERINCLUDED_CHECKS) {
    if (omittedSet.has(check.omittedModule)) {
      for (const [fileName, content] of docMap.entries()) {
        const lines = content.replace(/\r\n/g, '\n').split('\n');
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          const m = line.match(check.regex);
          if (m && !NEGATIVE_DISCLAIMER_REGEX.test(line)) {
            errors.push({
              code: 'OVERINCLUDED_UNUSED_BOILERPLATE',
              message: `${fileName}(L${idx + 1})에 코드에서 사용하지 않는 ${check.label}("${m[0]}")이 남아 있습니다. 제거하거나 외부 도구라면 --include ${check.omittedModule}를 지정하세요.`,
              file: fileName,
              line: idx + 1,
              omittedModule: check.omittedModule,
            });
            break;
          }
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

/**
 * Compare previous legal docs directory against updated legal docs directory
 * to generate a concise revision notice summary (약관 개정 비교).
 */
export function compareLegalRevision(oldDocsDir, newDocsDir) {
  const listMd = (dir) => {
    const map = new Map();
    if (!fs.existsSync(dir)) return map;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.md')) {
        map.set(e.name, fs.readFileSync(path.join(dir, e.name), 'utf8').replace(/\r\n/g, '\n'));
      }
    }
    return map;
  };

  const oldMap = listMd(oldDocsDir);
  const newMap = listMd(newDocsDir);
  const allNames = [...new Set([...oldMap.keys(), ...newMap.keys()])].sort();

  const out = ['## 법적 문서 개정 비교'];
  let changedFiles = 0;

  for (const name of allNames) {
    const oldText = oldMap.get(name);
    const newText = newMap.get(name);
    if (oldText === newText) continue;
    changedFiles++;
    out.push('');
    if (!oldText) {
      out.push(`### [신규] ${name}`);
      continue;
    }
    if (!newText) {
      out.push(`### [삭제] ${name}`);
      continue;
    }
    out.push(`### [개정] ${name}`);
    const oldLines = new Set(oldText.split('\n').map((l) => l.trim()).filter(Boolean));
    const newLines = new Set(newText.split('\n').map((l) => l.trim()).filter(Boolean));
    const removed = [...oldLines].filter((l) => !newLines.has(l));
    const added = [...newLines].filter((l) => !oldLines.has(l));
    for (const r of removed.slice(0, 6)) out.push(`- **이전**: ${r}`);
    for (const a of added.slice(0, 6)) out.push(`- **변경**: ${a}`);
  }

  if (changedFiles === 0) out.push('\n변경된 문서가 없습니다.');
  return out.join('\n');
}

function parseListFlag(args, flagName) {
  const idx = args.indexOf(flagName);
  if (idx === -1 || !args[idx + 1]) return [];
  return args[idx + 1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// CLI entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const valueFlags = new Set(['--include', '--exclude', '--diff-against']);
  const positional = args.filter((a, idx) => !a.startsWith('--') && !valueFlags.has(args[idx - 1]));
  if (positional.length < 2 || args.includes('--help') || args.includes('-h')) {
    console.error(
      'Usage: node scripts/verify_legal_docs.mjs <project-root> <docs-dir> [--allow-placeholders] [--include m1,m2] [--exclude m1] [--diff-against old-docs-dir]'
    );
    process.exit(positional.length >= 2 ? 0 : 1);
  }
  const allowPlaceholders = args.includes('--allow-placeholders');
  const include = parseListFlag(args, '--include');
  const exclude = parseListFlag(args, '--exclude');
  const diffIdx = args.indexOf('--diff-against');
  const oldDocsDir = diffIdx !== -1 ? args[diffIdx + 1] : null;

  const result = verifyLegalDocs(positional[0], positional[1], {
    allowPlaceholders,
    include,
    exclude,
  });
  console.log(JSON.stringify(result, null, 2));
  if (oldDocsDir) {
    console.log('\n' + compareLegalRevision(oldDocsDir, positional[1]));
  }
  process.exit(result.passed ? 0 : 2);
}
