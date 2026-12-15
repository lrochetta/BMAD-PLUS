'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { fetchUrl, isPrivateIp, validateUrl } = require('../../tools/cli/lib/growth-http');
const {
  detectStack,
  analyzeDnsSignals,
  extractHtmlSignals,
  parseSitemapUrls,
  computeMonthlyVelocity,
  analyzeWaybackSnapshots,
  buildAdLibraryUrls,
  runRecon,
} = require('../../tools/cli/lib/growth-recon');
const { auditHtmlDocument, auditPageUrl } = require('../../tools/cli/lib/growth-page-audit');
const { diffSnapshots, evaluateLaunchRadar } = require('../../tools/cli/lib/growth-diff');
const {
  ADAPTERS,
  estimatePlanCost,
  buildAdapterPlan,
  normalizePayload,
} = require('../../tools/cli/lib/intel-adapter');
const { renderMarkdownReport, renderHtmlReport } = require('../../tools/cli/lib/growth-report');
const growthCommand = require('../../tools/cli/commands/growth');

function startTestServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

describe('growth-http SSRF & transport guards', () => {
  test('isPrivateIp blocks loopback, private, link-local, unspecified, and v4-mapped IPv6', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '0.0.0.0',
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.5',
    ];
    for (const ip of blocked) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    expect(isPrivateIp('93.184.216.34')).toBe(false);
    expect(isPrivateIp('172.32.0.1')).toBe(false);
    expect(isPrivateIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  test('validateUrl rejects non-http protocols and URL credentials', () => {
    expect(() => validateUrl('file:///etc/passwd')).toThrow(/Unsupported protocol/);
    expect(() => validateUrl('ftp://example.com/a')).toThrow(/Unsupported protocol/);
    expect(() => validateUrl('javascript:alert(1)')).toThrow(/Unsupported protocol/);
    expect(() => validateUrl('https://user:secret@example.com/')).toThrow(/Credentials/);
  });

  test('fetchUrl blocks loopback/metadata targets when allowLocal is false', async () => {
    await expect(fetchUrl('http://127.0.0.1:9999/')).rejects.toThrow(/Blocked SSRF/);
    await expect(fetchUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      /Blocked SSRF/
    );
    await expect(fetchUrl('http://[::1]:9999/')).rejects.toThrow(/Blocked SSRF/);
  });

  test('fetchUrl local integration: happy path, redirect chain, maxBytes, and timeout', async () => {
    const srv = await startTestServer((req, res) => {
      if (req.url === '/redir') {
        res.writeHead(302, { Location: '/ok' });
        res.end();
        return;
      }
      if (req.url === '/ok') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body><h1>Hello Local</h1></body></html>');
        return;
      }
      if (req.url === '/bad-redir') {
        res.writeHead(302, { Location: 'file:///etc/passwd' });
        res.end();
        return;
      }
      if (req.url === '/huge') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('A'.repeat(4096));
        return;
      }
      if (req.url === '/slow') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200);
            res.end('late');
          }
        }, 300);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });

    try {
      const okRes = await fetchUrl(`${srv.baseUrl}/redir`, { allowLocal: true });
      expect(okRes.status).toBe(200);
      expect(okRes.finalUrl).toBe(`${srv.baseUrl}/ok`);
      expect(okRes.redirects).toHaveLength(1);
      expect(okRes.body).toContain('Hello Local');

      await expect(fetchUrl(`${srv.baseUrl}/bad-redir`, { allowLocal: true })).rejects.toThrow(
        /Unsupported protocol/
      );

      await expect(
        fetchUrl(`${srv.baseUrl}/huge`, { allowLocal: true, maxBytes: 1024 })
      ).rejects.toThrow(/maxBytes/);

      await expect(
        fetchUrl(`${srv.baseUrl}/slow`, { allowLocal: true, timeoutMs: 60 })
      ).rejects.toThrow(/timed out/);
    } finally {
      await srv.close();
    }
  });
});

