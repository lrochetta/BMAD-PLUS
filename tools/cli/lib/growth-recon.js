'use strict';

const { URL } = require('node:url');
const { fetchUrl, dnsResolve } = require('./growth-http');

/**
 * Original MarTech & stack fingerprint rules (~50 patterns across 8 groups).
 * Note: Ad pixels & indirect tags carry `provenance: 'inferred'` for capability inference,
 * while direct header / script presence carries `provenance: 'observed'`.
 */
const STACK_SIGNATURES = [
  // analytics
  {
    tool: 'Google Analytics 4',
    group: 'analytics',
    provenance: 'observed',
    pattern: /gtag\/js\?id=G-[A-Z0-9]+|gtag\(\s*['"]config['"]\s*,\s*['"]G-/i,
  },
  {
    tool: 'Google Universal Analytics',
    group: 'analytics',
    provenance: 'observed',
    pattern: /google-analytics\.com\/analytics\.js|UA-\d{4,}-\d+/i,
  },
  {
    tool: 'Google Tag Manager',
    group: 'analytics',
    provenance: 'observed',
    pattern: /googletagmanager\.com\/gtm\.js\?id=GTM-/i,
  },
  {
    tool: 'Plausible Analytics',
    group: 'analytics',
    provenance: 'observed',
    pattern: /plausible\.io\/js\/(?:script|plausible)/i,
  },
  {
    tool: 'PostHog',
    group: 'analytics',
    provenance: 'observed',
    pattern: /(?:us|eu|app)\.i?\.?posthog\.com|window\.posthog|posthog\.init\(/i,
  },
  {
    tool: 'Mixpanel',
    group: 'analytics',
    provenance: 'observed',
    pattern: /cdn\.mxpnl\.com|mixpanel\.init\(/i,
  },
  {
    tool: 'Amplitude',
    group: 'analytics',
    provenance: 'observed',
    pattern: /cdn\.amplitude\.com|amplitude\.getInstance\(/i,
  },
  {
    tool: 'Segment',
    group: 'analytics',
    provenance: 'observed',
    pattern: /cdn\.segment\.com\/analytics\.js|analytics\.load\(/i,
  },
  {
    tool: 'Matomo',
    group: 'analytics',
    provenance: 'observed',
    pattern: /matomo\.js|piwik\.js|_paq\.push\(/i,
  },
  {
    tool: 'Fathom Analytics',
    group: 'analytics',
    provenance: 'observed',
    pattern: /cdn\.usefathom\.com\/script\.js/i,
  },
  {
    tool: 'Heap Analytics',
    group: 'analytics',
    provenance: 'observed',
    pattern: /cdn\.heapanalytics\.com\/js\/heap-/i,
  },
  {
    tool: 'Microsoft Clarity',
    group: 'analytics',
    provenance: 'observed',
    pattern: /clarity\.ms\/tag\//i,
  },
  {
    tool: 'Hotjar',
    group: 'analytics',
    provenance: 'observed',
    pattern: /static\.hotjar\.com\/c\/hotjar-/i,
  },
  {
    tool: 'FullStory',
    group: 'analytics',
    provenance: 'observed',
    pattern: /fullstory\.com\/s\/fs\.js/i,
  },
  {
    tool: 'Sentry',
    group: 'analytics',
    provenance: 'observed',
    pattern: /browser\.sentry-cdn\.com|ingest\.sentry\.io/i,
  },

  // ads (presence indicates ad/retargeting capability, not active spend -> inferred)
  {
    tool: 'Meta Pixel',
    group: 'ads',
    provenance: 'inferred',
    pattern: /connect\.facebook\.net\/[^"'\s]*fbevents\.js|fbq\(\s*['"]init['"]/i,
  },
  {
    tool: 'Google Ads',
    group: 'ads',
    provenance: 'inferred',
    pattern: /googleadservices\.com\/pagead|gtag\/js\?id=AW-\d+/i,
  },
  {
    tool: 'LinkedIn Insight Tag',
    group: 'ads',
    provenance: 'inferred',
    pattern: /snap\.licdn\.com\/li\.lms-analytics\/insight\.min\.js|_linkedin_partner_id/i,
  },
  {
    tool: 'TikTok Pixel',
    group: 'ads',
    provenance: 'inferred',
    pattern: /analytics\.tiktok\.com\/i18n\/pixel\/events\.js|ttq\.load\(/i,
  },
  {
    tool: 'X / Twitter Pixel',
    group: 'ads',
    provenance: 'inferred',
    pattern: /static\.ads-twitter\.com\/uwt\.js|twq\(\s*['"]init['"]/i,
  },
  {
    tool: 'Reddit Pixel',
    group: 'ads',
    provenance: 'inferred',
    pattern: /redditstatic\.com\/ads\/pixel\.js|rdt\(\s*['"]init['"]/i,
  },
  {
    tool: 'Pinterest Tag',
    group: 'ads',
    provenance: 'inferred',
    pattern: /s\.pinimg\.com\/ct\/core\.js|pintrk\(/i,
  },

  // crm_lifecycle
  {
    tool: 'HubSpot',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /js\.hs-scripts\.com|js\.hsforms\.net|hs-analytics\.net/i,
  },
  {
    tool: 'Intercom',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /widget\.intercom\.io\/widget\/|intercomSettings/i,
  },
  {
    tool: 'Crisp Chat',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /client\.crisp\.chat\/l\.js|\$crisp\.push/i,
  },
  {
    tool: 'Customer.io',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /assets\.customer\.io\/assets\/track\.js/i,
  },
  {
    tool: 'Klaviyo',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /static\.klaviyo\.com\/onsite\/js\/klaviyo\.js/i,
  },
  {
    tool: 'Drift',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /js\.driftt\.com\/include\//i,
  },
  {
    tool: 'Zendesk',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /static\.zdassets\.com\/ekr\/snippet\.js/i,
  },
  {
    tool: 'Salesforce Pardot',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /pi\.pardot\.com\/pd\.js/i,
  },
  {
    tool: 'Braze',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /js\.appboycdn\.com\/web-sdk/i,
  },
  {
    tool: 'Brevo',
    group: 'crm_lifecycle',
    provenance: 'observed',
    pattern: /sibautomation\.com\/sa\.js/i,
  },

  // ab_testing
  {
    tool: 'Optimizely',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /cdn\.optimizely\.com\/js\//i,
  },
  {
    tool: 'VWO',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /dev\.visualwebsiteoptimizer\.com\/j\.php/i,
  },
  {
    tool: 'LaunchDarkly',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /app\.launchdarkly\.com|ldclient/i,
  },
  {
    tool: 'Statsig',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /api\.statsig\.com|statsig-js/i,
  },
  {
    tool: 'GrowthBook',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /cdn\.growthbook\.io|growthbook/i,
  },
  {
    tool: 'AB Tasty',
    group: 'ab_testing',
    provenance: 'observed',
    pattern: /try\.abtasty\.com\//i,
  },

  // payments
  { tool: 'Stripe', group: 'payments', provenance: 'observed', pattern: /js\.stripe\.com\/v3/i },
  {
    tool: 'Paddle',
    group: 'payments',
    provenance: 'observed',
    pattern: /cdn\.paddle\.com\/paddle\//i,
  },
  {
    tool: 'Lemon Squeezy',
    group: 'payments',
    provenance: 'observed',
    pattern: /assets\.lemonsqueezy\.com\/lemon\.js/i,
  },
  {
    tool: 'Adyen',
    group: 'payments',
    provenance: 'observed',
    pattern: /checkoutshopper-(?:live|test)\.adyen\.com/i,
  },
  {
    tool: 'Chargebee',
    group: 'payments',
    provenance: 'observed',
    pattern: /js\.chargebee\.com\/v2\/chargebee\.js/i,
  },
  {
    tool: 'Braintree',
    group: 'payments',
    provenance: 'observed',
    pattern: /js\.braintreegateway\.com\/web\//i,
  },

  // ecommerce
  {
    tool: 'Shopify',
    group: 'ecommerce',
    provenance: 'observed',
    pattern: /cdn\.shopify\.com\/s\/files|Shopify\.theme/i,
    header: 'x-shopify-stage',
  },
  {
    tool: 'WooCommerce',
    group: 'ecommerce',
    provenance: 'observed',
    pattern: /wp-content\/plugins\/woocommerce|woocommerce-page/i,
  },
  {
    tool: 'Magento',
    group: 'ecommerce',
    provenance: 'observed',
    pattern: /Mage\.Cookies|text\/x-magento-init/i,
  },
  {
    tool: 'BigCommerce',
    group: 'ecommerce',
    provenance: 'observed',
    pattern: /cdn11\.bigcommerce\.com/i,
  },
  { tool: 'PrestaShop', group: 'ecommerce', provenance: 'observed', pattern: /prestashop/i },

  // cms_framework
  {
    tool: 'Next.js',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /\/_next\/static\/|id="__NEXT_DATA__"/i,
    header: 'x-powered-by',
    headerPattern: /Next\.js/i,
  },
  {
    tool: 'Nuxt',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /\/_nuxt\/|window\.__NUXT__/i,
  },
  {
    tool: 'Astro',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /<astro-island|<meta[^>]+content="Astro\b/i,
  },
  {
    tool: 'Webflow',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /assets\.website-files\.com|data-wf-domain=/i,
  },
  {
    tool: 'WordPress',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /\/wp-content\/themes\/|\/wp-includes\/|<meta[^>]+content="WordPress\b/i,
  },
  {
    tool: 'Framer',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /framerusercontent\.com|data-framer-hydrate/i,
  },
  {
    tool: 'Ghost',
    group: 'cms_framework',
    provenance: 'observed',
    pattern: /<meta[^>]+name="generator"[^>]+content="Ghost\b/i,
    header: 'x-ghost-cache-status',
  },
  { tool: 'Vercel', group: 'cms_framework', provenance: 'observed', header: 'x-vercel-id' },
  {
    tool: 'Cloudflare',
    group: 'cms_framework',
    provenance: 'observed',
    header: 'cf-ray',
    altHeader: 'server',
    altHeaderPattern: /cloudflare/i,
  },
  { tool: 'Netlify', group: 'cms_framework', provenance: 'observed', header: 'x-nf-request-id' },

  // referral
  { tool: 'Rewardful', group: 'referral', provenance: 'observed', pattern: /r\.wdfl\.co\/rw\.js/i },
  {
    tool: 'FirstPromoter',
    group: 'referral',
    provenance: 'observed',
    pattern: /cdn\.firstpromoter\.com\/fpr\.js/i,
  },
  {
    tool: 'PartnerStack',
    group: 'referral',
    provenance: 'observed',
    pattern: /growsumo\.com|partnerstack/i,
  },
  {
    tool: 'Impact',
    group: 'referral',
    provenance: 'observed',
    pattern: /d\.impactradius-event\.com|ojrq\.net/i,
  },
  { tool: 'Tolt', group: 'referral', provenance: 'observed', pattern: /cdn\.tolt\.io\/tolt\.js/i },
];

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeBasicEntities(text) {
  return String(text || '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, dec, hex, name) => {
    if (name) return ENTITY_MAP[name.toLowerCase()] ?? m;
    const code = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
    if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
      return String.fromCodePoint(code);
    }
    return m;
  });
}

function normalizeHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [k, v] of Object.entries(headers)) {
    out[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v ?? '');
  }
  return out;
}

/**
 * Detect MarTech, analytics, ads, CRM, A/B testing, payments, ecommerce, CMS/infra, and referral tools.
 */
function detectStack(html = '', headers = {}) {
  const body = String(html || '');
  const normHeaders = normalizeHeaders(headers);
  const found = [];
  const seen = new Set();

  for (const sig of STACK_SIGNATURES) {
    let evidence = null;
    if (sig.pattern) {
      const m = body.match(sig.pattern);
      if (m) evidence = `html:${m[0].slice(0, 80)}`;
    }
    if (!evidence && sig.header && normHeaders[sig.header] !== undefined) {
      const val = normHeaders[sig.header];
      if (!sig.headerPattern || sig.headerPattern.test(val)) {
        evidence = `header:${sig.header}=${val.slice(0, 60)}`;
      }
    }
    if (!evidence && sig.altHeader && normHeaders[sig.altHeader] !== undefined) {
      const val = normHeaders[sig.altHeader];
      if (!sig.altHeaderPattern || sig.altHeaderPattern.test(val)) {
        evidence = `header:${sig.altHeader}=${val.slice(0, 60)}`;
      }
    }
    if (evidence && !seen.has(sig.tool)) {
      seen.add(sig.tool);
      found.push({
        tool: sig.tool,
        group: sig.group,
        provenance: sig.provenance,
        evidence,
      });
    }
  }
  return found;
}

const TXT_VERIFICATIONS = [
  { tool: 'Google Site Verification', pattern: /^google-site-verification=/i },
  { tool: 'Microsoft 365 / Domain', pattern: /^MS=/i },
  { tool: 'Stripe', pattern: /^stripe-verification=/i },
  { tool: 'HubSpot', pattern: /^hubspot-domain-verification=/i },
  { tool: 'Postmark', pattern: /(?:^pm=|postmarkapp\.com)/i },
  { tool: 'Resend', pattern: /(?:resend-domain|resend\.com)/i },
  { tool: 'SendGrid', pattern: /sendgrid/i },
  { tool: 'Mailgun', pattern: /mailgun/i },
  { tool: 'Cloudflare', pattern: /^cloudflare-verify=/i },
  { tool: 'Atlassian', pattern: /^atlassian-domain-verification=/i },
  { tool: 'Apple', pattern: /^apple-domain-verification=/i },
  { tool: 'Meta / Facebook', pattern: /^facebook-domain-verification=/i },
  { tool: 'OpenAI', pattern: /^openai-domain-verification=/i },
  { tool: 'Notion', pattern: /^notion-domain-verification=/i },
  { tool: 'Slack', pattern: /^slack-domain-verification=/i },
  { tool: 'GitHub', pattern: /^_github-challenge|^github-domain-verification=/i },
  { tool: 'Brevo', pattern: /^brevo-code:/i },
];

const MX_PROVIDERS = [
  {
    provider: 'Google Workspace',
    pattern: /(?:aspmx\.l\.google\.com|googlemail\.com|smtp\.google\.com)/i,
  },
  { provider: 'Microsoft 365', pattern: /\.mail\.protection\.outlook\.com/i },
  { provider: 'Proton Mail', pattern: /mail\.protonmail\.ch|mailsec\.protonmail\.ch/i },
  { provider: 'Zoho Mail', pattern: /mx\d*\.zoho\./i },
  { provider: 'Fastmail', pattern: /messagingengine\.com/i },
  { provider: 'Cloudflare Email Routing', pattern: /mx\.cloudflare\.net/i },
  { provider: 'Mailgun', pattern: /mx[ab]?\.mailgun\.org/i },
];

/**
 * Classify DNS TXT & MX records into email providers, SaaS domain verifications, SPF, and DMARC.
 */
function analyzeDnsSignals(txtRecords = [], mxRecords = []) {
  const txts = (Array.isArray(txtRecords) ? txtRecords : []).map((r) =>
    Array.isArray(r) ? r.join('') : String(r || '')
  );
  const mxs = (Array.isArray(mxRecords) ? mxRecords : []).map((r) =>
    typeof r === 'string' ? r : String(r?.exchange || '')
  );

  const emailProviders = [];
  const seenProviders = new Set();
  for (const ex of mxs) {
    for (const rule of MX_PROVIDERS) {
      if (rule.pattern.test(ex) && !seenProviders.has(rule.provider)) {
        seenProviders.add(rule.provider);
        emailProviders.push({ provider: rule.provider, exchange: ex, provenance: 'observed' });
      }
    }
  }

  const verifications = [];
  const seenVerif = new Set();
  let spf = null;
  let dmarc = null;

  for (const txt of txts) {
    if (/^v=spf1\b/i.test(txt)) {
      spf = { present: true, record: txt, provenance: 'observed' };
    }
    if (/^v=DMARC1\b/i.test(txt)) {
      dmarc = { present: true, record: txt, provenance: 'observed' };
    }
    for (const rule of TXT_VERIFICATIONS) {
      if (rule.pattern.test(txt) && !seenVerif.has(rule.tool)) {
        seenVerif.add(rule.tool);
        verifications.push({ tool: rule.tool, evidence: txt.slice(0, 80), provenance: 'inferred' });
      }
    }
  }

  return {
    emailProviders,
    verifications,
    spf: spf || { present: false, record: null, provenance: 'observed' },
    dmarc: dmarc || { present: false, record: null, provenance: 'observed' },
    raw: { txtCount: txts.length, mxCount: mxs.length },
    provenance: 'observed',
  };
}

function getAttr(tag, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  if (!m) return null;
  return decodeBasicEntities(m[1] ?? m[2] ?? m[3] ?? '');
}

function stripTags(htmlFragment) {
  return decodeBasicEntities(String(htmlFragment || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function collectJsonLdTypes(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdTypes(item, out);
    return;
  }
  const t = node['@type'];
  if (typeof t === 'string' && t.trim()) out.add(t.trim());
  else if (Array.isArray(t)) {
    for (const item of t) if (typeof item === 'string' && item.trim()) out.add(item.trim());
  }
  if (Array.isArray(node['@graph'])) collectJsonLdTypes(node['@graph'], out);
}

/**
 * Extract structured HTML head, headings, JSON-LD, links/CTAs, social/legal links, and asset counts.
 */
function extractHtmlSignals(html = '', baseUrl = '') {
  const src = String(html || '');
  let baseOrigin = null;
  try {
    if (baseUrl) baseOrigin = new URL(baseUrl).origin;
  } catch {
    baseOrigin = null;
  }

  const titleMatch = src.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : null;

  let metaDescription = null;
  for (const tag of src.match(/<meta\b[^>]*>/gi) || []) {
    const name = getAttr(tag, 'name') || getAttr(tag, 'property');
    if (name && name.toLowerCase() === 'description') {
      metaDescription = getAttr(tag, 'content');
      break;
    }
  }

  let canonical = null;
  let stylesheetCount = 0;
  for (const tag of src.match(/<link\b[^>]*>/gi) || []) {
    const rel = (getAttr(tag, 'rel') || '').toLowerCase();
    const tokens = rel.split(/\s+/);
    if (tokens.includes('canonical') && !canonical) canonical = getAttr(tag, 'href');
    if (tokens.includes('stylesheet')) stylesheetCount += 1;
  }

  const htmlTag = src.match(/<html\b[^>]*>/i);
  const lang = htmlTag ? getAttr(htmlTag[0], 'lang') : null;

  const h1Texts = [];
  for (const m of src.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)) {
    const txt = stripTags(m[1]);
    if (txt) h1Texts.push(txt);
  }
  const h1Count = (src.match(/<h1\b/gi) || []).length;
  const h2Count = (src.match(/<h2\b/gi) || []).length;
  const h3Count = (src.match(/<h3\b/gi) || []).length;

  const jsonLdSet = new Set();
  for (const m of src.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      const parsed = JSON.parse(m[1].trim());
      collectJsonLdTypes(parsed, jsonLdSet);
    } catch {
      /* Ignore malformed JSON-LD blocks */
    }
  }

  const socialPatterns = [
    { network: 'linkedin', re: /linkedin\.com\/(?:company|in)\//i },
    { network: 'x', re: /(?:twitter\.com|x\.com)\//i },
    { network: 'github', re: /github\.com\//i },
    { network: 'youtube', re: /youtube\.com\/|youtu\.be\//i },
    { network: 'instagram', re: /instagram\.com\//i },
    { network: 'tiktok', re: /tiktok\.com\/@/i },
    { network: 'discord', re: /discord\.(?:gg|com\/invite)\//i },
    { network: 'facebook', re: /facebook\.com\//i },
  ];
  const legalPattern =
    /\/(?:privacy|terms|tos|legal|mentions-legales|cgu|cgv|cookies|security|dpa|gdpr)\b/i;
  const ctaClassOrText =
    /(?:\b(?:btn|button|cta)\b|get started|start free|book a? ?demo|sign up|try free|request|contact sales|commencer|démarrer|essayer|demander une démo)/i;

  let anchorCount = 0;
  let internalLinks = 0;
  let externalLinks = 0;
  let ctaAnchorCount = 0;
  const socialLinks = [];
  const seenSocial = new Set();
  const legalLinks = [];
  const seenLegal = new Set();

  for (const m of src.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    anchorCount += 1;
    const tag = `<a ${m[1]}>`;
    const href = (getAttr(tag, 'href') || '').trim();
    const label = stripTags(m[2]);
    const cls = getAttr(tag, 'class') || '';
    if (ctaClassOrText.test(cls) || ctaClassOrText.test(label)) {
      ctaAnchorCount += 1;
    }
    if (href && !href.startsWith('#') && !/^javascript:/i.test(href)) {
      let resolved;
      try {
        resolved = baseUrl ? new URL(href, baseUrl) : new URL(href);
      } catch {
        resolved = null;
      }
      if (resolved) {
        if (baseOrigin && resolved.origin === baseOrigin) internalLinks += 1;
        else if (baseOrigin) externalLinks += 1;

        for (const s of socialPatterns) {
          if (s.re.test(resolved.href) && !seenSocial.has(s.network)) {
            seenSocial.add(s.network);
            socialLinks.push({ network: s.network, url: resolved.href });
          }
        }
        if (legalPattern.test(resolved.pathname) && !seenLegal.has(resolved.pathname)) {
          seenLegal.add(resolved.pathname);
          legalLinks.push(resolved.href);
        }
      } else if (legalPattern.test(href) && !seenLegal.has(href)) {
        seenLegal.add(href);
        legalLinks.push(href);
      }
    }
  }

  const buttonCount = (src.match(/<button\b/gi) || []).length;
  const scriptTags = src.match(/<script\b[^>]*>/gi) || [];
  const externalScriptCount = scriptTags.filter((t) => Boolean(getAttr(t, 'src'))).length;
  const imageCount = (src.match(/<img\b/gi) || []).length;

  return {
    title,
    metaDescription,
    canonical,
    lang,
    headings: { h1Count, h2Count, h3Count, h1Texts },
    jsonLdTypes: [...jsonLdSet],
    linksAndCtas: {
      anchorCount,
      buttonCount,
      linksAndButtonsCount: anchorCount + buttonCount,
      ctaCount: buttonCount + ctaAnchorCount,
      internalLinks,
      externalLinks,
    },
    socialLinks,
    legalLinks,
    assets: {
      scriptCount: scriptTags.length,
      externalScriptCount,
      stylesheetCount,
      imageCount,
    },
    provenance: 'observed',
  };
}

function xmlTagValue(block, tagName) {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  if (!m) return null;
  return decodeBasicEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim());
}

/**
 * Zero-dependency XML sitemap parser for <urlset> and <sitemapindex>.
 */
function parseSitemapUrls(xmlString = '') {
  const xml = String(xmlString || '');
  const hasSitemapIndex = /<sitemapindex\b/i.test(xml);
  const hasUrlset = /<urlset\b/i.test(xml);

  const sitemaps = [];
  if (hasSitemapIndex) {
    for (const m of xml.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi)) {
      const loc = xmlTagValue(m[1], 'loc');
      if (loc) sitemaps.push({ loc, lastmod: xmlTagValue(m[1], 'lastmod') });
    }
  }

  const urls = [];
  if (hasUrlset || !hasSitemapIndex) {
    for (const m of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
      const loc = xmlTagValue(m[1], 'loc');
      if (loc) {
        urls.push({
          loc,
          lastmod: xmlTagValue(m[1], 'lastmod'),
          changefreq: xmlTagValue(m[1], 'changefreq'),
          priority: xmlTagValue(m[1], 'priority'),
        });
      }
    }
  }

  const type = hasSitemapIndex ? 'sitemapindex' : hasUrlset ? 'urlset' : 'unknown';
  return {
    type,
    urls,
    sitemaps,
    totalCount: type === 'sitemapindex' ? sitemaps.length : urls.length,
    provenance: 'observed',
  };
}

function extractTopSection(loc) {
  try {
    const pathname = loc.startsWith('/') ? loc : new URL(loc).pathname;
    const parts = pathname.split('/').filter(Boolean);
    if (!parts.length) return '/';
    return `/${parts[0].toLowerCase()}/`;
  } catch {
    return '/';
  }
}

function extractMonth(lastmod) {
  if (!lastmod) return null;
  const m = String(lastmod)
    .trim()
    .match(/^(\d{4}-\d{2})/);
  return m ? m[1] : null;
}

/**
 * Cluster sitemap entries by top URL segment and compute monthly publishing velocity + spike detection.
 */
function computeMonthlyVelocity(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const sectionCounts = new Map();
  const monthCounts = new Map();
  let datedEntries = 0;
  let undatedEntries = 0;

  for (const item of list) {
    const loc = typeof item === 'string' ? item : item?.loc || item?.url || '';
    const lastmod = typeof item === 'string' ? null : item?.lastmod || null;
    if (!loc) continue;
    const section = extractTopSection(loc);
    sectionCounts.set(section, (sectionCounts.get(section) || 0) + 1);
    const month = extractMonth(lastmod);
    if (month) {
      datedEntries += 1;
      monthCounts.set(month, (monthCounts.get(month) || 0) + 1);
    } else {
      undatedEntries += 1;
    }
  }

  const sections = [...sectionCounts.entries()]
    .map(([section, count]) => ({ section, count }))
    .sort((a, b) => b.count - a.count || a.section.localeCompare(b.section));

  const months = [...monthCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));

  const spikes = [];
  if (months.length >= 3) {
    const avg = datedEntries / months.length;
    const threshold = Math.max(5, Math.ceil(avg * 2));
    for (const m of months) {
      if (m.count >= threshold) {
        spikes.push({
          month: m.month,
          count: m.count,
          baselineAvg: Number(avg.toFixed(2)),
          ratio: avg > 0 ? Number((m.count / avg).toFixed(2)) : null,
        });
      }
    }
  }

  return {
    totalEntries: datedEntries + undatedEntries,
    datedEntries,
    undatedEntries,
    sections,
    months,
    spikes,
    provenance: 'observed',
  };
}

/**
 * Group Wayback CDX rows into monthly change timeline with unique digest counts.
 */
function analyzeWaybackSnapshots(cdxRows = []) {
  const rows = Array.isArray(cdxRows) ? cdxRows : [];
  if (!rows.length) {
    return {
      totalSnapshots: 0,
      uniqueDigests: 0,
      months: [],
      firstSeen: null,
      lastSeen: null,
      provenance: 'observed',
    };
  }

  let startIdx = 0;
  let colMap = { timestamp: 0, original: 1, statuscode: 2, digest: 3 };
  if (Array.isArray(rows[0]) && rows[0][0] === 'timestamp') {
    startIdx = 1;
    colMap = {
      timestamp: rows[0].indexOf('timestamp'),
      original: rows[0].indexOf('original'),
      statuscode: rows[0].indexOf('statuscode'),
      digest: rows[0].indexOf('digest'),
    };
  }

  const byMonth = new Map();
  const allDigests = new Set();
  let totalSnapshots = 0;
  let firstSeen = null;
  let lastSeen = null;

  for (let i = startIdx; i < rows.length; i += 1) {
    const row = rows[i];
    const ts = Array.isArray(row) ? row[colMap.timestamp] : row?.timestamp;
    const status = Array.isArray(row) ? row[colMap.statuscode] : row?.statuscode;
    const digest = Array.isArray(row) ? row[colMap.digest] : row?.digest;
    if (!ts || typeof ts !== 'string' || ts.length < 6) continue;

    const month = `${ts.slice(0, 4)}-${ts.slice(4, 6)}`;
    totalSnapshots += 1;
    if (!firstSeen || ts < firstSeen) firstSeen = ts;
    if (!lastSeen || ts > lastSeen) lastSeen = ts;

    if (!byMonth.has(month)) {
      byMonth.set(month, { snapshots: 0, digests: new Set(), statusCodes: {} });
    }
    const bucket = byMonth.get(month);
    bucket.snapshots += 1;
    if (digest) {
      bucket.digests.add(digest);
      allDigests.add(digest);
    }
    const codeKey = String(status || 'unknown');
    bucket.statusCodes[codeKey] = (bucket.statusCodes[codeKey] || 0) + 1;
  }

  const months = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, bucket]) => ({
      month,
      snapshots: bucket.snapshots,
      uniqueDigests: bucket.digests.size,
      statusCodes: bucket.statusCodes,
    }));

  return {
    totalSnapshots,
    uniqueDigests: allDigests.size,
    months,
    firstSeen,
    lastSeen,
    provenance: 'observed',
  };
}

/**
 * Deterministic public Ad Library lookup URLs (zero scraping).
 */
function buildAdLibraryUrls(brandName = '', domain = '') {
  const brand = String(brandName || domain || '').trim();
  const cleanDomain = String(domain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0];
  return {
    metaAdLibrary: `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&q=${encodeURIComponent(brand)}&search_type=keyword_unordered`,
    googleAdsTransparency: `https://adstransparency.google.com/?region=anywhere&domain=${encodeURIComponent(cleanDomain)}`,
    linkedinAdLibrary: `https://www.linkedin.com/ad-library/search?keyword=${encodeURIComponent(brand)}`,
    provenance: 'observed',
  };
}

function normalizeTarget(domainOrUrl) {
  const raw = String(domainOrUrl || '').trim();
  if (!raw) throw new Error('Target domain or URL is required');
  const urlStr = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(urlStr);
  return {
    url: parsed.href,
    origin: parsed.origin,
    domain: parsed.hostname,
  };
}

/**
 * Orchestrate Tier 0 growth recon via centralized `growth-http.js`.
 */
async function runRecon(domainOrUrl, options = {}) {
  const target = normalizeTarget(domainOrUrl);
  const fetchOpts = {
    allowLocal: options.allowLocal === true,
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxBytes,
  };
  const notes = [];

  // 1. Live HTML fetch + stack + HTML signals
  let htmlSignals = null;
  let stack = [];
  let pageStatus = null;
  let finalUrl = target.url;
  try {
    const res = await fetchUrl(target.url, fetchOpts);
    pageStatus = res.status;
    finalUrl = res.finalUrl;
    htmlSignals = extractHtmlSignals(res.body, res.finalUrl);
    stack = detectStack(res.body, res.headers);
  } catch (err) {
    notes.push({ area: 'html', status: 'unverified', reason: err.message });
  }

  // 2. DNS TXT/MX
  let dnsSignals = null;
  try {
    const dnsRaw = await dnsResolve(target.domain);
    dnsSignals = analyzeDnsSignals(dnsRaw.txtRecords, dnsRaw.mxRecords);
  } catch (err) {
    notes.push({ area: 'dns', status: 'unverified', reason: err.message });
  }

  // 3. robots.txt, llms.txt, sitemap.xml
  const auxPaths = ['/robots.txt', '/llms.txt', '/sitemap.xml'];
  const [robotsRes, llmsRes, sitemapRes] = await Promise.allSettled(
    auxPaths.map((p) => fetchUrl(`${target.origin}${p}`, fetchOpts))
  );

  const robots =
    robotsRes.status === 'fulfilled' && robotsRes.value.status < 400
      ? { present: true, bytes: robotsRes.value.bytes, provenance: 'observed' }
      : {
          present: false,
          provenance: robotsRes.status === 'fulfilled' ? 'observed' : 'unverified',
        };

  const llmsTxt =
    llmsRes.status === 'fulfilled' && llmsRes.value.status < 400
      ? { present: true, bytes: llmsRes.value.bytes, provenance: 'observed' }
      : { present: false, provenance: llmsRes.status === 'fulfilled' ? 'observed' : 'unverified' };

  let sitemap = null;
  let sitemapVelocity = null;
  if (sitemapRes.status === 'fulfilled' && sitemapRes.value.status < 400) {
    sitemap = parseSitemapUrls(sitemapRes.value.body);
    if (sitemap.type === 'urlset') {
      sitemapVelocity = computeMonthlyVelocity(sitemap.urls);
    } else if (sitemap.type === 'sitemapindex') {
      sitemapVelocity = computeMonthlyVelocity(sitemap.sitemaps);
    }
  } else {
    notes.push({
      area: 'sitemap',
      status: 'unverified',
      reason: 'sitemap.xml unavailable or blocked',
    });
  }

  // 4. Optional crt.sh subdomains
  let subdomains = [];
  if (options.includeCrt) {
    try {
      const crtUrl = `https://crt.sh/?q=${encodeURIComponent(`%.${target.domain}`)}&output=json`;
      const crtRes = await fetchUrl(crtUrl, { timeoutMs: options.timeoutMs ?? 12000 });
      if (crtRes.status >= 200 && crtRes.status < 300) {
        const rows = JSON.parse(crtRes.body);
        const set = new Set();
        for (const r of Array.isArray(rows) ? rows : []) {
          for (const line of String(r?.name_value || '').split(/\r?\n/)) {
            const sub = line.trim().toLowerCase().replace(/^\*\./, '');
            if (sub && sub.endsWith(target.domain.toLowerCase())) set.add(sub);
          }
        }
        subdomains = [...set].sort();
      }
    } catch (err) {
      notes.push({ area: 'crt', status: 'unverified', reason: err.message });
    }
  }

  // 5. Optional Wayback CDX
  let wayback = null;
  if (options.includeWayback) {
    try {
      wayback = await fetchWaybackHistory(target.domain, options);
    } catch (err) {
      notes.push({ area: 'wayback', status: 'unverified', reason: err.message });
    }
  }

  const brandName = options.brandName || target.domain.replace(/^www\./i, '').split('.')[0];
  const adLibraries = buildAdLibraryUrls(brandName, target.domain);

  return {
    schemaVersion: 1,
    target: target.domain,
    url: finalUrl,
    httpStatus: pageStatus,
    measuredAt: new Date().toISOString(),
    stack,
    dns: dnsSignals,
    htmlSignals,
    robots,
    llmsTxt,
    sitemap,
    sitemapVelocity,
    subdomains,
    wayback,
    adLibraries,
    notes,
  };
}

/**
 * Fetch Wayback CDX snapshots for a domain/URL and summarize monthly change timeline.
 */
async function fetchWaybackHistory(domainOrUrl, options = {}) {
  const target = normalizeTarget(domainOrUrl);
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 200;
  const wbUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(`${target.domain}/*`)}&output=json&fl=timestamp,original,statuscode,digest&limit=${limit}`;
  const wbRes = await fetchUrl(wbUrl, {
    allowLocal: options.allowLocal === true,
    timeoutMs: options.timeoutMs ?? 12000,
    maxBytes: options.maxBytes,
  });
  if (wbRes.status < 200 || wbRes.status >= 300) {
    throw new Error(`Wayback CDX returned HTTP ${wbRes.status}`);
  }
  return analyzeWaybackSnapshots(JSON.parse(wbRes.body));
}

/**
 * Fetch a remote sitemap XML and compute section clustering + monthly velocity.
 */
async function fetchSitemapVelocity(sitemapUrl, options = {}) {
  const res = await fetchUrl(sitemapUrl, {
    allowLocal: options.allowLocal === true,
    timeoutMs: options.timeoutMs ?? 12000,
    maxBytes: options.maxBytes,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Sitemap fetch returned HTTP ${res.status}`);
  }
  const parsed = parseSitemapUrls(res.body);
  const entries = parsed.type === 'sitemapindex' ? parsed.sitemaps : parsed.urls;
  return {
    sitemap: parsed,
    velocity: computeMonthlyVelocity(entries),
  };
}

module.exports = {
  STACK_SIGNATURES,
  detectStack,
  analyzeDnsSignals,
  extractHtmlSignals,
  parseSitemapUrls,
  computeMonthlyVelocity,
  analyzeWaybackSnapshots,
  buildAdLibraryUrls,
  fetchWaybackHistory,
  fetchSitemapVelocity,
  runRecon,
};
