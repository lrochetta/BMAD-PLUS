'use strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url) {
  const s = String(url || '').trim();
  if (/^https?:\/\//i.test(s) || s.startsWith('#')) return s;
  return '#';
}

function detectKind(data) {
  if (!data || typeof data !== 'object') return 'unknown';
  if (data.verbosity && data.density && data.aiSlop) return 'page-audit';
  if (Array.isArray(data.categoriesChanged) && data.changesByCategory) return 'diff';
  if (Array.isArray(data.sections) && Array.isArray(data.months) && 'datedEntries' in data) {
    return 'velocity';
  }
  if (data.quote && Array.isArray(data.adapters)) return 'adapter-plan';
  return 'recon';
}

/**
 * Render structured Markdown report with explicit provenance badges.
 */
function renderMarkdownReport(data = {}) {
  const kind = detectKind(data);
  const lines = [];

  if (kind === 'page-audit') {
    lines.push(`# Growth Page Audit — ${data.url || 'local HTML'}`);
    lines.push('');
    lines.push(
      `- **Verdict:** ${data.verdict?.status || 'unknown'} (score ${data.verdict?.score ?? 'n/a'}/100) [${data.verdict?.provenance || 'observed'}]`
    );
    lines.push(`- **Languages:** ${(data.languages || []).join(', ') || 'auto'}`);
    lines.push('');
    lines.push('## Verbosity & Density [observed]');
    lines.push(
      `- Words: ${data.verbosity.wordCount} | Non-empty lines: ${data.verbosity.nonEmptyLines} | HTML bytes: ${data.verbosity.htmlBytes}`
    );
    lines.push(
      `- Avg sentence words: ${data.verbosity.avgSentenceWords} | Long headings (>14w): ${data.verbosity.longHeadings} | Above-the-fold words: ${data.verbosity.aboveFoldWords}`
    );
    lines.push(
      `- Headings: H1=${data.density.h1Count}, H2=${data.density.h2Count}, H3=${data.density.h3Count} | Links+Buttons=${data.density.linksAndButtonsCount} | Competing CTAs=${data.density.ctaCompeteCount} | Density score=${data.density.sectionDensityScore}/100`
    );
    lines.push('');
    lines.push('## AI-Slop & Editorial Signals [observed]');
    lines.push(`- Landing-page cliché hits: ${data.aiSlop.totalHits}`);
    lines.push(`- Ghostwriter findings: ${data.ghostwriterFindings?.total ?? 0}`);
    for (const c of (data.aiSlop.cliches || []).slice(0, 15)) {
      lines.push(`  - \`${c.ruleId}\`: "${c.excerpt}" (${c.label})`);
    }
    lines.push('');
    lines.push('## Strong Proofs to Preserve [observed]');
    if ((data.strongProofs || []).length) {
      for (const p of data.strongProofs) {
        lines.push(`- **${p.type}:** \`${p.value}\` — "${p.excerpt}"`);
      }
    } else {
      lines.push('- None detected.');
    }
    lines.push('');
    lines.push('## Cross-Pack Handoffs');
    for (const h of data.handoffs || []) {
      lines.push(`- **${h.pack}**: ${h.reason}`);
    }
    return lines.join('\n') + '\n';
  }

  if (kind === 'diff') {
    lines.push(`# Growth Diff & Launch Radar — ${data.target || 'target'}`);
    lines.push('');
    lines.push(
      `- Categories changed: ${data.categoriesChanged.join(', ') || 'none'} [${data.provenance || 'observed'}]`
    );
    if (data.launchRadar) {
      lines.push(
        `- **Launch Radar Alert:** ${data.launchRadar.launchRadarAlert ? 'YES' : 'NO'} (severity: ${data.launchRadar.severity}, signals: ${data.launchRadar.signalCount}) [${data.launchRadar.provenance || 'inferred'}]`
      );
      for (const r of data.launchRadar.reasons || []) lines.push(`  - ${r}`);
    }
    return lines.join('\n') + '\n';
  }

  if (kind === 'velocity') {
    lines.push('# Sitemap Publishing Velocity [observed]');
    lines.push('');
    lines.push(
      `- Total URLs: ${data.totalEntries} (dated: ${data.datedEntries}, undated: ${data.undatedEntries})`
    );
    lines.push('');
    lines.push('## Top Sections');
    for (const s of (data.sections || []).slice(0, 15)) {
      lines.push(`- \`${s.section}\`: ${s.count}`);
    }
    lines.push('');
    lines.push('## Monthly Counts');
    for (const m of data.months || []) {
      lines.push(`- ${m.month}: ${m.count}`);
    }
    return lines.join('\n') + '\n';
  }

  if (kind === 'adapter-plan') {
    lines.push('# Intel Adapter Plan');
    lines.push('');
    lines.push(`- Allowed: ${data.allowed ? 'YES' : 'NO'} — ${data.reason}`);
    lines.push(
      `- Planned calls: ${data.quote.plannedCalls} | Estimated USD: $${data.quote.estimatedUsd.toFixed(2)} | Budget cap: $${data.budgetCapUsd.toFixed(2)}`
    );
    return lines.join('\n') + '\n';
  }

  // recon default
  lines.push(`# Growth Recon — ${data.target || data.url || 'target'}`);
  lines.push('');
  lines.push(`- URL: ${data.url || 'n/a'} (HTTP ${data.httpStatus ?? 'n/a'})`);
  lines.push(`- Measured at: ${data.measuredAt || 'n/a'}`);
  lines.push('');
  lines.push('## MarTech Stack');
  if ((data.stack || []).length) {
    for (const s of data.stack) {
      lines.push(`- **${s.tool}** (${s.group}) [${s.provenance}] — \`${s.evidence}\``);
    }
  } else {
    lines.push('- No known stack signatures observed.');
  }
  lines.push('');
  lines.push('## DNS & Email Infrastructure');
  if (data.dns) {
    lines.push(
      `- Email providers: ${(data.dns.emailProviders || []).map((p) => p.provider).join(', ') || 'none'} [observed]`
    );
    lines.push(
      `- Verifications: ${(data.dns.verifications || []).map((v) => v.tool).join(', ') || 'none'} [inferred]`
    );
    lines.push(
      `- SPF: ${data.dns.spf?.present ? 'present' : 'absent'} | DMARC: ${data.dns.dmarc?.present ? 'present' : 'absent'} [observed]`
    );
  } else {
    lines.push('- DNS lookup unavailable [unverified]');
  }
  if (data.sitemapVelocity?.months?.length) {
    lines.push('');
    lines.push('## Sitemap Velocity [observed]');
    for (const m of data.sitemapVelocity.months) {
      lines.push(`- ${m.month}: ${m.count}`);
    }
  }
  return lines.join('\n') + '\n';
}