describe('growth-recon signals, sitemaps, DNS, and Wayback', () => {
  test('detectStack identifies all 8 MarTech categories with proper provenance', () => {
    const html = `
      <html><head>
        <script src="https://www.googletagmanager.com/gtag/js?id=G-ABC12345"></script>
        <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
        <script src="https://js.hs-scripts.com/12345.js"></script>
        <script src="https://cdn.optimizely.com/js/99.js"></script>
        <script src="https://js.stripe.com/v3/"></script>
        <script src="https://cdn.shopify.com/s/files/1/app.js"></script>
        <script src="/_next/static/chunks/main.js"></script>
        <script src="https://r.wdfl.co/rw.js"></script>
      </head></html>
    `;
    const headers = { 'cf-ray': '8a1b2c3d4e-CDG', 'x-vercel-id': 'cdg1::123' };
    const stack = detectStack(html, headers);
    const groups = new Set(stack.map((s) => s.group));
    expect(groups).toEqual(
      new Set([
        'analytics',
        'ads',
        'crm_lifecycle',
        'ab_testing',
        'payments',
        'ecommerce',
        'cms_framework',
        'referral',
      ])
    );
    const metaPixel = stack.find((s) => s.tool === 'Meta Pixel');
    expect(metaPixel.provenance).toBe('inferred');
    const stripe = stack.find((s) => s.tool === 'Stripe');
    expect(stripe.provenance).toBe('observed');
  });

  test('analyzeDnsSignals classifies email providers, SPF/DMARC, and SaaS verifications', () => {
    const txt = [
      'v=spf1 include:_spf.google.com ~all',
      'v=DMARC1; p=quarantine;',
      'google-site-verification=abc123',
      'stripe-verification=str_live_xyz',
      'hubspot-domain-verification=hs99',
      'pm=pm_12345',
      'resend-domain-key=re_123',
      'cloudflare-verify=cf77',
    ];
    const mx = [{ exchange: 'aspmx.l.google.com', priority: 1 }];
    const dns = analyzeDnsSignals(txt, mx);
    expect(dns.emailProviders.map((e) => e.provider)).toContain('Google Workspace');
    expect(dns.spf.present).toBe(true);
    expect(dns.dmarc.present).toBe(true);
    const verifs = dns.verifications.map((v) => v.tool);
    expect(verifs).toEqual(
      expect.arrayContaining([
        'Google Site Verification',
        'Stripe',
        'HubSpot',
        'Postmark',
        'Resend',
        'Cloudflare',
      ])
    );
  });

  test('extractHtmlSignals parses head, JSON-LD, links/CTAs, social & legal links', () => {
    const html = `
      <html lang="en">
      <head>
        <title>PayFlow &amp; Co</title>
        <meta name="description" content="Treasury automation for SMBs">
        <link rel="canonical" href="https://payflow.example/">
        <link rel="stylesheet" href="/app.css">
        <script type="application/ld+json">{"@context":"https://schema.org","@type":["Organization","SoftwareApplication"]}</script>
      </head>
      <body>
        <h1>Modern Treasury</h1>
        <h2>Built for CFOs</h2>
        <h3>Instant SEPA</h3>
        <a href="/pricing" class="btn cta">Start free</a>
        <button>Book demo</button>
        <a href="https://www.linkedin.com/company/payflow">LinkedIn</a>
        <a href="/privacy">Privacy</a>
      </body>
      </html>
    `;
    const signals = extractHtmlSignals(html, 'https://payflow.example/');
    expect(signals.title).toBe('PayFlow & Co');
    expect(signals.metaDescription).toBe('Treasury automation for SMBs');
    expect(signals.canonical).toBe('https://payflow.example/');
    expect(signals.lang).toBe('en');
    expect(signals.headings).toEqual({
      h1Count: 1,
      h2Count: 1,
      h3Count: 1,
      h1Texts: ['Modern Treasury'],
    });
    expect(signals.jsonLdTypes).toEqual(['Organization', 'SoftwareApplication']);
    expect(signals.socialLinks[0].network).toBe('linkedin');
    expect(signals.legalLinks[0]).toContain('/privacy');
    expect(signals.linksAndCtas.ctaCount).toBeGreaterThanOrEqual(2);
  });

  test('parseSitemapUrls and computeMonthlyVelocity cluster sections and detect monthly spikes', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://ex.com/blog/post-1</loc><lastmod>2026-01-05</lastmod></url>
        <url><loc>https://ex.com/templates/invoice</loc><lastmod>2026-02-10</lastmod></url>
        <url><loc>https://ex.com/vs/competitor-a</loc><lastmod>2026-03-01</lastmod></url>
        <url><loc>https://ex.com/integrations/slack</loc><lastmod>2026-03-02</lastmod></url>
        <url><loc>https://ex.com/fr/accueil</loc><lastmod>2026-03-03</lastmod></url>
        <url><loc>https://ex.com/academy/guide-1</loc><lastmod>2026-03-04</lastmod></url>
        <url><loc>https://ex.com/blog/post-2</loc><lastmod>2026-03-05</lastmod></url>
        <url><loc>https://ex.com/blog/post-3</loc><lastmod>2026-03-06</lastmod></url>
        <url><loc>https://ex.com/blog/post-4</loc><lastmod>2026-03-07</lastmod></url>
        <url><loc>https://ex.com/blog/post-5</loc><lastmod>2026-03-08</lastmod></url>
        <url><loc>https://ex.com/blog/post-6</loc><lastmod>2026-03-09</lastmod></url>
      </urlset>`;
    const parsed = parseSitemapUrls(xml);
    expect(parsed.type).toBe('urlset');
    expect(parsed.totalCount).toBe(11);

    const vel = computeMonthlyVelocity(parsed.urls);
    expect(vel.sections.map((s) => s.section)).toEqual(
      expect.arrayContaining([
        '/blog/',
        '/templates/',
        '/vs/',
        '/integrations/',
        '/fr/',
        '/academy/',
      ])
    );
    expect(vel.spikes.length).toBe(1);
    expect(vel.spikes[0].month).toBe('2026-03');

    const indexXml = `<sitemapindex><sitemap><loc>https://ex.com/sitemap-blog.xml</loc><lastmod>2026-03-01</lastmod></sitemap></sitemapindex>`;
    const parsedIndex = parseSitemapUrls(indexXml);
    expect(parsedIndex.type).toBe('sitemapindex');
    expect(parsedIndex.sitemaps).toHaveLength(1);
  });

  test('analyzeWaybackSnapshots & buildAdLibraryUrls', () => {
    const cdx = [
      ['timestamp', 'original', 'statuscode', 'digest'],
      ['20260101120000', 'https://ex.com/', '200', 'AAA'],
      ['20260115120000', 'https://ex.com/', '200', 'AAA'],
      ['20260201120000', 'https://ex.com/', '200', 'BBB'],
    ];
    const wb = analyzeWaybackSnapshots(cdx);
    expect(wb.totalSnapshots).toBe(3);
    expect(wb.uniqueDigests).toBe(2);
    expect(wb.months).toEqual([
      { month: '2026-01', snapshots: 2, uniqueDigests: 1, statusCodes: { 200: 2 } },
      { month: '2026-02', snapshots: 1, uniqueDigests: 1, statusCodes: { 200: 1 } },
    ]);

    const ads = buildAdLibraryUrls('PayFlow', 'payflow.example');
    expect(ads.metaAdLibrary).toContain('facebook.com/ads/library');
    expect(ads.googleAdsTransparency).toContain('domain=payflow.example');
    expect(ads.linkedinAdLibrary).toContain('linkedin.com/ad-library');
  });

  test('runRecon integrates local HTTP recon cleanly', async () => {
    const srv = await startTestServer((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html', 'x-vercel-id': 'local-1' });
        res.end(
          '<html><head><title>Local SaaS</title><script src="https://js.stripe.com/v3/"></script></head><body><h1>Hi</h1></body></html>'
        );
        return;
      }
      if (req.url === '/robots.txt') {
        res.writeHead(200);
        res.end('User-agent: *\nAllow: /');
        return;
      }
      if (req.url === '/llms.txt') {
        res.writeHead(200);
        res.end('# Local SaaS');
        return;
      }
      if (req.url === '/sitemap.xml') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(
          '<urlset><url><loc>https://local.test/blog/a</loc><lastmod>2026-03-01</lastmod></url></urlset>'
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      const recon = await runRecon(srv.baseUrl, { allowLocal: true });
      expect(recon.httpStatus).toBe(200);
      expect(recon.stack.some((s) => s.tool === 'Stripe')).toBe(true);
      expect(recon.robots.present).toBe(true);
      expect(recon.llmsTxt.present).toBe(true);
      expect(recon.sitemapVelocity.totalEntries).toBe(1);
    } finally {
      await srv.close();
    }
  });
});

