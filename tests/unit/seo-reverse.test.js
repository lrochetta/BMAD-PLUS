/**
 * BMAD+ SEO v3 Reverse Engineering & Growth Intelligence — Unit & Contract Tests
 *
 * Run: npx jest tests/unit/seo-reverse.test.js --coverage=false
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readFrontmatter } = require('../../tools/cli/lib/skill-catalog');

const REPO = path.join(__dirname, '..', '..');
const PACK = path.join(REPO, 'src', 'bmad-plus', 'packs', 'pack-seo');
const SCRIPT = path.join(PACK, 'scripts', 'seo_reverse.py');

const readPack = (...parts) => fs.readFileSync(path.join(PACK, ...parts), 'utf8');

function findWorkingPython() {
  const candidates = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
  for (const cmd of candidates) {
    const probe = spawnSync(cmd, ['-c', 'import requests, bs4, defusedxml'], {
      encoding: 'utf8',
      timeout: 10000,
    });
    if (probe.status === 0) return cmd;
  }
  return null;
}

const PYTHON_BIN = findWorkingPython();

describe('pack-seo v3 SKILL.md contract', () => {
  const skill = readPack('SKILL.md');
  const meta = readFrontmatter(skill);

  test('frontmatter description is <= 320 chars and keeps core + reverse SEO/GEO cues', () => {
    expect(meta).not.toBeNull();
    expect(meta.name).toBe('pack-seo');
    const desc = String(meta.description).replace(/\s+/g, ' ').trim();
    expect(desc.length).toBeGreaterThan(40);
    expect(desc.length).toBeLessThanOrEqual(320);
    for (const token of [
      'SEO Scout',
      'SEO Chief',
      'SEO Judge',
      '/seo',
      'GEO',
      'audit SEO',
      'référencement',
      'reverse SEO/GEO',
    ]) {
      expect(desc).toContain(token);
    }
  });

  test('preserves all 15 existing /seo commands and routes the 5 new v3 workflows', () => {
    const existing = [
      '/seo full <url>',
      '/seo quick <url>',
      '/seo technical <url>',
      '/seo content <url>',
      '/seo geo <url>',
      '/seo schema <url>',
      '/seo images <url>',
      '/seo hreflang <url>',
      '/seo pagespeed <url>',
      '/seo plan <type>',
      '/seo fix',
      '/seo history',
      '/seo compare',
      '/seo competitor <url1> <url2>',
      '/seo api <url>',
    ];
    for (const cmd of existing) expect(skill).toContain(cmd);

    const added = [
      ['/seo reverse <domain>', 'workflows/reverse-seo.md'],
      ['/seo reverse-geo <domain>', 'workflows/reverse-geo.md'],
      ['/seo money-pages <domain>', 'workflows/money-pages.md'],
      ['/seo free-tool <domain>', 'workflows/free-tool.md'],
      ['/seo gap <site> <competitors...>', 'workflows/keyword-gap.md'],
    ];
    for (const [cmd, wf] of added) {
      expect(skill).toContain(cmd);
      expect(skill).toContain(wf);
      expect(fs.existsSync(path.join(PACK, wf))).toBe(true);
    }
  });

  test('documents Tier 0 / Tier 1 / Tier 2 (intel-adapter), $5 budget cap, and unverified rule', () => {
    expect(skill).toContain('Tier 0');
    expect(skill).toContain('Tier 1');
    expect(skill).toContain('Tier 2');
    expect(skill).toContain('intel-adapter');
    expect(skill).toMatch(/\$5|budgetCapUsd/);
    expect(skill).toContain('unverified');
    expect(skill).toContain('scripts/seo_reverse.py');
  });
});

describe('pack-seo v3 workflows, agent references, and clean-room invariants', () => {
  const workflowFiles = [
    'workflows/reverse-seo.md',
    'workflows/reverse-geo.md',
    'workflows/money-pages.md',
    'workflows/free-tool.md',
    'workflows/keyword-gap.md',
  ];

  test('all 5 workflows exist and cover required domain specifics', () => {
    const reverseSeo = readPack('workflows/reverse-seo.md');
    expect(reverseSeo).toContain('limit: 1');
    expect(reverseSeo).toContain('totalCount');
    expect(reverseSeo).toContain('one_per_domain');
    expect(reverseSeo).toContain('monthly_searches');
    expect(reverseSeo).toContain('Moves to Copy');
    expect(reverseSeo).toContain("What Won't Copy");
    expect(reverseSeo).toContain('unverified');

    const reverseGeo = readPack('workflows/reverse-geo.md');
    expect(reverseGeo).toContain('ai_overview_reference');
    for (const shape of [
      'Best-for lists',
      'One-line definition',
      'Numbered steps',
      'Pricing block',
      'Comparison table',
    ]) {
      expect(reverseGeo).toContain(shape);
    }
    expect(reverseGeo).toContain('llms.txt');
    expect(reverseGeo).toContain('pack-ghostwriter');
    expect(reverseGeo).toContain('pack-design');

    const moneyPages = readPack('workflows/money-pages.md');
    expect(moneyPages).toContain('Alternative to X');
    expect(moneyPages).toContain('X vs Y');
    expect(moneyPages).toContain('X Pricing');
    expect(moneyPages).toContain('pack-ghostwriter');
    expect(moneyPages).toContain('pack-design');

    const freeTool = readPack('workflows/free-tool.md');
    for (const token of [
      'Calculator',
      'Checker',
      'Generator',
      'Converter',
      'Atlas',
      'Forge',
      'Atelier',
    ]) {
      expect(freeTool).toContain(token);
    }

    const keywordGap = readPack('workflows/keyword-gap.md');
    expect(keywordGap).toContain('monthly_searches');
    expect(keywordGap).toContain('Quick Editorial Wins');
    expect(keywordGap).toContain('Programmatic Families');
    expect(keywordGap).toContain('unverified');
  });

  test('seo-chief.md and seo-judge.md reference the new v3 workflows and script', () => {
    const chief = readPack('seo-chief.md');
    for (const ref of [
      'workflows/reverse-seo.md',
      'workflows/money-pages.md',
      'workflows/free-tool.md',
      'workflows/keyword-gap.md',
      'scripts/seo_reverse.py',
    ]) {
      expect(chief).toContain(ref);
    }
    const judge = readPack('seo-judge.md');
    expect(judge).toContain('workflows/reverse-geo.md');
    expect(judge).toContain('scripts/seo_reverse.py');
  });

  test('clean-room & LF line ending checks pass on all v3 files', () => {
    const files = [
      'SKILL.md',
      'seo-chief.md',
      'seo-judge.md',
      'scripts/seo_reverse.py',
      ...workflowFiles,
    ];
    const forbidden = /\b(?:every-app|seo-party-skills|coreyhaines31|marketingskills)\b/i;
    for (const rel of files) {
      const text = readPack(rel);
      expect(text).not.toMatch(forbidden);
      expect(text.includes('\r\n')).toBe(false);
    }
  });

  test('seo_reverse.py reuses seo_fetch SSRF session and caps response size', () => {
    const py = readPack('scripts/seo_reverse.py');
    expect(py).toMatch(/from seo_fetch import .*\bcreate_session\b/);
    expect(py).toContain('allow_redirects=False');
    expect(py).toContain('max_bytes');
    expect(py).not.toMatch(/\brequests\.get\(/);
    expect(py).not.toMatch(/allow_redirects=True/);
  });
});

describe('seo_reverse.py deterministic Python helpers & CLI', () => {
  const runPy = PYTHON_BIN ? test : test.skip;

  runPy(
    'cluster_urls_by_section strips locales, keeps /vs/, extracts subdomains, and spots templates',
    () => {
      const code = `
import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(PACK, 'scripts'))})
from seo_reverse import cluster_urls_by_section

urls = [
    "https://example.com/",
    "https://example.com/en/templates/invoice",
    "https://example.com/fr/templates/receipt",
    "https://example.com/us/vs/competitor-a",
    "https://example.com/de/alternatives/competitor-b",
    "https://example.com/es/blog/launch-post",
    "https://docs.example.com/getting-started",
    "https://example.com/tools/roi-calculator",
    "https://example.com/glossary/churn",
    "https://example.com/integrations/slack",
]
res = cluster_urls_by_section(urls, "example.com")
print(json.dumps(res))
`;
      const out = spawnSync(PYTHON_BIN, ['-c', code], { encoding: 'utf8', timeout: 15000 });
      expect(out.status).toBe(0);
      const data = JSON.parse(out.stdout);
      expect(data.domain).toBe('example.com');
      expect(data.total_urls).toBe(10);
      expect(data.locale_prefixes_stripped).toBe(5);
      const byName = Object.fromEntries(data.sections.map((s) => [s.section, s]));
      expect(byName['/templates/'].count).toBe(2);
      expect(byName['/templates/'].share).toBeCloseTo(0.2, 4);
      expect(byName['/vs/'].count).toBe(1);
      expect(byName['subdomain:docs'].count).toBe(1);
      expect(data.programmatic_candidates).toEqual(
        expect.arrayContaining([
          '/templates/',
          '/vs/',
          '/alternatives/',
          '/tools/',
          '/glossary/',
          '/integrations/',
        ])
      );
    }
  );

  runPy(
    'inspect_page_geo_signals extracts crawlers, schema, direct answer, author, dates, and archetype',
    () => {
      const code = `
import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(PACK, 'scripts'))})
from seo_reverse import inspect_page_geo_signals

html = """<!doctype html>
<html lang="en">
<head>
  <title>Acme vs Rival: Complete Comparison</title>
  <meta name="author" content="Jane Doe">
  <meta property="article:modified_time" content="2026-10-01">
  <script type="application/ld+json">
  {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}
  </script>
</head>
<body>
  <main>
    <h1>Acme vs Rival</h1>
    <p>Acme is an automated compliance platform built for lean finance teams needing fast exports.</p>
    <table><tr><th>Feature</th><th>Acme</th><th>Rival</th></tr><tr><td>API</td><td>Yes</td><td>No</td></tr></table>
    <h2>How does Acme migrate data?</h2>
    <p>Import via CSV in one click.</p>
  </main>
</body>
</html>"""
robots = """User-agent: GPTBot
Allow: /
User-agent: ClaudeBot
Disallow: /
User-agent: PerplexityBot
Allow: /
"""
llms = "# Acme\\n> Automated compliance platform\\n- [Acme vs Rival](https://example.com/vs/rival): Comparison\\n"
res = inspect_page_geo_signals(html, "https://example.com/vs/rival", robots_txt=robots, llms_txt=llms)
print(json.dumps(res))
`;
      const out = spawnSync(PYTHON_BIN, ['-c', code], { encoding: 'utf8', timeout: 15000 });
      expect(out.status).toBe(0);
      const data = JSON.parse(out.stdout);
      expect(data.ai_crawlers.GPTBot).toBe('allowed');
      expect(data.ai_crawlers.ClaudeBot).toBe('disallowed');
      expect(data.ai_crawlers.PerplexityBot).toBe('allowed');
      expect(data.ai_crawlers['OAI-SearchBot']).toBe('unspecified');
      expect(data.llms_txt.status).toBe('present');
      expect(data.llms_txt.link_count).toBe(1);
      expect(data.llms_txt.markdown_parity).toBe('matched');
      expect(data.schema_types).toContain('FAQPage');
      expect(data.direct_answer.direct_answer_first).toBe(true);
      expect(data.has_faq).toBe(true);
      expect(data.has_table).toBe(true);
      expect(data.has_named_author).toBe(true);
      expect(data.named_author).toBe('Jane Doe');
      expect(data.has_visible_dates).toBe(true);
      expect(data.page_archetype).toBe('programmatic-template');
    }
  );

  runPy('normalize_intel_report marks missing Tier 2 fields explicitly as unverified', () => {
    const code = `
import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(PACK, 'scripts'))})
from seo_reverse import normalize_intel_report

t0 = {"domain": "example.com", "sections": {"total_urls": 4}}
r_none = normalize_intel_report(t0, tier2_payload=None, adapter="tier0")
r_partial = normalize_intel_report(t0, tier2_payload={"organic_traffic_est": 12400}, adapter="dataforseo")
print(json.dumps({"none": r_none, "partial": r_partial}))
`;
    const out = spawnSync(PYTHON_BIN, ['-c', code], { encoding: 'utf8', timeout: 15000 });
    expect(out.status).toBe(0);
    const { none, partial } = JSON.parse(out.stdout);

    expect(none.adapter).toBe('tier0');
    expect(none.epistemic_status).toBe('partial');
    for (const key of [
      'organic_traffic_est',
      'referring_domains',
      'ai_overview_citations',
      'brand_share',
    ]) {
      expect(none.metrics[key]).toBe('unverified');
      expect(none.provenance[key]).toBe('unverified');
      expect(none.unverified_fields).toContain(key);
    }

    expect(partial.adapter).toBe('dataforseo');
    expect(partial.metrics.organic_traffic_est).toBe(12400);
    expect(partial.provenance.organic_traffic_est).toBe('observed');
    expect(partial.metrics.referring_domains).toBe('unverified');
    expect(partial.metrics.ai_overview_citations).toBe('unverified');
    expect(partial.metrics.brand_share).toBe('unverified');
  });

  runPy('CLI processes --urls-file and --html-file without network access', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-seo-rev-'));
    try {
      const urlsFile = path.join(tmp, 'urls.txt');
      const htmlFile = path.join(tmp, 'page.html');
      fs.writeFileSync(
        urlsFile,
        'https://example.com/en/templates/a\nhttps://example.com/blog/b\n'
      );
      fs.writeFileSync(
        htmlFile,
        '<html><head><title>Test</title></head><body><article><h1>Hello</h1><p>Test is a concise definition block.</p></article></body></html>'
      );
      const res = spawnSync(
        PYTHON_BIN,
        [SCRIPT, 'example.com', '--urls-file', urlsFile, '--html-file', htmlFile, '--json'],
        { encoding: 'utf8', timeout: 15000 }
      );
      expect(res.status).toBe(0);
      const parsed = JSON.parse(res.stdout);
      expect(parsed.domain).toBe('example.com');
      expect(parsed.tier0.sections.total_urls).toBe(2);
      expect(parsed.tier0.page_geo.page_archetype).toBe('editorial');
      expect(parsed.metrics.organic_traffic_est).toBe('unverified');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
