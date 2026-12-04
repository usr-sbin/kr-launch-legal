#!/usr/bin/env node
/**
 * Zero-dependency codebase scanner for kr-launch-legal (v1.1).
 * Features:
 * - Monorepo support (scans all production package.json files)
 * - Strips code comments before regex matching to prevent TODO/comment false positives
 * - Covers Korean ecosystem (Kakao/Naver/Apple/self-built auth, Toss/PortOne/KakaoPay,
 *   Channel.io, Solapi/Aligo SMS, AWS Seoul vs overseas regions, cookies, Mixpanel, Amplitude)
 * - Supports manual --include / --exclude module overrides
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
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Kakao Login',
    overseas: null,
    pkgs: [],
    codeRegex: /(?:kauth\.kakao\.com|KakaoProvider|KAKAO_CLIENT_ID|KAKAO_REST_API_KEY|Kakao\.Auth)/i,
    docKeywords: ['카카오', 'Kakao'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Naver Login',
    overseas: null,
    pkgs: [],
    codeRegex: /(?:nid\.naver\.com|NaverProvider|NAVER_CLIENT_ID)/i,
    docKeywords: ['네이버', 'Naver'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Google OAuth',
    overseas: { name: 'Google', country: '미국' },
    pkgs: [],
    codeRegex: /(?:accounts\.google\.com|GoogleProvider|GOOGLE_CLIENT_ID|signInWithPopup.*Google)/i,
    docKeywords: ['Google 로그인', '구글 로그인', 'Google OAuth', '구글 OAuth', 'Google 계정', '구글 계정'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Apple Login',
    overseas: { name: 'Apple', country: '미국' },
    pkgs: [],
    codeRegex: /(?:appleid\.apple\.com|AppleProvider|APPLE_CLIENT_ID)/i,
    docKeywords: ['Apple', '애플'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Email/Password Auth (자체 회원 인증)',
    overseas: null,
    pkgs: ['bcryptjs', 'bcrypt', 'argon2', 'passport-local'],
    codeRegex:
      /(?:model\s+User\s*\{[\s\S]{0,400}?(?:password|passwordHash)|\/api\/(?:auth\/)?(?:signup|register|login)\b|bcrypt\.hash\(|argon2\.hash\()/i,
    docKeywords: ['이메일', '비밀번호', '회원'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'NextAuth / Auth.js',
    overseas: null,
    pkgs: ['next-auth', '@auth/core', '@auth/nextjs'],
    codeRegex: /(?:from\s+['"]next-auth|NEXTAUTH_SECRET)/i,
    docKeywords: ['로그인', '인증', '회원'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Supabase Auth',
    overseas: { name: 'Supabase', country: '미국/싱가포르' },
    pkgs: ['@supabase/ssr', '@supabase/auth-helpers-nextjs'],
    codeRegex: /supabase\.auth\./i,
    docKeywords: ['Supabase'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Firebase Auth',
    overseas: { name: 'Google Firebase', country: '미국' },
    pkgs: [],
    codeRegex: /(?:firebase\/auth|getAuth\()/i,
    docKeywords: ['Firebase'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'Clerk',
    overseas: { name: 'Clerk', country: '미국' },
    pkgs: ['@clerk/nextjs', '@clerk/clerk-react'],
    codeRegex: /CLERK_SECRET_KEY/i,
    docKeywords: ['Clerk'],
    targetDoc: 'privacy',
  },
  {
    module: 'auth-and-account',
    vendor: 'SMS 본인인증 (Solapi / Aligo)',
    overseas: null,
    pkgs: ['solapi', 'coolsms-node-sdk'],
    codeRegex: /(?:SOLAPI_API_KEY|ALIGO_API_KEY|api\.solapi\.com|apis\.aligo\.in)/i,
    docKeywords: ['휴대폰', '휴대전화', 'Solapi', '솔라피', '알리고', 'Aligo'],
    targetDoc: 'privacy',
  },

  // Payment & Refund
  {
    module: 'payment-and-refund',
    vendor: 'Toss Payments',
    overseas: null,
    pkgs: ['@tosspayments/payment-sdk', '@tosspayments/tosspayments-sdk', '@tosspayments/payment-widget-sdk'],
    codeRegex: /(?:tosspayments|TOSS_SECRET_KEY|TOSS_CLIENT_KEY|api\.tosspayments\.com)/i,
    docKeywords: ['토스페이먼츠', 'Toss Payments', 'TossPayments'],
    targetDoc: 'any',
  },
  {
    module: 'payment-and-refund',
    vendor: 'PortOne',
    overseas: null,
    pkgs: ['@portone/browser-sdk', '@portone/server-sdk', 'iamport'],
    codeRegex: /(?:portone|PORTONE_API_SECRET|IMP\.request_pay)/i,
    docKeywords: ['포트원', 'PortOne'],
    targetDoc: 'any',
  },
  {
    module: 'payment-and-refund',
    vendor: 'KakaoPay / NaverPay',
    overseas: null,
    pkgs: [],
    codeRegex: /(?:kapi\.kakao\.com\/v1\/payment|open-api\.kakaopay\.com|KAKAOPAY_SECRET_KEY|NAVERPAY_CLIENT_ID)/i,
    docKeywords: ['카카오페이', 'KakaoPay', '네이버페이', 'NaverPay'],
    targetDoc: 'any',
  },
  {
    module: 'payment-and-refund',
    vendor: 'Stripe',
    overseas: { name: 'Stripe', country: '미국' },
    pkgs: ['stripe', '@stripe/stripe-js'],
    codeRegex: /(?:STRIPE_SECRET_KEY|stripe\.checkout\.sessions)/i,
    docKeywords: ['Stripe', '스트라이프'],
    targetDoc: 'any',
  },
  {
    module: 'payment-and-refund',
    vendor: 'Lemon Squeezy / Paddle',
    overseas: { name: 'Paddle / Lemon Squeezy', country: '미국/영국' },
    pkgs: ['@lemonsqueezy/lemonsqueezy.js', '@paddle/paddle-js', '@paddle/paddle-node-sdk'],
    codeRegex: /(?:LEMONSQUEEZY_API_KEY|PADDLE_API_KEY)/i,
    docKeywords: ['Paddle', 'Lemon Squeezy'],
    targetDoc: 'any',
  },

  // Analytics & Cookies
  {
    module: 'analytics-and-cookies',
    vendor: 'Google Analytics (GA4)',
    overseas: { name: 'Google Analytics', country: '미국' },
    pkgs: ['react-ga4'],
    codeRegex: /(?:googletagmanager\.com\/gtag|GA_MEASUREMENT_ID|gtag\(['"]config['"]|<GoogleAnalytics\b)/i,
    docKeywords: ['Google Analytics', '구글 애널리틱스', 'GA4'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Google AdSense',
    overseas: { name: 'Google AdSense', country: '미국' },
    pkgs: [],
    codeRegex: /(?:pagead2\.googlesyndication\.com|adsbygoogle|ADSENSE_CLIENT_ID)/i,
    docKeywords: ['AdSense', '애드센스'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'PostHog',
    overseas: { name: 'PostHog', country: '미국/EU' },
    pkgs: ['posthog-js', 'posthog-node'],
    codeRegex: /POSTHOG_KEY/i,
    docKeywords: ['PostHog'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Mixpanel',
    overseas: { name: 'Mixpanel', country: '미국' },
    pkgs: ['mixpanel-browser', 'mixpanel'],
    codeRegex: /MIXPANEL_TOKEN/i,
    docKeywords: ['Mixpanel', '믹스패널'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Amplitude',
    overseas: { name: 'Amplitude', country: '미국' },
    pkgs: ['@amplitude/analytics-browser', '@amplitude/analytics-node'],
    codeRegex: /AMPLITUDE_API_KEY/i,
    docKeywords: ['Amplitude', '앰플리튜드'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Sentry',
    overseas: { name: 'Sentry', country: '미국' },
    pkgs: ['@sentry/nextjs', '@sentry/react', '@sentry/node'],
    codeRegex: /SENTRY_DSN/i,
    docKeywords: ['Sentry'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Microsoft Clarity',
    overseas: { name: 'Microsoft Clarity', country: '미국' },
    pkgs: [],
    codeRegex: /clarity\.ms\/tag/i,
    docKeywords: ['Clarity'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Vercel Analytics',
    overseas: { name: 'Vercel', country: '미국' },
    pkgs: ['@vercel/analytics', '@vercel/speed-insights'],
    codeRegex: /@vercel\/analytics/i,
    docKeywords: ['Vercel Analytics', 'Vercel'],
    targetDoc: 'privacy',
  },
  {
    module: 'analytics-and-cookies',
    vendor: 'Cookie Storage (쿠키 직접 사용)',
    overseas: null,
    pkgs: ['js-cookie', 'cookie-parser'],
    codeRegex: /(?:document\.cookie\s*=|res\.cookie\(|cookies\(\)\.set\(|['"]Set-Cookie['"])/i,
    docKeywords: ['쿠키'],
    targetDoc: 'privacy',
  },

  // AI Processing
  {
    module: 'ai-processing',
    vendor: 'OpenAI',
    overseas: { name: 'OpenAI', country: '미국' },
    pkgs: ['openai', '@ai-sdk/openai'],
    codeRegex: /(?:OPENAI_API_KEY|new\s+OpenAI\(|api\.openai\.com)/i,
    docKeywords: ['OpenAI'],
    targetDoc: 'any',
  },
  {
    module: 'ai-processing',
    vendor: 'Google Gemini',
    overseas: { name: 'Google', country: '미국' },
    pkgs: ['@google/genai', '@google/generative-ai', '@ai-sdk/google'],
    codeRegex: /(?:GEMINI_API_KEY|GoogleGenerativeAI|GoogleGenAI)/i,
    docKeywords: ['Gemini', '제미나이'],
    targetDoc: 'any',
  },
  {
    module: 'ai-processing',
    vendor: 'Anthropic Claude',
    overseas: { name: 'Anthropic', country: '미국' },
    pkgs: ['@anthropic-ai/sdk', '@ai-sdk/anthropic'],
    codeRegex: /(?:ANTHROPIC_API_KEY|new\s+Anthropic\()/i,
    docKeywords: ['Anthropic', 'Claude'],
    targetDoc: 'any',
  },

  // Overseas Infrastructure / Hosting / Mail / DB
  {
    module: 'overseas-transfer',
    vendor: 'Vercel',
    overseas: { name: 'Vercel', country: '미국' },
    pkgs: ['@vercel/kv', '@vercel/blob', '@vercel/postgres'],
    codeRegex: /VERCEL_URL/i,
    docKeywords: ['Vercel'],
    targetDoc: 'privacy',
  },
  {
    module: 'overseas-transfer',
    vendor: 'Supabase',
    overseas: { name: 'Supabase', country: '미국/싱가포르' },
    pkgs: ['@supabase/supabase-js'],
    codeRegex: /SUPABASE_URL/i,
    docKeywords: ['Supabase'],
    targetDoc: 'privacy',
  },
  {
    module: 'overseas-transfer',
    vendor: 'Upstash Redis',
    overseas: { name: 'Upstash', country: '미국' },
    pkgs: ['@upstash/redis', '@upstash/ratelimit'],
    codeRegex: /UPSTASH_REDIS_REST_URL/i,
    docKeywords: ['Upstash'],
    targetDoc: 'privacy',
  },
  {
    module: 'overseas-transfer',
    vendor: 'Resend',
    overseas: { name: 'Resend', country: '미국' },
    pkgs: ['resend'],
    codeRegex: /RESEND_API_KEY/i,
    docKeywords: ['Resend'],
    targetDoc: 'privacy',
  },
  {
    module: 'overseas-transfer',
    vendor: 'Cloudflare',
    overseas: { name: 'Cloudflare', country: '미국' },
    pkgs: [],
    codeRegex: /CLOUDFLARE_ACCOUNT_ID/i,
    docKeywords: ['Cloudflare'],
    targetDoc: 'privacy',
  },
  {
    module: 'overseas-transfer',
    vendor: 'MongoDB Atlas / Neon',
    overseas: { name: 'MongoDB Atlas / Neon', country: '미국' },
    pkgs: ['@neondatabase/serverless'],
    codeRegex: /(?:mongodb\+srv:\/\/|neon\.tech)/i,
    docKeywords: ['MongoDB', 'Neon'],
    targetDoc: 'privacy',
  },

  // Support / Domestic Entrustment
  {
    module: 'core-support',
    vendor: 'Channel.io (채널톡 고객상담 위탁)',
    overseas: null,
    pkgs: ['@channel.io/channel-web-sdk-loader'],
    codeRegex: /(?:ChannelIO\(|channel\.io\/plugin|CHANNEL_PLUGIN_KEY)/i,
    docKeywords: ['채널톡', 'Channel.io', '채널코퍼레이션'],
    targetDoc: 'any',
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
    targetDoc: 'any',
  },

  // File upload / Location / Push
  {
    module: 'file-and-location',
    vendor: 'File Upload / Cloud Storage (S3/R2/Cloudinary)',
    overseas: { name: 'Cloud Storage (S3/Cloudinary)', country: '미국/한국' },
    pkgs: ['@aws-sdk/client-s3', 'cloudinary', 'uploadthing', 'multer'],
    codeRegex: /(?:PutObjectCommand|AWS_S3_BUCKET|CLOUDINARY_URL|UPLOADTHING_SECRET)/i,
    docKeywords: ['업로드', '파일', 'S3', 'Cloudinary'],
    targetDoc: 'privacy',
  },
  {
    module: 'file-and-location',
    vendor: 'Geolocation / Web Push',
    overseas: null,
    pkgs: ['web-push'],
    codeRegex: /(?:navigator\.geolocation\.|firebase\/messaging|VAPID_PUBLIC_KEY)/i,
    docKeywords: ['위치정보', '푸시'],
    targetDoc: 'privacy',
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

/**
 * Strip comments from source code so TODOs or commented-out SDK lines do not trigger false positives.
 */