describe('growth-page-audit offline & live analysis', () => {
  const fintechSlopHtml = `
    <html lang="en">
      <head><title>NovaPay</title></head>
      <body>
        <header>
          <h1>One platform. Three automated pillars to seamlessly elevate your global treasury and unlock modern financial expectations across every team</h1>
          <p>Built to match modern finance expectations with end-to-end orchestration, seamless integration, and cutting-edge solutions to unlock the full potential and leverage the power of automation.</p>
          <p>Fast. Secure. Scalable.</p>
          <a href="/signup" class="btn cta">Start free</a>
          <a href="/demo" class="btn cta">Book demo</a>
          <a href="/sales" class="btn cta">Contact sales</a>
          <button>Try now</button>
          <button>Download deck</button>
        </header>
        <section>
          <h2>Concrete metrics</h2>
          <p>Open a business account for €0 per month with 99.9% uptime SLA and SEPA instant transfers settled in 30 seconds, audited under ISO 27001.</p>
          <p>Scale your team faster with smart approvals.</p>
          <p>Scale your finance ops with automated reconciliation.</p>
          <p>Scale your global payouts across 40 currencies.</p>
        </section>
      </body>
    </html>
  `;

  test('auditHtmlDocument computes verbosity, density, Ghostwriter bridge, AI clichés, and preserves strongProofs', () => {
    const res = auditHtmlDocument(fintechSlopHtml, { url: 'https://novapay.example/', lang: 'en' });

    expect(res.verbosity.wordCount).toBeGreaterThan(70);
    expect(res.verbosity.nonEmptyLines).toBeGreaterThan(5);
    expect(res.verbosity.htmlBytes).toBeGreaterThan(500);
    expect(res.verbosity.avgSentenceWords).toBeGreaterThan(5);
    expect(res.verbosity.longHeadings).toBe(1);
    expect(res.verbosity.aboveFoldWords).toBeGreaterThan(20);

    expect(res.density.h1Count).toBe(1);
    expect(res.density.h2Count).toBe(1);
    expect(res.density.linksAndButtonsCount).toBeGreaterThanOrEqual(5);
    expect(res.density.ctaCompeteCount).toBeGreaterThanOrEqual(4);
    expect(res.density.sectionDensityScore).toBeGreaterThan(0);

    expect(res.aiSlop.totalHits).toBeGreaterThanOrEqual(5);
    expect(res.aiSlop.tricolons.length).toBeGreaterThanOrEqual(1);
    expect(res.aiSlop.repetitiveOpeners.length).toBeGreaterThanOrEqual(1);
    expect(res.ghostwriterFindings.status).toBe('ok');
    expect(res.ghostwriterFindings.total).toBeGreaterThan(0);

    const proofValues = res.strongProofs.map((p) => p.value);
    expect(proofValues).toEqual(
      expect.arrayContaining(['€0', '99.9%', '30 seconds', 'ISO 27001', 'SEPA'])
    );

    const handoffPacks = res.handoffs.map((h) => h.pack);
    expect(handoffPacks).toEqual(
      expect.arrayContaining(['pack-ghostwriter', 'pack-design', 'pack-seo', 'pack-growth'])
    );
  });

  test('auditHtmlDocument detects French AI clichés too', () => {
    const frHtml = `
      <html lang="fr">
        <body>
          <h1>Une expérience fluide de bout en bout</h1>
          <p>Conçu pour répondre aux attentes modernes, propulsez votre croissance et débloquez la puissance de vos paiements.</p>
        </body>
      </html>
    `;
    const res = auditHtmlDocument(frHtml, { lang: 'fr' });
    expect(res.aiSlop.cliches.some((c) => c.ruleId === 'AI-FR-BOUT-EN-BOUT')).toBe(true);
    expect(res.aiSlop.cliches.some((c) => c.ruleId === 'AI-FR-ATTENTES-MODERNES')).toBe(true);
  });

  test('auditPageUrl audits a local HTTP page when allowLocal is true', async () => {
    const srv = await startTestServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(fintechSlopHtml);
    });
    try {
      const res = await auditPageUrl(srv.baseUrl, { allowLocal: true, lang: 'en' });
      expect(res.httpStatus).toBe(200);
      expect(res.strongProofs.some((p) => p.value === '€0')).toBe(true);
    } finally {
      await srv.close();
    }
  });
});

