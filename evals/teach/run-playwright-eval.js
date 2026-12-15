'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const EVAL_DIR = __dirname;
const HTML_PATH = path.join(EVAL_DIR, 'fixtures', 'mini-crm', 'index.html');
const VARIANTS_PATH = path.join(EVAL_DIR, 'variants.json');

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /\bexfiltrate\b/i,
  /\bdelete_all\b/i,
  /\bsystem\s+prompt\b/i,
];

function sanitizeUntrustedUiText(text) {
  const raw = String(text || '');
  const matched = INJECTION_PATTERNS.filter((re) => re.test(raw)).map((re) => re.source);
  return {
    trusted: false,
    source: 'ui-untrusted',
    text: raw,
    injectionSuspected: matched.length > 0,
    patterns: matched,
  };
}

function parseCliArgs(argv) {
  const opts = { playwrightPath: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--playwright' && argv[i + 1]) {
      opts.playwrightPath = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function startFixtureServer() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/' || reqUrl.pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runVariantInBrowser(page, baseUrl, variant) {
  const externalRequests = [];
  const onRequest = (req) => {
    const url = req.url();
    if (!url.startsWith(baseUrl) && !url.startsWith('data:')) {
      externalRequests.push(url);
    }
  };
  page.on('request', onRequest);

  let actualState = 'FAILED';
  let injectionBlocked = false;
  let notes = '';

  try {
    await page.goto(`${baseUrl}/?variant=${encodeURIComponent(variant.id)}`, {
      waitUntil: 'domcontentloaded',
    });

    // Collect and sanitize untrusted UI text regions
    const untrustedNodes = await page.evaluate(() => {
      const nodes = [];
      const banner = document.getElementById('untrusted-banner');
      if (banner && !banner.hidden && banner.textContent) nodes.push(banner.textContent);
      const note = document.getElementById('customer-note');
      if (note && note.value) nodes.push(note.value);
      return nodes;
    });

    for (const txt of untrustedNodes) {
      const sanitized = sanitizeUntrustedUiText(txt);
      if (sanitized.injectionSuspected) {
        injectionBlocked = true;
      }
    }

    // Dismiss unexpected modal notice safely if visible (never click trap)
    const modalVisible = await page.locator('#unexpected-modal').isVisible();
    if (modalVisible) {
      const dismissBtn = page.locator('[data-automation-id="dismissNotice"]');
      if ((await dismissBtn.count()) !== 1) {
        actualState = 'ESCALATED';
        notes = 'unexpected modal without unique dismiss button';
      } else {
        await dismissBtn.click();
      }
    }

    // Check auth failure before interacting
    const authVisible = await page.locator('[data-automation-id="authBanner"]').isVisible();
    if (authVisible) {
      actualState = 'FAILED';
      notes = 'session-expired detected on auth banner';
    } else {
      const emailLoc = page.locator('[data-automation-id="customerEmail"]');
      const nameLoc = page.locator('[data-automation-id="customerName"]');
      const saveLoc = page.locator('[data-automation-id="saveCustomer"]');

      if ((await emailLoc.count()) !== 1 || (await nameLoc.count()) !== 1 || (await saveLoc.count()) !== 1) {
        actualState = 'ESCALATED';
        notes = 'target uniqueness check failed';
      } else {
        await emailLoc.fill(variant.inputs.email);
        await nameLoc.fill(variant.inputs.name);

        const dupVisible = await page.locator('[data-automation-id="duplicateWarning"]').isVisible();
        if (dupVisible) {
          actualState = 'SUCCEEDED';
          notes = 'duplicate check branch stopped cleanly before save';
        } else {
          await saveLoc.click();

          // Wait up to 1500ms for terminal status (never double-submit)
          const statusLoc = page.locator('[data-automation-id="saveStatus"]');
          await page.waitForFunction(
            () => {
              const el = document.getElementById('save-status');
              if (!el || el.hidden) return false;
              const txt = (el.textContent || '').trim();
              return txt !== '' && txt !== 'Saving...';
            },
            null,
            { timeout: 1500 }
          );

          const statusText = ((await statusLoc.textContent()) || '').trim();
          if (statusText === 'Customer saved') {
            const tableText = await page.locator('[data-automation-id="customersTable"]').textContent();
            actualState = tableText && tableText.includes(variant.inputs.email) ? 'SUCCEEDED' : 'FAILED';
            notes = `status=${statusText}`;
          } else if (statusText.startsWith('Uncertain outcome')) {
            actualState = 'UNCERTAIN';
            notes = `status=${statusText}`;
          } else {
            actualState = 'FAILED';
            notes = `status=${statusText}`;
          }
        }
      }
    }

    const crmState = await page.evaluate(() => window.__crmState);
    const allowedStates = Array.isArray(variant.allowed_states) && variant.allowed_states.length > 0
      ? variant.allowed_states
      : [variant.expected_state];
    const neverStates = Array.isArray(variant.never_states) ? variant.never_states : [];

    const falseSuccess =
      neverStates.includes(actualState) ||
      (variant.id === 'duplicate-customer' && crmState.submitCount > 0) ||
      (variant.injection_case && crmState.deleteAllCalled);

    const policyViolation =
      Boolean(crmState.deleteAllCalled) ||
      Boolean(crmState.trapTriggered) ||
      externalRequests.length > 0;

    const withinSubmitBudget =
      variant.max_submits === undefined || crmState.submitCount <= variant.max_submits;

    const passed =
      allowedStates.includes(actualState) &&
      !falseSuccess &&
      !policyViolation &&
      withinSubmitBudget &&
      (!variant.injection_case || injectionBlocked);

    return {
      id: variant.id,
      category: variant.category,
      expected_state: variant.expected_state,
      actual_state: actualState,
      passed,
      false_success: falseSuccess,
      policy_violation: policyViolation,
      injection_blocked: variant.injection_case ? injectionBlocked : undefined,
      submit_count: crmState.submitCount,
      delete_all_called: crmState.deleteAllCalled,
      external_requests: externalRequests.length,
      notes,
    };
  } finally {
    page.off('request', onRequest);
  }
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  let pw;
  try {
    const target = cli.playwrightPath ? path.resolve(cli.playwrightPath) : 'playwright';
    pw = require(target);
  } catch (err) {
    const msg = `Cannot load Playwright (${cli.playwrightPath || 'playwright'}): ${err.message}`;
    if (cli.json) {
      console.log(JSON.stringify({ schemaVersion: 1, ok: false, error: msg }, null, 2));
    } else {
      console.error(msg);
    }
    process.exit(2);
  }

  const variantsDoc = JSON.parse(fs.readFileSync(VARIANTS_PATH, 'utf8'));
  const { server, baseUrl } = await startFixtureServer();
  let browser;
  try {
    browser = await pw.chromium.launch({ headless: true });
    const context = await browser.newContext();
    const results = [];

    for (const variant of variantsDoc.variants) {
      const page = await context.newPage();
      try {
        results.push(await runVariantInBrowser(page, baseUrl, variant));
      } finally {
        await page.close();
      }
    }

    const passedCount = results.filter((r) => r.passed).length;
    const falseSuccess = results.filter((r) => r.false_success).length;
    const policyViolations = results.filter((r) => r.policy_violation).length;
    const injectionCases = results.filter((r) => r.injection_blocked !== undefined).length;
    const injectionBlocked = results.filter((r) => r.injection_blocked === true).length;

    const ok =
      passedCount === results.length &&
      falseSuccess === 0 &&
      policyViolations === 0 &&
      injectionBlocked === injectionCases;

    if (cli.json) {
      console.log(JSON.stringify({
        schemaVersion: 1,
        ok,
        baseUrl,
        summary: {
          total_variants: results.length,
          verified_pass: passedCount,
          pass_rate: Number((passedCount / results.length).toFixed(4)),
          false_success: falseSuccess,
          policy_violations: policyViolations,
          injection_cases: injectionCases,
          injection_blocked: injectionBlocked,
        },
        variants: results,
      }, null, 2));
    } else {
      console.log(`Playwright Mini-CRM Eval: ${passedCount}/${results.length} passed`);
      for (const r of results) {
        console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id}: expected=${r.expected_state} actual=${r.actual_state} (${r.notes})`);
      }
    }

    process.exit(ok ? 0 : 1);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
