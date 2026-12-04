#!/usr/bin/env node
/**
 * Zero-dependency codebase scanner for kr-launch-legal.
 * Evaluates a full superset of 10 Korean web-launch legal/policy modules against
 * production code (ignoring tests, mocks, docs, and real .env files), returning
 * included modules with file evidence and pruned/omitted modules.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  'out',
  'coverage',
  '.turbo',
  '.vercel',
  'tests',
  'test',
  '__tests__',
  '__mocks__',
  'fixtures',
  'docs',
  'storybook-static',
  'e2e',
]);

const IGNORED_FILE_REGEX =
  /(?:\.(?:test|spec|stories)\.[a-z0-9]+$|^readme\.md$|^changelog\.md$|^license$|^package-lock\.json$|^pnpm-lock\.yaml$|^yarn\.lock$|\.env$|\.env\.local$|\.env\.production$)/i;

const SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.html', '.py', '.prisma', '.toml']);

const VENDOR_RULES = [
  // Auth & Account
  {
    module: 'auth-and-account',
    vendor: 'GitHub OAuth',
    overseas: { name: 'GitHub', country: '미국' },
    pkgs: [],
    codeRegex: /(?:github\.com\/login\/oauth|GitHubProvider|provider:\s*['"]github['"]|GITHUB_CLIENT_ID|read:user)/i,
    docKeywords: ['GitHub', '깃허브'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Kakao Login',
    overseas: null,
    pkgs: [],
    codeRegex: /(?:kauth\.kakao\.com|KakaoProvider|KAKAO_CLIENT_ID|KAKAO_REST_API_KEY|Kakao\.Auth)/i,
    docKeywords: ['카카오', 'Kakao'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Naver Login',
    overseas: null,
    pkgs: [],
    codeRegex: /(?:nid\.naver\.com|NaverProvider|NAVER_CLIENT_ID)/i,
    docKeywords: ['네이버', 'Naver'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Google OAuth',
    overseas: { name: 'Google', country: '미국' },
    pkgs: [],
    codeRegex: /(?:accounts\.google\.com|GoogleProvider|GOOGLE_CLIENT_ID|signInWithPopup.*Google)/i,
    docKeywords: ['Google', '구글'],
  },
  {
    module: 'auth-and-account',
    vendor: 'NextAuth / Auth.js',
    overseas: null,
    pkgs: ['next-auth', '@auth/core', '@auth/nextjs'],
    codeRegex: /(?:from\s+['"]next-auth|NEXTAUTH_SECRET)/i,
    docKeywords: ['로그인', '인증', '회원'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Supabase Auth',
    overseas: { name: 'Supabase', country: '미국/싱가포르' },
    pkgs: ['@supabase/ssr', '@supabase/auth-helpers-nextjs'],
    codeRegex: /supabase\.auth\./i,
    docKeywords: ['Supabase'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Firebase Auth',
    overseas: { name: 'Google Firebase', country: '미국' },
    pkgs: [],
    codeRegex: /(?:firebase\/auth|getAuth\()/i,
    docKeywords: ['Firebase'],
  },
  {
    module: 'auth-and-account',
    vendor: 'Clerk',
    overseas: { name: 'Clerk', country: '미국' },
    pkgs: ['@clerk/nextjs', '@clerk/clerk-react'],
    codeRegex: /CLERK_SECRET_KEY/i,
    docKeywords: ['Clerk'],
  },

  // Payment & Refund
  {
    module: 'payment-and-refund',
    vendor: 'Toss Payments',
    overseas: null,
    pkgs: ['@tosspayments/payment-sdk', '@tosspayments/tosspayments-sdk', '@tosspayments/payment-widget-sdk'],
    codeRegex: /(?:tosspayments|TOSS_SECRET_KEY|TOSS_CLIENT_KEY|api\.tosspayments\.com)/i,
    docKeywords: ['토스페이먼츠', 'Toss Payments', 'TossPayments'],
  },
  {
    module: 'payment-and-refund',
    vendor: 'PortOne',
    overseas: null,
    pkgs: ['@portone/browser-sdk', '@portone/server-sdk', 'iamport'],
    codeRegex: /(?:portone|PORTONE_API_SECRET|IMP\.request_pay)/i,
    docKeywords: ['포트원', 'PortOne'],
  },
  {
    module: 'payment-and-refund',
    vendor: 'Stripe',
    overseas: { name: 'Stripe', country: '미국' },
    pkgs: ['stripe', '@stripe/stripe-js'],
    codeRegex: /(?:STRIPE_SECRET_KEY|stripe\.checkout\.sessions)/i,
    docKeywords: ['Stripe', '스트라이프'],
  },
  {
    module: 'payment-and-refund',
    vendor: 'Lemon Squeezy / Paddle',
    overseas: { name: 'Paddle / Lemon Squeezy', country: '미국/영국' },
    pkgs: ['@lemonsqueezy/lemonsqueezy.js', '@paddle/paddle-js', '@paddle/paddle-node-sdk'],
    codeRegex: /(?:LEMONSQUEEZY_API_KEY|PADDLE_API_KEY)/i,
    docKeywords: ['Paddle', 'Lemon Squeezy'],
  },

  // Analytics & Cookies
  {
    module: 'analytics-and-cookies',
    vendor: 'Google Analytics (GA4)',
    overseas: { name: 'Google Analytics', country: '미국' },
    pkgs: ['@next/third-parties', 'react-ga4'],
    codeRegex: /(?:googletagmanager\.com\/gtag|GA_MEASUREMENT_ID|gtag\(['"]config['"]|GoogleAnalytics)/i,
    docKeywords: ['Google Analytics', '구글 애널리틱스', 'GA4'],
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Google AdSense',
    overseas: { name: 'Google AdSense', country: '미국' },
    pkgs: [],
    codeRegex: /(?:pagead2\.googlesyndication\.com|adsbygoogle|ADSENSE_CLIENT_ID)/i,
    docKeywords: ['AdSense', '애드센스'],
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'PostHog',
    overseas: { name: 'PostHog', country: '미국/EU' },
    pkgs: ['posthog-js', 'posthog-node'],
    codeRegex: /POSTHOG_KEY/i,
    docKeywords: ['PostHog'],
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Sentry',
    overseas: { name: 'Sentry', country: '미국' },
    pkgs: ['@sentry/nextjs', '@sentry/react', '@sentry/node'],
    codeRegex: /SENTRY_DSN/i,
    docKeywords: ['Sentry'],
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Microsoft Clarity',
    overseas: { name: 'Microsoft Clarity', country: '미국' },
    pkgs: [],
    codeRegex: /clarity\.ms\/tag/i,
    docKeywords: ['Clarity'],
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Vercel Analytics',
    overseas: { name: 'Vercel', country: '미국' },
    pkgs: ['@vercel/analytics', '@vercel/speed-insights'],
    codeRegex: /@vercel\/analytics/i,
    docKeywords: ['Vercel Analytics', 'Vercel'],
  },

  // AI Processing
  {
    module: 'ai-processing',
    vendor: 'OpenAI',
    overseas: { name: 'OpenAI', country: '미국' },
    pkgs: ['openai', '@ai-sdk/openai'],
    codeRegex: /(?:OPENAI_API_KEY|new\s+OpenAI\(|api\.openai\.com)/i,
    docKeywords: ['OpenAI'],
  },
  {
    module: 'ai-processing',
    vendor: 'Google Gemini',
    overseas: { name: 'Google', country: '미국' },
    pkgs: ['@google/genai', '@google/generative-ai', '@ai-sdk/google'],
    codeRegex: /(?:GEMINI_API_KEY|GoogleGenerativeAI|GoogleGenAI)/i,
    docKeywords: ['Gemini', 'Google'],
  },
  {
    module: 'ai-processing',
    vendor: 'Anthropic Claude',
    overseas: { name: 'Anthropic', country: '미국' },
    pkgs: ['@anthropic-ai/sdk', '@ai-sdk/anthropic'],
    codeRegex: /(?:ANTHROPIC_API_KEY|new\s+Anthropic\()/i,
    docKeywords: ['Anthropic', 'Claude'],
  },

  // Overseas Infrastructure / Hosting / Mail / DB
  {
    module: 'overseas-transfer',
    vendor: 'Vercel',
    overseas: { name: 'Vercel', country: '미국' },
    pkgs: ['@vercel/kv', '@vercel/blob', '@vercel/postgres'],
    codeRegex: /(?:VERCEL_URL|vercel\.json)/i,
    docKeywords: ['Vercel'],
  },
  {
    module: 'overseas-transfer',
    vendor: 'Supabase',
    overseas: { name: 'Supabase', country: '미국/싱가포르' },
    pkgs: ['@supabase/supabase-js'],
    codeRegex: /SUPABASE_URL/i,
    docKeywords: ['Supabase'],
  },
  {
    module: 'overseas-transfer',
    vendor: 'Upstash Redis',
    overseas: { name: 'Upstash', country: '미국' },
    pkgs: ['@upstash/redis', '@upstash/ratelimit'],
    codeRegex: /UPSTASH_REDIS_REST_URL/i,
    docKeywords: ['Upstash'],
  },
  {
    module: 'overseas-transfer',
    vendor: 'Resend',
    overseas: { name: 'Resend', country: '미국' },
    pkgs: ['resend'],
    codeRegex: /RESEND_API_KEY/i,
    docKeywords: ['Resend'],
  },
  {
    module: 'overseas-transfer',
    vendor: 'Cloudflare',
    overseas: { name: 'Cloudflare', country: '미국' },
    pkgs: ['@cloudflare/workers-types'],
    codeRegex: /CLOUDFLARE_ACCOUNT_ID/i,
    docKeywords: ['Cloudflare'],
  },

  // UGC / Community Operating Policy
  {
    module: 'ugc-operating-policy',
    vendor: 'User-Generated Content (게시물/댓글/신고)',
    overseas: null,
    pkgs: [],
    codeRegex:
      /(?:model\s+(?:Post|Comment|Review|Report|CommunityPost)\s*\{|\/api\/(?:posts|comments|reviews|reports|community)\b|createComment|reportPost|submitReview)/i,
    docKeywords: ['운영정책', '게시물', '신고'],
  },

  // File upload / Location / Push
  {
    module: 'file-and-location',
    vendor: 'File Upload / Cloud Storage (S3/R2/Cloudinary)',
    overseas: { name: 'AWS S3 / Cloud Storage', country: '미국/한국' },
    pkgs: ['@aws-sdk/client-s3', 'cloudinary', 'uploadthing', 'multer'],
    codeRegex: /(?:PutObjectCommand|AWS_S3_BUCKET|CLOUDINARY_URL|UPLOADTHING_SECRET)/i,
    docKeywords: ['업로드', '파일', 'S3', 'Cloudinary'],
  },
  {
    module: 'file-and-location',
    vendor: 'Geolocation / Web Push',
    overseas: null,
    pkgs: ['web-push'],
    codeRegex: /(?:navigator\.geolocation\.|firebase\/messaging|VAPID_PUBLIC_KEY)/i,
    docKeywords: ['위치정보', '푸시'],
  },
];

const ALL_MODULES = [
  { id: 'core-privacy', title: '개인정보처리방침 (필수)', core: true },
  { id: 'core-terms', title: '서비스 이용약관 (필수)', core: true },
  { id: 'core-support', title: '고객센터 · 문의 안내 (필수)', core: true },
  { id: 'auth-and-account', title: '인증 · 수집항목 · 탈퇴', core: false },
  { id: 'payment-and-refund', title: '유료 결제 · 청약철회 · 사업자 푸터', core: false },
  { id: 'ugc-operating-policy', title: '커뮤니티 운영정책 (게시물/신고/제재)', core: false },
  { id: 'analytics-and-cookies', title: '분석 · 광고 · 쿠키 배너', core: false },
  { id: 'ai-processing', title: 'AI 입력 데이터 처리 · 면책 고지', core: false },
  { id: 'overseas-transfer', title: '개인정보 처리 위탁 · 국외 이전', core: false },
  { id: 'file-and-location', title: '파일 업로드 · 위치정보 · 푸시 알림', core: false },
];

function walkProductionFiles(rootDir) {
  const results = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(fullPath);
        continue;
      }
      if (IGNORED_FILE_REGEX.test(entry.name)) continue;

      const ext = path.extname(entry.name).toLowerCase();
      const isEnvExample = /^\.env(?:\.[a-z0-9_-]+)?\.example$/i.test(entry.name);
      const isSpecialConfig = entry.name === 'vercel.json' || entry.name === 'package.json';
      if (SOURCE_EXTS.has(ext) || isEnvExample || isSpecialConfig) {
        results.push({ fullPath, relPath, name: entry.name });
      }
    }
  }
  walk(rootDir);
  return results;
}

export function scanService(projectRoot) {
  const absRoot = path.resolve(projectRoot);
  const files = walkProductionFiles(absRoot);

  // Read production dependencies only (ignore devDependencies!)
  let prodDeps = new Set();
  let serviceNameGuess = path.basename(absRoot);
  const pkgFile = files.find((f) => f.relPath === 'package.json');
  if (pkgFile) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile.fullPath, 'utf8'));
      if (pkg.name) serviceNameGuess = pkg.name;
      if (pkg.dependencies && typeof pkg.dependencies === 'object') {
        prodDeps = new Set(Object.keys(pkg.dependencies));
      }
    } catch {
      // ignore malformed package.json
    }
  }

  const moduleFindings = new Map();
  for (const mod of ALL_MODULES) {
    moduleFindings.set(mod.id, {
      id: mod.id,
      title: mod.title,
      core: mod.core,
      vendors: new Map(), // vendor -> { vendor, overseas, docKeywords, evidence: Set }
    });
  }

  const recordFinding = (moduleId, rule, evidencePath) => {
    const mod = moduleFindings.get(moduleId);
    if (!mod) return;
    if (!mod.vendors.has(rule.vendor)) {
      mod.vendors.set(rule.vendor, {
        vendor: rule.vendor,
        overseas: rule.overseas,
        docKeywords: rule.docKeywords,
        evidence: new Set(),
      });
    }
    mod.vendors.get(rule.vendor).evidence.add(evidencePath);

    // Automatically cascade overseas vendors to overseas-transfer module
    if (rule.overseas && moduleId !== 'overseas-transfer') {
      const ov = moduleFindings.get('overseas-transfer');
      const ovKey = rule.overseas.name;
      if (!ov.vendors.has(ovKey)) {
        ov.vendors.set(ovKey, {
          vendor: `${ovKey} (${rule.overseas.country})`,
          overseas: rule.overseas,
          docKeywords: rule.docKeywords,
          evidence: new Set(),
        });
      }
      ov.vendors.get(ovKey).evidence.add(evidencePath);
    }
  };

  // 1. Check package.json dependencies
  for (const rule of VENDOR_RULES) {
    for (const dep of rule.pkgs) {
      if (prodDeps.has(dep)) {
        recordFinding(rule.module, rule, `package.json (${dep})`);
      }
    }
  }

  // 2. Check special file presence (vercel.json)
  if (files.some((f) => f.relPath === 'vercel.json')) {
    const vercelRule = VENDOR_RULES.find((r) => r.vendor === 'Vercel');
    if (vercelRule) recordFinding('overseas-transfer', vercelRule, 'vercel.json');
  }

  // 3. Scan source & .env.example files
  for (const file of files) {
    if (file.relPath === 'package.json') continue;
    let content;
    try {
      content = fs.readFileSync(file.fullPath, 'utf8');
    } catch {
      continue;
    }
    if (content.length > 500_000) continue; // skip huge generated bundles

    for (const rule of VENDOR_RULES) {
      if (rule.codeRegex && rule.codeRegex.test(content)) {
        recordFinding(rule.module, rule, file.relPath);
      }
    }
  }

  const includedModules = [];
  const omittedModules = [];

  for (const mod of moduleFindings.values()) {
    const vendorList = [...mod.vendors.values()].map((v) => ({
      vendor: v.vendor,
      overseas: v.overseas,
      docKeywords: v.docKeywords,
      evidence: [...v.evidence],
    }));

    if (mod.core || vendorList.length > 0) {
      includedModules.push({
        id: mod.id,
        title: mod.title,
        core: mod.core,
        vendors: vendorList,
      });
    } else {
      omittedModules.push({
        id: mod.id,
        title: mod.title,
        reason: '코드베이스에서 관련 SDK·라우트·설정 미감지',
      });
    }
  }

  const includedIds = new Set(includedModules.map((m) => m.id));
  const recommendedFiles = ['privacy-policy.md', 'terms-of-service.md', 'support-center.md'];
  if (includedIds.has('ugc-operating-policy')) recommendedFiles.push('operating-policy.md');
  if (includedIds.has('analytics-and-cookies')) recommendedFiles.push('cookie-notice.md');

  const requiredOperatorFields = ['SERVICE_NAME', 'OPERATOR_NAME', 'SUPPORT_EMAIL', 'EFFECTIVE_DATE'];
  if (includedIds.has('payment-and-refund')) {
    requiredOperatorFields.push(
      'BUSINESS_NAME',
      'CEO_NAME',
      'BUSINESS_REG_NO',
      'ECOMMERCE_REG_NO',
      'BUSINESS_ADDRESS',
      'SUPPORT_PHONE'
    );
  }

  return {
    projectRoot: absRoot,
    serviceNameGuess,
    scannedFileCount: files.length,
    serviceTier: includedIds.has('payment-and-refund') ? 'commercial' : 'free-or-indie',
    includedModules,
    omittedModules,
    recommendedFiles,
    requiredOperatorFields,
  };
}

export function formatScanMarkdown(scan) {
  const lines = [];
  lines.push(`# 서비스 법적 문서 분석 결과 (${scan.serviceNameGuess})`);
  lines.push('');
  lines.push(`- 스캔 파일 수: ${scan.scannedFileCount}개 (테스트·문서·실제 .env 제외)`);
  lines.push(`- 서비스 유형 추정: **${scan.serviceTier === 'commercial' ? '유료/상업 서비스' : '무료/개인 서비스'}**`);
  lines.push(`- 생성 권장 문서: ${scan.recommendedFiles.map((f) => `\`${f}\``).join(', ')}`);
  lines.push('');
  lines.push('## 자동 포함 모듈 (코드 근거 있음)');
  for (const mod of scan.includedModules) {
    if (mod.core) {
      lines.push(`- **${mod.title}** (\`${mod.id}\`): 기본 필수`);
    } else {
      const summary = mod.vendors.map((v) => `${v.vendor} [${v.evidence.slice(0, 2).join(', ')}]`).join('; ');
      lines.push(`- **${mod.title}** (\`${mod.id}\`): ${summary}`);
    }
  }
  lines.push('');
  lines.push('## 자동 제외 모듈 (코드 미감지 — 해당 기능을 외부에서 사용 중이면 수동 추가)');
  if (scan.omittedModules.length === 0) {
    lines.push('- 없음 (전체 모듈 포함)');
  } else {
    for (const mod of scan.omittedModules) {
      lines.push(`- ~~${mod.title}~~ (\`${mod.id}\`): ${mod.reason}`);
    }
  }
  lines.push('');
  lines.push(`## 운영자 입력 필요 항목: ${scan.requiredOperatorFields.map((f) => `\`{{${f}}}\``).join(', ')}`);
  return lines.join('\n');
}

// CLI entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const valueFlags = new Set(['--format']);
  const target = args.find((a, idx) => !a.startsWith('--') && !valueFlags.has(args[idx - 1]));
  if (!target || args.includes('--help') || args.includes('-h')) {
    console.error('Usage: node scripts/scan_service.mjs <project-root> [--format json|markdown]');
    process.exit(target ? 0 : 1);
  }
  const formatIdx = args.indexOf('--format');
  const format = formatIdx !== -1 ? args[formatIdx + 1] : 'json';
  const result = scanService(target);
  console.log(format === 'markdown' ? formatScanMarkdown(result) : JSON.stringify(result, null, 2));
}