describe('growth-diff & Launch Radar', () => {
  test('Launch Radar stays quiet for < 2 signal categories and alerts for >= 2', () => {
    const base = {
      target: 'acme.example',
      subdomains: ['app.acme.example'],
      sitemap: { totalCount: 10 },
      dns: { verifications: [{ tool: 'Google Site Verification' }] },
      stack: [{ tool: 'Stripe' }],
      pricing: { starter: 0 },
    };

    const singleMove = {
      ...base,
      subdomains: ['app.acme.example', 'docs.acme.example'],
    };
    const diff1 = diffSnapshots(base, singleMove);
    const radar1 = evaluateLaunchRadar(diff1);
    expect(diff1.categoriesChanged).toEqual(['new_subdomain']);
    expect(radar1.launchRadarAlert).toBe(false);
    expect(radar1.severity).toBe('low');

    const multiMove = {
      ...singleMove,
      sitemap: { totalCount: 35 },
      stack: [{ tool: 'Stripe' }, { tool: 'Meta Pixel' }],
      pricing: { starter: 19 },
    };
    const diff2 = diffSnapshots(base, multiMove);
    const radar2 = evaluateLaunchRadar(diff2);
    expect(diff2.categoriesChanged.length).toBeGreaterThanOrEqual(3);
    expect(radar2.launchRadarAlert).toBe(true);
    expect(radar2.severity).toBe('high');
  });
});

