/**
 * CLI command `bmad-plus growth <action> [targets...]` for the Growth Intelligence Engine.
 * Actions: recon, audit-page, history, velocity, diff, adapter-plan, report.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  parseSitemapUrls,
  computeMonthlyVelocity,
  analyzeWaybackSnapshots,
  fetchWaybackHistory,
  fetchSitemapVelocity,
  runRecon,
} = require('../lib/growth-recon');
const { auditHtmlDocument, auditPageUrl } = require('../lib/growth-page-audit');
const { diffSnapshots, evaluateLaunchRadar } = require('../lib/growth-diff');
const { buildAdapterPlan } = require('../lib/intel-adapter');
const { renderMarkdownReport, renderHtmlReport } = require('../lib/growth-report');

const EXIT_OK = 0;
const EXIT_GATE_FAIL = 1;
const EXIT_USAGE = 2;

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

function assertRegularInput(filePath) {
  const abs = path.resolve(filePath);
  const stat = fs.lstatSync(abs);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Expected regular file (symlinks disallowed): ${abs}`);
  }
  return abs;
}

function assertSafeOutputDest(filePath) {
  const abs = path.resolve(filePath);
  if (fs.existsSync(abs)) {
    const stat = fs.lstatSync(abs);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing symbolic link output destination: ${abs}`);
    }
    if (stat.isDirectory()) {
      throw new Error(`Output destination is a directory: ${abs}`);
    }
  }
  return abs;
}

function readTextFile(filePath) {
  const abs = assertRegularInput(filePath);
  return fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
}

function readJsonFile(filePath) {
  return JSON.parse(readTextFile(filePath));
}

function writeOutFile(outPath, content) {
  const dest = assertSafeOutputDest(outPath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, 'utf8');
  return dest;
}

function emit(jsonMode, payload, textLines) {
  if (jsonMode) {
    console.log(JSON.stringify({ schemaVersion: 1, ...payload }, null, 2));
  } else {
    for (const line of textLines) console.log(line);
  }
}

function failUsage(jsonMode, message) {
  process.exitCode = EXIT_USAGE;
  if (jsonMode) {
    console.log(JSON.stringify({ schemaVersion: 1, ok: false, error: message }, null, 2));
  } else {
    console.error(`growth: ${message}`);
  }
}

async function handleRecon(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'recon requires a domain or URL');
  const result = await runRecon(targets[0], {
    includeCrt: Boolean(options.crt),
    includeWayback: Boolean(options.wayback),
    allowLocal: Boolean(options.allowLocal),
  });
  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify(result, null, 2)}\n`);
  }
  process.exitCode = EXIT_OK;
  emit(jsonMode, { action: 'recon', ok: true, result, written }, [
    `Recon ${result.target}: HTTP ${result.httpStatus ?? 'n/a'}, ${result.stack.length} stack signature(s), ${result.notes.length} unverified note(s).`,
  ]);
}

async function handleAuditPage(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'audit-page requires a URL or local .html path');
  const target = targets[0];
  let result;
  if (isHttpUrl(target)) {
    result = await auditPageUrl(target, {
      lang: options.lang || 'auto',
      allowLocal: Boolean(options.allowLocal),
    });
  } else {
    let html;
    try {
      html = readTextFile(target);
    } catch (err) {
      return failUsage(jsonMode, `cannot read HTML file "${target}": ${err.message}`);
    }
    result = auditHtmlDocument(html, {
      url: path.basename(target),
      lang: options.lang || 'auto',
    });
  }

  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify(result, null, 2)}\n`);
  }
  process.exitCode = EXIT_OK;
  emit(jsonMode, { action: 'audit-page', ok: true, result, written }, [
    `Page Audit (${result.url || target}): verdict=${result.verdict.status} (${result.verdict.score}/100), words=${result.verbosity.wordCount}, density=${result.density.sectionDensityScore}/100, aiSlop=${result.aiSlop.totalHits}, ghostwriter=${result.ghostwriterFindings.total}, proofs=${result.strongProofs.length}.`,
  ]);
}

async function handleHistory(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'history requires a domain/URL or CDX JSON file');
  const target = targets[0];
  let result;
  if (!isHttpUrl(target) && fs.existsSync(path.resolve(target))) {
    let rows;
    try {
      rows = readJsonFile(target);
    } catch (err) {
      return failUsage(jsonMode, `cannot read CDX JSON "${target}": ${err.message}`);
    }
    result = analyzeWaybackSnapshots(rows);
  } else {
    result = await fetchWaybackHistory(target, {
      allowLocal: Boolean(options.allowLocal),
    });
  }
  if (options.months) {
    const n = Number.parseInt(options.months, 10);
    if (Number.isInteger(n) && n > 0) {
      result = { ...result, months: result.months.slice(-n) };
    }
  }
  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify(result, null, 2)}\n`);
  }
  process.exitCode = EXIT_OK;
  emit(jsonMode, { action: 'history', ok: true, result, written }, [
    `Wayback History: ${result.totalSnapshots} snapshots, ${result.uniqueDigests} unique digests across ${result.months.length} month(s).`,
  ]);
}

async function handleVelocity(targets, options, jsonMode) {
  if (!targets.length) {
    return failUsage(jsonMode, 'velocity requires a sitemap URL or local .xml path');
  }
  const target = targets[0];
  let sitemap;
  let velocity;

  if (isHttpUrl(target)) {
    const res = await fetchSitemapVelocity(target, {
      allowLocal: Boolean(options.allowLocal),
    });
    sitemap = res.sitemap;
    velocity = res.velocity;
  } else {
    let xml;
    try {
      xml = readTextFile(target);
    } catch (err) {
      return failUsage(jsonMode, `cannot read sitemap file "${target}": ${err.message}`);
    }
    sitemap = parseSitemapUrls(xml);
    const entries = sitemap.type === 'sitemapindex' ? sitemap.sitemaps : sitemap.urls;
    velocity = computeMonthlyVelocity(entries);
  }

  if (options.months) {
    const n = Number.parseInt(options.months, 10);
    if (Number.isInteger(n) && n > 0) {
      velocity = { ...velocity, months: velocity.months.slice(-n) };
    }
  }

  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify({ sitemap, velocity }, null, 2)}\n`);
  }
  process.exitCode = EXIT_OK;
  emit(jsonMode, { action: 'velocity', ok: true, sitemap, velocity, written }, [
    `Sitemap Velocity (${sitemap.type}): ${velocity.totalEntries} entries, ${velocity.sections.length} section(s), ${velocity.months.length} month(s), ${velocity.spikes.length} spike(s).`,
  ]);
}

function handleDiff(options, jsonMode) {
  if (!options.old || !options.new) {
    return failUsage(jsonMode, 'diff requires --old <path> and --new <path>');
  }
  let oldSnap;
  let newSnap;
  try {
    oldSnap = readJsonFile(options.old);
    newSnap = readJsonFile(options.new);
  } catch (err) {
    return failUsage(jsonMode, `cannot read snapshot file: ${err.message}`);
  }
  const diff = diffSnapshots(oldSnap, newSnap);
  const launchRadar = evaluateLaunchRadar(diff);
  const payload = { ...diff, launchRadar };

  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify(payload, null, 2)}\n`);
  }
  process.exitCode = EXIT_OK;
  emit(jsonMode, { action: 'diff', ok: true, diff, launchRadar, written }, [
    `Diff (${diff.target || 'target'}): ${diff.categoriesChanged.length} changed signal(s) [${diff.categoriesChanged.join(', ') || 'none'}]; Launch Radar=${launchRadar.launchRadarAlert ? 'ALERT' : 'quiet'} (${launchRadar.severity}).`,
  ]);
}

function handleAdapterPlan(targets, options, jsonMode) {
  const adapters = options.adapters
    ? String(options.adapters)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : ['tier0'];
  const budgetCapUsd = options.budget !== undefined ? Number.parseFloat(options.budget) : 5;
  if (!Number.isFinite(budgetCapUsd) || budgetCapUsd < 0) {
    return failUsage(jsonMode, '--budget must be a non-negative number');
  }
  const targetsCount = targets.length > 0 ? targets.length : 1;
  let plan;
  try {
    plan = buildAdapterPlan({
      adapters,
      targetsCount,
      budgetCapUsd,
      approved: Boolean(options.approveBudget),
      consent: options.consent ? true : undefined,
    });
  } catch (err) {
    return failUsage(jsonMode, err.message);
  }

  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, `${JSON.stringify(plan, null, 2)}\n`);
  }
  process.exitCode = plan.allowed ? EXIT_OK : EXIT_GATE_FAIL;
  emit(jsonMode, { action: 'adapter-plan', ok: plan.allowed, plan, written }, [
    `Adapter Plan (${plan.allowed ? 'ALLOWED' : 'BLOCKED'}): calls=${plan.quote.plannedCalls}, est=$${plan.quote.estimatedUsd.toFixed(2)}, cap=$${plan.budgetCapUsd.toFixed(2)} — ${plan.reason}`,
  ]);
}

function handleReport(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'report requires an input JSON file');
  let data;
  try {
    data = readJsonFile(targets[0]);
  } catch (err) {
    return failUsage(jsonMode, `cannot read report input "${targets[0]}": ${err.message}`);
  }
  const inferredFormat = options.format || (/\.html?$/i.test(options.out || '') ? 'html' : 'md');
  const format = String(inferredFormat).toLowerCase();
  if (format !== 'md' && format !== 'html' && format !== 'json') {
    return failUsage(jsonMode, '--format must be md, html, or json');
  }

  const rendered =
    format === 'html'
      ? renderHtmlReport(data)
      : format === 'json'
        ? `${JSON.stringify(data, null, 2)}\n`
        : renderMarkdownReport(data);

  let written = null;
  if (options.out) {
    written = writeOutFile(options.out, rendered);
  }
  process.exitCode = EXIT_OK;
  if (jsonMode) {
    emit(true, { action: 'report', ok: true, format, written, length: rendered.length }, []);
  } else if (written) {
    console.log(`Report written (${format}): ${written}`);
  } else {
    console.log(rendered);
  }
}

async function action(subcommand, targets = [], options = {}) {
  const jsonMode = Boolean(options.json);
  const targetList = Array.isArray(targets) ? targets : targets ? [targets] : [];

  try {
    switch (subcommand) {
      case 'recon':
        return await handleRecon(targetList, options, jsonMode);
      case 'audit-page':
        return await handleAuditPage(targetList, options, jsonMode);
      case 'history':
        return await handleHistory(targetList, options, jsonMode);
      case 'velocity':
        return await handleVelocity(targetList, options, jsonMode);
      case 'diff':
        return handleDiff(options, jsonMode);
      case 'adapter-plan':
        return handleAdapterPlan(targetList, options, jsonMode);
      case 'report':
        return handleReport(targetList, options, jsonMode);
      default:
        return failUsage(
          jsonMode,
          `unknown action "${subcommand}". Expected: recon, audit-page, history, velocity, diff, adapter-plan, report`
        );
    }
  } catch (err) {
    process.exitCode = EXIT_GATE_FAIL;
    emit(jsonMode, { action: subcommand, ok: false, error: err.message }, [
      `growth ${subcommand} failed: ${err.message}`,
    ]);
  }
}

module.exports = {
  command: 'growth <action> [targets...]',
  description:
    'Growth Intelligence Engine: recon, audit-page, history, velocity, diff, adapter-plan, report',
  options: [
    ['--json', 'Emit machine-readable JSON output'],
    ['--out <path>', 'Output file path'],
    ['--format <md|html|json>', 'Output format for report (md, html, json)'],
    ['--lang <en|fr>', 'Language for page audit (en, fr, auto)'],
    ['--adapters <list>', 'Comma-separated intel adapter IDs'],
    ['--budget <usd>', 'Budget cap in USD for adapter-plan (default 5)'],
    ['--approve-budget', 'Approve paid adapter plan exceeding budget cap'],
    ['--consent', 'Confirm explicit user/owner consent for Tier 1/2 adapters'],
    ['--months <n>', 'Limit timeline output to the most recent N months'],
    ['--old <path>', 'Old snapshot JSON file path for diff'],
    ['--new <path>', 'New snapshot JSON file path for diff'],
    ['--crt', 'Include crt.sh subdomain lookup in recon'],
    ['--wayback', 'Include Wayback CDX snapshot summary in recon'],
    ['--allow-local', 'Allow loopback/private IP targets (testing only)'],
  ],
  action,
};