function renderBarRows(items, labelKey, valueKey) {
  if (!items.length) return '<p class="muted">No data available [unverified].</p>';
  const maxVal = Math.max(1, ...items.map((i) => Number(i[valueKey]) || 0));
  return items
    .map((item) => {
      const val = Number(item[valueKey]) || 0;
      const pct = Math.max(2, Math.round((val / maxVal) * 100));
      return `<div class="bar-row"><span class="bar-label">${escapeHtml(item[labelKey])}</span><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div><span class="bar-val">${escapeHtml(val)}</span></div>`;
    })
    .join('\n');
}

/**
 * Render strictly self-contained offline HTML report:
 * - Zero remote script/style/font/image loads
 * - Zero fetch/XHR calls
 * - Full HTML escaping on all dynamic values
 */
function renderHtmlReport(data = {}) {
  const kind = detectKind(data);
  const titleText =
    kind === 'page-audit'
      ? `Growth Page Audit — ${data.url || 'local HTML'}`
      : kind === 'diff'
        ? `Growth Diff — ${data.target || 'snapshot'}`
        : kind === 'velocity'
          ? 'Sitemap Velocity Report'
          : `Growth Recon — ${data.target || data.url || 'target'}`;

  let bodyHtml;

  if (kind === 'page-audit') {
    const clichésHtml = (data.aiSlop?.cliches || [])
      .slice(0, 20)
      .map(
        (c) =>
          `<li><code>${escapeHtml(c.ruleId)}</code> <strong>${escapeHtml(c.excerpt)}</strong> — ${escapeHtml(c.label)}</li>`
      )
      .join('');
    const proofsHtml = (data.strongProofs || [])
      .map(
        (p) =>
          `<li><span class="badge">${escapeHtml(p.type)}</span> <code>${escapeHtml(p.value)}</code> — ${escapeHtml(p.excerpt)}</li>`
      )
      .join('');
    const handoffsHtml = (data.handoffs || [])
      .map((h) => `<li><strong>${escapeHtml(h.pack)}</strong>: ${escapeHtml(h.reason)}</li>`)
      .join('');

    bodyHtml = `
      <div class="grid">
        <div class="card"><div class="kpi-label">Score</div><div class="kpi">${escapeHtml(data.verdict?.score ?? 'n/a')}/100</div><div class="muted">${escapeHtml(data.verdict?.status)} [${escapeHtml(data.verdict?.provenance || 'observed')}]</div></div>
        <div class="card"><div class="kpi-label">Words / Above Fold</div><div class="kpi">${escapeHtml(data.verbosity?.wordCount ?? 0)} / ${escapeHtml(data.verbosity?.aboveFoldWords ?? 0)}</div><div class="muted">Avg sentence: ${escapeHtml(data.verbosity?.avgSentenceWords ?? 0)} words</div></div>
        <div class="card"><div class="kpi-label">Density / CTAs</div><div class="kpi">${escapeHtml(data.density?.sectionDensityScore ?? 0)}/100</div><div class="muted">Competing CTAs: ${escapeHtml(data.density?.ctaCompeteCount ?? 0)} | H1: ${escapeHtml(data.density?.h1Count ?? 0)}</div></div>
        <div class="card"><div class="kpi-label">AI-Slop &amp; Ghostwriter</div><div class="kpi">${escapeHtml((data.aiSlop?.totalHits ?? 0) + (data.ghostwriterFindings?.total ?? 0))}</div><div class="muted">Clichés: ${escapeHtml(data.aiSlop?.totalHits ?? 0)} | GW: ${escapeHtml(data.ghostwriterFindings?.total ?? 0)}</div></div>
      </div>
      <section class="card"><h2>AI-Slop Detections</h2>${clichésHtml ? `<ul>${clichésHtml}</ul>` : '<p class="muted">No cliché hits.</p>'}</section>
      <section class="card"><h2>Strong Proofs to Preserve</h2>${proofsHtml ? `<ul>${proofsHtml}</ul>` : '<p class="muted">None detected.</p>'}</section>
      <section class="card"><h2>Cross-Pack Handoffs</h2><ul>${handoffsHtml}</ul></section>
    `;
  } else if (kind === 'velocity') {
    bodyHtml = `
      <section class="card"><h2>Top Sections</h2>${renderBarRows((data.sections || []).slice(0, 12), 'section', 'count')}</section>
      <section class="card"><h2>Monthly Publishing Velocity</h2>${renderBarRows(data.months || [], 'month', 'count')}</section>
    `;
  } else if (kind === 'diff') {
    const reasonsHtml = (data.launchRadar?.reasons || [])
      .map((r) => `<li>${escapeHtml(r)}</li>`)
      .join('');
    bodyHtml = `
      <section class="card">
        <h2>Launch Radar</h2>
        <p><strong>Alert:</strong> ${escapeHtml(data.launchRadar?.launchRadarAlert ? 'TRIGGERED' : 'NO')} | <strong>Severity:</strong> ${escapeHtml(data.launchRadar?.severity || 'none')}</p>
        <p><strong>Changed Categories:</strong> ${escapeHtml((data.categoriesChanged || []).join(', ') || 'none')}</p>
        ${reasonsHtml ? `<ul>${reasonsHtml}</ul>` : ''}
      </section>
    `;
  } else {
    const stackRows = (data.stack || [])
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.tool)}</td><td>${escapeHtml(s.group)}</td><td><span class="badge">${escapeHtml(s.provenance)}</span></td><td><code>${escapeHtml(s.evidence)}</code></td></tr>`
      )
      .join('');
    const adUrls = data.adLibraries
      ? `<ul>
          <li><a href="${escapeHtml(safeHref(data.adLibraries.metaAdLibrary))}">Meta Ad Library</a></li>
          <li><a href="${escapeHtml(safeHref(data.adLibraries.googleAdsTransparency))}">Google Ads Transparency</a></li>
          <li><a href="${escapeHtml(safeHref(data.adLibraries.linkedinAdLibrary))}">LinkedIn Ad Library</a></li>
        </ul>`
      : '';
    bodyHtml = `
      <section class="card">
        <h2>MarTech Fingerprint</h2>
        ${stackRows ? `<table><thead><tr><th>Tool</th><th>Group</th><th>Provenance</th><th>Evidence</th></tr></thead><tbody>${stackRows}</tbody></table>` : '<p class="muted">No tools detected.</p>'}
      </section>
      <section class="card">
        <h2>Sitemap Velocity</h2>
        ${renderBarRows(data.sitemapVelocity?.months || [], 'month', 'count')}
      </section>
      <section class="card"><h2>Public Ad Libraries</h2>${adUrls}</section>
    `;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(titleText)}</title>
  <style>
    :root { --bg:#0f1419; --card:#171e26; --fg:#e6edf3; --muted:#8b949e; --accent:#2f81f7; --border:#2b3440; }
    body { margin:0; padding:24px; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); line-height:1.5; }
    .wrap { max-width:980px; margin:0 auto; }
    h1 { margin:0 0 16px; font-size:1.5rem; }
    h2 { margin:0 0 12px; font-size:1.1rem; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-bottom:16px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:8px; padding:16px; margin-bottom:14px; }
    .kpi-label { font-size:.8rem; color:var(--muted); text-transform:uppercase; }
    .kpi { font-size:1.5rem; font-weight:700; margin:4px 0; }
    .muted { color:var(--muted); font-size:.9rem; }
    .badge { display:inline-block; padding:2px 6px; border-radius:4px; background:#1f2a37; border:1px solid var(--border); font-size:.78rem; }
    table { width:100%; border-collapse:collapse; font-size:.9rem; }
    th,td { text-align:left; padding:8px; border-bottom:1px solid var(--border); }
    code { background:#0d1117; padding:2px 5px; border-radius:4px; font-size:.85em; }
    a { color:var(--accent); }
    .bar-row { display:grid; grid-template-columns:140px 1fr 56px; align-items:center; gap:8px; margin:6px 0; font-size:.88rem; }
    .bar-track { background:#0d1117; border-radius:4px; height:12px; overflow:hidden; }
    .bar-fill { background:var(--accent); height:100%; }
    .bar-val { text-align:right; font-variant-numeric:tabular-nums; }
  </style>
</head>
<body>
  <main class="wrap">
    <h1>${escapeHtml(titleText)}</h1>
    ${bodyHtml}
  </main>
</body>
</html>
`;
}

module.exports = {
  escapeHtml,
  renderMarkdownReport,
  renderHtmlReport,
};