describe('intel-adapter budget cap, consent & payload normalization', () => {
  test('estimatePlanCost and buildAdapterPlan enforce budget cap and consent', () => {
    expect(Object.keys(ADAPTERS)).toEqual(
      expect.arrayContaining([
        'tier0',
        'gsc',
        'ga4',
        'plausible',
        'openseo',
        'dataforseo',
        'ahrefs',
        'semrush',
        'ai-visibility',
      ])
    );

    const quote = estimatePlanCost({
      adapters: ['dataforseo', 'ai-visibility'],
      targetsCount: 2,
      mode: 'deep',
    });
    expect(quote.plannedCalls).toBe(16);
    expect(quote.estimatedUsd).toBe(5);

    const t0 = buildAdapterPlan({ adapters: ['tier0'], targetsCount: 3 });
    expect(t0.allowed).toBe(true);
    expect(t0.quote.estimatedUsd).toBe(0);

    const noConsent = buildAdapterPlan({
      adapters: ['dataforseo'],
      targetsCount: 1,
      budgetCapUsd: 5,
      approved: false,
    });
    expect(noConsent.allowed).toBe(false);

    const overCap = buildAdapterPlan({
      adapters: ['ahrefs'],
      targetsCount: 5,
      budgetCapUsd: 5,
      consent: true,
      approved: false,
    });
    expect(overCap.quote.estimatedUsd).toBe(7.5);
    expect(overCap.allowed).toBe(false);

    const approvedOverCap = buildAdapterPlan({
      adapters: ['ahrefs'],
      targetsCount: 5,
      budgetCapUsd: 5,
      consent: true,
      approved: true,
    });
    expect(approvedOverCap.allowed).toBe(true);
  });

  test('normalizePayload normalizes OpenSEO/DataForSEO/GSC and marks missing fields unverified', () => {
    const gsc = normalizePayload('gsc', {
      domain: 'acme.example',
      clicks: 12000,
      brandShare: 40,
      sections: [{ section: '/blog/', sharePct: 62, clicks: 7440 }],
    });
    expect(gsc.traffic.total).toEqual({ value: 12000, provenance: 'observed' });
    expect(gsc.traffic.nonBrandShare).toEqual({ value: 60, provenance: 'observed' });
    expect(gsc.geoCitations.provenance).toBe('unverified');
    expect(gsc.unverifiedFields).toContain('geoCitations');

    const dfs = normalizePayload('dataforseo', {
      target: 'acme.example',
      keywords: [{ keyword: 'b2b treasury', volume: 2400, difficulty: 45, rank: 4 }],
    });
    expect(dfs.keywordGaps[0].volume).toBe(2400);
    expect(dfs.traffic.total.provenance).toBe('unverified');
  });
});