export function stripComments(content, ext, fileName) {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (ext === '.py' || ext === '.toml' || /^\.env/i.test(fileName)) {
    return normalized.replace(/^\s*#.*$/gm, '');
  }
  if (ext === '.html') {
    return normalized.replace(/<!--[\s\S]*?-->/g, '');
  }
  // JS/TS/Prisma/Vue/Svelte: strip /* ... */ and // comments (preserving http:// and https://)
  return normalized
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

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
      const isSpecialConfig =
        entry.name === 'vercel.json' ||
        entry.name === 'package.json' ||
        entry.name === 'wrangler.toml' ||
        entry.name === 'wrangler.jsonc' ||
        entry.name === 'wrangler.json';

      if (SOURCE_EXTS.has(ext) || isEnvExample || isSpecialConfig) {
        results.push({ fullPath, relPath, name: entry.name, ext });
      }
    }
  }
  walk(rootDir);
  return results;
}

export function scanService(projectRoot, options = {}) {
  const absRoot = path.resolve(projectRoot);
  const manualInclude = new Set(options.include || []);
  const manualExclude = new Set(options.exclude || []);
  const files = walkProductionFiles(absRoot);

  // Monorepo support: inspect ALL production package.json files (dependencies only)
  const pkgFiles = files.filter((f) => f.name === 'package.json');
  let serviceNameGuess = path.basename(absRoot);
  const depEvidence = new Map(); // depName -> Set(relPath)

  for (const pkgFile of pkgFiles) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile.fullPath, 'utf8'));
      if (pkgFile.relPath === 'package.json' && pkg.name) serviceNameGuess = pkg.name;
      if (pkg.dependencies && typeof pkg.dependencies === 'object') {
        for (const dep of Object.keys(pkg.dependencies)) {
          if (!depEvidence.has(dep)) depEvidence.set(dep, new Set());
          depEvidence.get(dep).add(`${pkgFile.relPath} (${dep})`);
        }
      }
    } catch {
      // ignore malformed package.json
    }
  }

  // Detect if AWS Seoul region (ap-northeast-2) is explicitly configured
  let usesAwsSeoulOnly = false;
  const sourceContents = [];
  for (const file of files) {
    if (file.name === 'package.json') continue;
    let raw;
    try {
      raw = fs.readFileSync(file.fullPath, 'utf8');
    } catch {
      continue;
    }
    if (raw.length > 500_000) continue;
    const stripped = stripComments(raw, file.ext, file.name);
    if (/ap-northeast-2/i.test(stripped)) usesAwsSeoulOnly = true;
    sourceContents.push({ file, stripped });
  }

  const moduleFindings = new Map();
  for (const mod of ALL_MODULES) {
    moduleFindings.set(mod.id, {
      id: mod.id,
      title: mod.title,
      core: mod.core,
      vendors: new Map(),
    });
  }

  const recordFinding = (moduleId, rule, evidencePath) => {
    const mod = moduleFindings.get(moduleId);
    if (!mod) return;

    // AWS S3 in ap-northeast-2 is domestic entrustment, not overseas transfer
    const effectiveOverseas =
      rule.vendor.includes('S3') && usesAwsSeoulOnly ? null : rule.overseas;

    if (!mod.vendors.has(rule.vendor)) {
      mod.vendors.set(rule.vendor, {
        vendor: rule.vendor,
        overseas: effectiveOverseas,
        docKeywords: rule.docKeywords,
        targetDoc: rule.targetDoc || 'any',
        evidence: new Set(),
      });
    }
    mod.vendors.get(rule.vendor).evidence.add(evidencePath);

    if (effectiveOverseas && moduleId !== 'overseas-transfer') {
      const ov = moduleFindings.get('overseas-transfer');
      const ovKey = effectiveOverseas.name;
      if (!ov.vendors.has(ovKey)) {
        ov.vendors.set(ovKey, {
          vendor: `${ovKey} (${effectiveOverseas.country})`,
          overseas: effectiveOverseas,
          docKeywords: rule.docKeywords,
          targetDoc: 'privacy',
          evidence: new Set(),
        });
      }
      ov.vendors.get(ovKey).evidence.add(evidencePath);
    }
  };

  // 1. Check all package.json dependencies
  for (const rule of VENDOR_RULES) {
    for (const dep of rule.pkgs) {
      if (depEvidence.has(dep)) {
        for (const ev of depEvidence.get(dep)) {
          recordFinding(rule.module, rule, ev);
        }
      }
    }
  }

  // 2. Check hosting config files (vercel.json, wrangler.toml/jsonc)
  for (const file of files) {
    if (file.name === 'vercel.json') {
      const vercelRule = VENDOR_RULES.find((r) => r.vendor === 'Vercel');
      if (vercelRule) recordFinding('overseas-transfer', vercelRule, file.relPath);
    }
    if (file.name === 'wrangler.toml' || file.name === 'wrangler.jsonc' || file.name === 'wrangler.json') {
      const cfRule = VENDOR_RULES.find((r) => r.vendor === 'Cloudflare');
      if (cfRule) recordFinding('overseas-transfer', cfRule, file.relPath);
    }
  }

  // 3. Scan comment-stripped source & .env.example files
  for (const { file, stripped } of sourceContents) {
    for (const rule of VENDOR_RULES) {
      if (rule.codeRegex && rule.codeRegex.test(stripped)) {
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
      targetDoc: v.targetDoc,
      evidence: [...v.evidence],
    }));

    const isExcludedManually = !mod.core && manualExclude.has(mod.id);
    const isIncludedManually = !mod.core && manualInclude.has(mod.id);

    if (!isExcludedManually && (mod.core || vendorList.length > 0 || isIncludedManually)) {
      includedModules.push({
        id: mod.id,
        title: mod.title,
        core: mod.core,
        manualOverride: isIncludedManually && vendorList.length === 0 ? 'included' : undefined,
        vendors: vendorList,
      });
    } else {
      omittedModules.push({
        id: mod.id,
        title: mod.title,
        reason: isExcludedManually
          ? '사용자 수동 제외(--exclude)'
          : '코드베이스에서 관련 SDK·라우트·설정 미감지',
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
    packageJsonCount: pkgFiles.length,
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
  lines.push(`- 스캔 파일 수: ${scan.scannedFileCount}개 (package.json ${scan.packageJsonCount}개 포함, 테스트·문서·주석·실제 .env 제외)`);
  lines.push(`- 서비스 유형 추정: **${scan.serviceTier === 'commercial' ? '유료/상업 서비스' : '무료/개인 서비스'}**`);
  lines.push(`- 생성 권장 문서: ${scan.recommendedFiles.map((f) => `\`${f}\``).join(', ')}`);
  lines.push('');
  lines.push('## 자동 포함 모듈');
  for (const mod of scan.includedModules) {
    if (mod.core && mod.vendors.length === 0) {
      lines.push(`- **${mod.title}** (\`${mod.id}\`): 기본 필수`);
    } else if (mod.manualOverride === 'included') {
      lines.push(`- **${mod.title}** (\`${mod.id}\`): 사용자 수동 포함(--include)`);
    } else {
      const summary = mod.vendors.map((v) => `${v.vendor} [${v.evidence.slice(0, 2).join(', ')}]`).join('; ');
      lines.push(`- **${mod.title}** (\`${mod.id}\`): ${summary}`);
    }
  }
  lines.push('');
  lines.push('## 자동 제외 모듈 (코드 미감지 — 외부 도구 사용 시 `--include`로 추가)');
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
  const valueFlags = new Set(['--format', '--include', '--exclude']);
  const target = args.find((a, idx) => !a.startsWith('--') && !valueFlags.has(args[idx - 1]));
  if (!target || args.includes('--help') || args.includes('-h')) {
    console.error(
      'Usage: node scripts/scan_service.mjs <project-root> [--format json|markdown] [--include mod1,mod2] [--exclude mod1]'
    );
    process.exit(target ? 0 : 1);
  }
  const formatIdx = args.indexOf('--format');
  const format = formatIdx !== -1 ? args[formatIdx + 1] : 'json';
  const include = parseListFlag(args, '--include');
  const exclude = parseListFlag(args, '--exclude');

  const result = scanService(target, { include, exclude });
  console.log(format === 'markdown' ? formatScanMarkdown(result) : JSON.stringify(result, null, 2));
}