describe('growth-report offline Markdown & XSS-safe HTML', () => {
  test('renderHtmlReport escapes XSS payloads and makes zero remote requests', () => {
    const payload = {
      target: '<script>alert(1)</script>',
      url: 'javascript:alert(2)',
      stack: [
        {
          tool: '<img src=x onerror=alert(3)>',
          group: 'analytics',
          provenance: 'observed',
          evidence: '" onclick="alert(4)',
        },
      ],
      adLibraries: {
        metaAdLibrary: 'javascript:alert(5)',
        googleAdsTransparency: 'https://adstransparency.google.com/?domain=test.com',
        linkedinAdLibrary: 'https://www.linkedin.com/ad-library/search?keyword=test',
      },
      sitemapVelocity: { months: [{ month: '2026-03', count: 12 }] },
    };

    const html = renderHtmlReport(payload);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toMatch(/<script\b[^>]*src=/i);
    expect(html).not.toMatch(/<link\b[^>]*href=["']https?:/i);
    expect(html).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\b/);

    const md = renderMarkdownReport(payload);
    expect(md).toContain('[observed]');
  });
});

describe('growth CLI command handlers & symlink safety', () => {
  test('CLI actions run offline and reject symlink inputs/outputs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-growth-test-'));
    try {
      const htmlPath = path.join(tmpDir, 'page.html');
      const outPath = path.join(tmpDir, 'audit.json');
      fs.writeFileSync(
        htmlPath,
        '<html><head><title>T</title></head><body><h1>Seamless platform</h1><p>€0 fees and 99.9% SLA.</p></body></html>',
        'utf8'
      );

      const logs = [];
      const origLog = console.log;
      console.log = (msg) => logs.push(msg);
      try {
        await growthCommand.action('audit-page', [htmlPath], {
          json: true,
          out: outPath,
          lang: 'en',
        });
      } finally {
        console.log = origLog;
      }

      expect(process.exitCode).toBe(0);
      const written = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      expect(written.strongProofs.some((p) => p.value === '€0')).toBe(true);

      const reportHtmlPath = path.join(tmpDir, 'report.html');
      console.log = () => {};
      try {
        await growthCommand.action('report', [outPath], { out: reportHtmlPath, format: 'html' });
      } finally {
        console.log = origLog;
      }
      expect(fs.readFileSync(reportHtmlPath, 'utf8')).toContain('<!DOCTYPE html>');

      // Symlink input refusal (when platform allows creating symlink)
      const linkPath = path.join(tmpDir, 'link.html');
      let symlinkCreated = false;
      try {
        fs.symlinkSync(htmlPath, linkPath);
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }
      if (symlinkCreated) {
        const errLogs = [];
        console.log = (msg) => errLogs.push(msg);
        try {
          await growthCommand.action('audit-page', [linkPath], { json: true });
        } finally {
          console.log = origLog;
        }
        expect(process.exitCode).toBe(2);
      }
    } finally {
      process.exitCode = 0;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
