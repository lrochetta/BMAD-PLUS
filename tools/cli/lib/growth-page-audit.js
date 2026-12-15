'use strict';

const { fetchUrl } = require('./growth-http');
const { audit: ghostwriterAudit } = require('./ghostwriter-audit');
const { extractHtmlSignals } = require('./growth-recon');

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  euro: '€',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
};

function decodeEntities(text) {
  return String(text || '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, dec, hex, name) => {
    if (name) return ENTITY_MAP[name.toLowerCase()] ?? m;
    const cp = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
  });
}

function stripNonVisibleHtml(html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '\n')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, '\n');
}

function htmlToVisibleLines(cleanedHtml) {
  const withBreaks = cleanedHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(
      /<\/(?:h[1-6]|p|li|section|header|footer|article|aside|nav|main|div|tr|blockquote|figcaption)>/gi,
      '\n'
    )
    .replace(
      /<(?:h[1-6]|p|li|section|header|footer|article|aside|nav|main|tr|blockquote)\b[^>]*>/gi,
      '\n'
    )
    .replace(/<[^>]+>/g, ' ');

  return decodeEntities(withBreaks)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter(Boolean);
}

function splitWords(text) {
  const m = String(text || '').match(/[\p{L}\p{N}€$£¥%][\p{L}\p{N}€$£¥%.,'’/-]*/gu);
  return m || [];
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => splitWords(s).length >= 2);
}

function extractHeadings(cleanedHtml) {
  const headings = [];
  for (const m of cleanedHtml.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (text) headings.push({ tag: m[1].toLowerCase(), text, words: splitWords(text).length });
  }
  return headings;
}

function extractAboveFoldText(cleanedHtml, visibleLines) {
  const heroMatch =
    cleanedHtml.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i) ||
    cleanedHtml.match(/<section\b[^>]*>([\s\S]*?)<\/section>/i);
  const heroLines = heroMatch ? htmlToVisibleLines(heroMatch[1]) : [];
  const quarterCount = Math.max(1, Math.ceil(visibleLines.length * 0.25));
  const sliceLines = visibleLines.slice(0, quarterCount);
  const heroWords = splitWords(heroLines.join(' ')).length;
  return heroWords >= 12 ? heroLines.join('\n') : sliceLines.join('\n');
}

const AI_CLICHE_PATTERNS = [
  // English landing-page AI clichés
  {
    id: 'AI-EN-SEAMLESS',
    lang: 'en',
    label: 'seamless / seamlessly',
    pattern: /\bseamless(?:ly)?\b/gi,
  },
  { id: 'AI-EN-END-TO-END', lang: 'en', label: 'end-to-end', pattern: /\bend[-\s]to[-\s]end\b/gi },
  {
    id: 'AI-EN-ELEVATE',
    lang: 'en',
    label: 'elevate your/the',
    pattern: /\belevate\s+(?:your|the)\b/gi,
  },
  {
    id: 'AI-EN-UNLOCK',
    lang: 'en',
    label: 'unlock the/your',
    pattern: /\bunlock\s+(?:the|your|new)\b/gi,
  },
  {
    id: 'AI-EN-MODERN-EXPECTATIONS',
    lang: 'en',
    label: 'built to match modern ... expectations',
    pattern: /\bbuilt to (?:match|meet) modern\b[^.!?\n]{0,60}\bexpectations\b/gi,
  },
  {
    id: 'AI-EN-ONE-NOUN-PILLARS',
    lang: 'en',
    label: 'One <noun>. <N> pillars cadence',
    pattern: /\bOne\s+[a-z]+\.\s+(?:Two|Three|Four|Five|\d+)\s+(?:[a-z]+\s+){0,2}pillars\b/gi,
  },
  { id: 'AI-EN-TRANSFORM', lang: 'en', label: 'transform your', pattern: /\btransform\s+your\b/gi },
  {
    id: 'AI-EN-HARNESS',
    lang: 'en',
    label: 'harness the power',
    pattern: /\bharness\s+the\s+power\b/gi,
  },
  {
    id: 'AI-EN-GAME-CHANGER',
    lang: 'en',
    label: 'game-changer',
    pattern: /\bgame[-\s]changer\b/gi,
  },
  {
    id: 'AI-EN-NEXT-GEN',
    lang: 'en',
    label: 'next-generation',
    pattern: /\bnext[-\s]generation\b/gi,
  },
  { id: 'AI-EN-SUPERCHARGE', lang: 'en', label: 'supercharge', pattern: /\bsupercharge\b/gi },
  {
    id: 'AI-EN-EMPOWER',
    lang: 'en',
    label: 'empower your',
    pattern: /\bempower(?:s|ing)?\s+your\b/gi,
  },
  {
    id: 'AI-EN-STREAMLINE',
    lang: 'en',
    label: 'streamline your',
    pattern: /\bstreamline\s+your\b/gi,
  },
  { id: 'AI-EN-REIMAGINE', lang: 'en', label: 'reimagine', pattern: /\breimagine(?:d|s)?\b/gi },

  // French landing-page AI clichés
  {
    id: 'AI-FR-FLUIDE',
    lang: 'fr',
    label: 'expérience fluide / sans couture',
    pattern: /\b(?:sans\s+couture|expérience\s+fluide)\b/gi,
  },
  {
    id: 'AI-FR-BOUT-EN-BOUT',
    lang: 'fr',
    label: 'de bout en bout',
    pattern: /\bde\s+bout\s+en\s+bout\b/gi,
  },
  {
    id: 'AI-FR-PROPULSER',
    lang: 'fr',
    label: 'propulsez / débloquez',
    pattern: /\b(?:propulse[rz]|débloque[rz])\s+(?:votre|vos|la|le)\b/gi,
  },
  {
    id: 'AI-FR-ATTENTES-MODERNES',
    lang: 'fr',
    label: 'conçu pour répondre aux attentes modernes',
    pattern: /\bconçu\s+pour\s+répondre\s+aux\s+attentes\s+modernes\b/gi,
  },
  {
    id: 'AI-FR-TRANSFORMEZ',
    lang: 'fr',
    label: 'transformez votre',
    pattern: /\btransforme[rz]\s+(?:votre|vos)\b/gi,
  },
  {
    id: 'AI-FR-EXPLOITEZ',
    lang: 'fr',
    label: 'exploitez la puissance',
    pattern: /\bexploite[rz]\s+la\s+puissance\b/gi,
  },
  {
    id: 'AI-FR-NOUVELLE-GEN',
    lang: 'fr',
    label: 'nouvelle génération',
    pattern: /\bnouvelle\s+génération\b/gi,
  },
  {
    id: 'AI-FR-REVOLUTIONNEZ',
    lang: 'fr',
    label: 'révolutionnez',
    pattern: /\brévolutionne[rz]\b/gi,
  },
  {
    id: 'AI-FR-ERE-NUMERIQUE',
    lang: 'fr',
    label: "à l'ère du numérique",
    pattern: /\bà\s+l['’]ère\s+du\s+numérique\b/gi,
  },
];

function detectTricolonsAndCadences(visibleLines, sentences) {
  const tricolons = [];
  const joined = visibleLines.join('\n');
  // Dense 3-sentence/phrase staccato triplets: "Fast. Secure. Scalable."
  const tripletRe =
    /\b([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ-]{2,18})\.\s+([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ-]{2,18})\.\s+([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ-]{2,18})\./g;
  for (const m of joined.matchAll(tripletRe)) {
    tricolons.push({ pattern: 'staccato-tricolon', excerpt: m[0] });
  }

  // Repetitive sentence/line openers (>= 3 consecutive sentences starting with same word)
  const repetitiveOpeners = [];
  let streakWord = null;
  let streakExcerpts = [];
  for (const sent of sentences) {
    const first = (splitWords(sent)[0] || '').toLowerCase();
    if (!first || first.length < 2) {
      streakWord = null;
      streakExcerpts = [];
      continue;
    }
    if (first === streakWord) {
      streakExcerpts.push(sent.slice(0, 80));
    } else {
      if (streakExcerpts.length >= 3) {
        repetitiveOpeners.push({
          opener: streakWord,
          count: streakExcerpts.length,
          excerpts: streakExcerpts.slice(0, 3),
        });
      }
      streakWord = first;
      streakExcerpts = [sent.slice(0, 80)];
    }
  }
  if (streakExcerpts.length >= 3) {
    repetitiveOpeners.push({
      opener: streakWord,
      count: streakExcerpts.length,
      excerpts: streakExcerpts.slice(0, 3),
    });
  }

  return { tricolons, repetitiveOpeners };
}

function detectAiCliches(visibleCopy, visibleLines, sentences, langList) {
  const hits = [];
  for (const rule of AI_CLICHE_PATTERNS) {
    if (!langList.includes(rule.lang)) continue;
    for (const m of visibleCopy.matchAll(rule.pattern)) {
      hits.push({
        ruleId: rule.id,
        lang: rule.lang,
        label: rule.label,
        excerpt: m[0],
      });
    }
  }
  const { tricolons, repetitiveOpeners } = detectTricolonsAndCadences(visibleLines, sentences);
  const totalHits = hits.length + tricolons.length + repetitiveOpeners.length;
  return {
    cliches: hits,
    tricolons,
    repetitiveOpeners,
    totalHits,
    provenance: 'observed',
  };
}

const PROOF_PATTERNS = [
  {
    type: 'currency',
    pattern:
      /(?:[€$£¥]\s?\d[\d\s,.]*(?:\s?(?:k|m|b|\/mo|\/yr|\/month|\/year|par mois|\/mois))?|\d[\d\s,.]*\s?[€$£¥](?:\s?(?:\/mo|\/mois))?)/gi,
  },
  { type: 'percentage', pattern: /\b\d+(?:[.,]\d+)?\s?%/g },
  {
    type: 'sla_or_latency',
    pattern:
      /(?:<\s?\d+\s?(?:ms|s|sec|seconds|secondes|min|minutes)|\b\d+\s?(?:seconds|secondes|ms|hours|heures|days|jours)\b|\b24\/7\b|\bSLA\s+\d+(?:[.,]\d+)?%)/gi,
  },
  {
    type: 'standard_or_regulation',
    pattern:
      /\b(?:ISO\s?27001|SOC\s?2(?:\s+Type\s+(?:I|II|1|2))?|GDPR|RGPD|PCI[\s-]DSS|HIPAA|SEPA|PSD2|DSP2|ACPR|AMF|FedRAMP|HDS)\b/g,
  },
];

/**
 * Extract concrete, verifiable facts (prices, SLAs, %, named compliance/payment standards)
 * that downstream Ghostwriter/CRO rewrites MUST preserve verbatim.
 */
function extractStrongProofs(visibleCopy) {
  const proofs = [];
  const seen = new Set();
  for (const spec of PROOF_PATTERNS) {
    for (const m of visibleCopy.matchAll(spec.pattern)) {
      const value = m[0].replace(/\s+/g, ' ').trim();
      const key = `${spec.type}:${value.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const start = Math.max(0, m.index - 25);
      const end = Math.min(visibleCopy.length, m.index + m[0].length + 25);
      proofs.push({
        type: spec.type,
        value,
        excerpt: visibleCopy.slice(start, end).replace(/\s+/g, ' ').trim(),
        provenance: 'observed',
      });
    }
  }
  return proofs;
}

function resolveLanguages(htmlLang, requestedLang) {
  const req = String(requestedLang || 'auto')
    .trim()
    .toLowerCase();
  if (req === 'fr' || req === 'en') return [req];
  if (htmlLang) {
    const primary = String(htmlLang).trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'fr' || primary === 'en') return [primary];
  }
  return ['en', 'fr'];
}

function computeSectionDensityScore({
  wordCount,
  sectionCount,
  linksAndButtonsCount,
  h1Count,
  ctaCompeteCount,
}) {
  const wordsPerSection = wordCount / Math.max(1, sectionCount);
  const linksPerSection = linksAndButtonsCount / Math.max(1, sectionCount);
  let score = 0;
  if (wordsPerSection > 120) score += Math.min(35, Math.round((wordsPerSection - 120) / 8));
  if (linksPerSection > 5) score += Math.min(30, Math.round((linksPerSection - 5) * 4));
  if (ctaCompeteCount > 3) score += Math.min(25, (ctaCompeteCount - 3) * 6);
  if (h1Count !== 1) score += 10;
  return Math.max(0, Math.min(100, score));
}

function buildHandoffs({
  verbosity,
  density,
  aiSlop,
  ghostwriterFindings,
  seoSignals,
  strongProofs,
}) {
  const handoffs = [];

  if (
    aiSlop.totalHits > 0 ||
    ghostwriterFindings.total > 0 ||
    verbosity.avgSentenceWords > 22 ||
    verbosity.longHeadings > 0
  ) {
    handoffs.push({
      pack: 'pack-ghostwriter',
      reason: 'Editorial slop, AI clichés, or verbose headings/sentences detected',
      protectedFacts: strongProofs.map((p) => p.value),
      metrics: {
        aiClicheHits: aiSlop.totalHits,
        ghostwriterFindings: ghostwriterFindings.total,
        longHeadings: verbosity.longHeadings,
      },
    });
  }

  if (
    density.ctaCompeteCount > 3 ||
    density.sectionDensityScore >= 55 ||
    verbosity.aboveFoldWords > 140 ||
    density.h1Count !== 1
  ) {
    handoffs.push({
      pack: 'pack-design',
      reason: 'High visual/CTA density, competing calls to action, or overloaded hero fold',
      metrics: {
        sectionDensityScore: density.sectionDensityScore,
        ctaCompeteCount: density.ctaCompeteCount,
        aboveFoldWords: verbosity.aboveFoldWords,
      },
    });
  }

  const seoMissing = [];
  if (!seoSignals.title) seoMissing.push('title');
  if (!seoSignals.metaDescription) seoMissing.push('metaDescription');
  if (!seoSignals.canonical) seoMissing.push('canonical');
  if (density.h1Count !== 1) seoMissing.push(`h1Count=${density.h1Count}`);
  if (!seoSignals.jsonLdTypes.length) seoMissing.push('jsonLd');
  if (seoMissing.length > 0) {
    handoffs.push({
      pack: 'pack-seo',
      reason: `Technical/on-page SEO gaps: ${seoMissing.join(', ')}`,
      missing: seoMissing,
    });
  }

  handoffs.push({
    pack: 'pack-growth',
    reason: 'Offer clarity, CTA hierarchy, and conversion proof preservation',
    preservedProofCount: strongProofs.length,
  });

  return handoffs;
}

/**
 * Pure offline HTML page audit: verbosity, density, Ghostwriter AI-slop bridge,
 * landing-page clichés, concrete proof extraction, verdict, and cross-pack handoffs.
 */
function auditHtmlDocument(html, options = {}) {
  const rawHtml = String(html || '');
  const htmlBytes = Buffer.byteLength(rawHtml, 'utf8');
  const url = options.url || null;
  const htmlSignals = extractHtmlSignals(rawHtml, url || '');
  const cleaned = stripNonVisibleHtml(rawHtml);
  const visibleLines = htmlToVisibleLines(cleaned);
  const visibleCopy = visibleLines.join('\n');
  const words = splitWords(visibleCopy);
  const sentences = splitSentences(visibleCopy);
  const headings = extractHeadings(cleaned);
  const longHeadingItems = headings.filter((h) => h.words > 14);
  const aboveFoldText = extractAboveFoldText(cleaned, visibleLines);
  const aboveFoldWords = splitWords(aboveFoldText).length;

  const avgSentenceWords = sentences.length
    ? Number(
        (sentences.reduce((acc, s) => acc + splitWords(s).length, 0) / sentences.length).toFixed(2)
      )
    : 0;

  const verbosity = {
    wordCount: words.length,
    nonEmptyLines: visibleLines.length,
    htmlBytes,
    avgSentenceWords,
    longHeadings: longHeadingItems.length,
    longHeadingExcerpts: longHeadingItems.map((h) => h.text),
    aboveFoldWords,
    provenance: 'observed',
  };

  const sectionCount = Math.max(1, (cleaned.match(/<section\b/gi) || []).length);
  const ctaCompeteCount = htmlSignals.linksAndCtas.ctaCount;
  const density = {
    h1Count: htmlSignals.headings.h1Count,
    h2Count: htmlSignals.headings.h2Count,
    h3Count: htmlSignals.headings.h3Count,
    linksAndButtonsCount: htmlSignals.linksAndCtas.linksAndButtonsCount,
    sectionCount,
    ctaCompeteCount,
    sectionDensityScore: computeSectionDensityScore({
      wordCount: words.length,
      sectionCount,
      linksAndButtonsCount: htmlSignals.linksAndCtas.linksAndButtonsCount,
      h1Count: htmlSignals.headings.h1Count,
      ctaCompeteCount,
    }),
    provenance: 'observed',
  };

  const resolvedLangs = resolveLanguages(htmlSignals.lang, options.lang);
  // Ghostwriter's audit() accepts a UTF-8 Buffer up to 2 MiB and `languages` array.
  const copyBuf = Buffer.from(visibleCopy, 'utf8').subarray(0, 1900000);
  const gwReport = ghostwriterAudit(copyBuf, {
    format: 'text',
    languages: resolvedLangs,
    excerpts: true,
    ...(Number.isInteger(options.maxFindings) ? { maxFindings: options.maxFindings } : {}),
  });

  const ghostwriterFindings = {
    status: gwReport.status,
    total: gwReport.counts?.total || 0,
    byFamily: gwReport.counts?.byFamily || {},
    bySeverity: gwReport.counts?.bySeverity || { info: 0, minor: 0, major: 0 },
    findings: (gwReport.findings || []).slice(0, 50),
    provenance: 'observed',
  };

  const aiSlop = detectAiCliches(visibleCopy, visibleLines, sentences, resolvedLangs);
  const strongProofs = extractStrongProofs(visibleCopy);

  const penalty =
    Math.min(40, aiSlop.totalHits * 5) +
    Math.min(25, ghostwriterFindings.total * 3) +
    Math.min(20, Math.round(density.sectionDensityScore * 0.25)) +
    Math.min(15, verbosity.longHeadings * 5);
  const score = Math.max(0, 100 - penalty);
  const status = score >= 80 ? 'pass' : score >= 55 ? 'needs-polish' : 'rewrite-recommended';

  const topIssues = [];
  if (aiSlop.totalHits > 0) topIssues.push(`AI-slop patterns detected (${aiSlop.totalHits})`);
  if (ghostwriterFindings.total > 0) {
    topIssues.push(`Ghostwriter editorial findings (${ghostwriterFindings.total})`);
  }
  if (verbosity.longHeadings > 0) {
    topIssues.push(`Long headings >14 words (${verbosity.longHeadings})`);
  }
  if (density.ctaCompeteCount > 3) {
    topIssues.push(`Competing CTAs (${density.ctaCompeteCount})`);
  }
  if (density.sectionDensityScore >= 55) {
    topIssues.push(`High section density (${density.sectionDensityScore}/100)`);
  }

  const seoSignals = {
    title: htmlSignals.title,
    metaDescription: htmlSignals.metaDescription,
    canonical: htmlSignals.canonical,
    lang: htmlSignals.lang,
    jsonLdTypes: htmlSignals.jsonLdTypes,
  };

  const verdict = {
    status,
    score,
    topIssues,
    provenance: 'observed',
  };

  const handoffs = buildHandoffs({
    verbosity,
    density,
    aiSlop,
    ghostwriterFindings,
    seoSignals,
    strongProofs,
  });

  return {
    schemaVersion: 1,
    url,
    languages: resolvedLangs,
    measuredAt: new Date().toISOString(),
    verbosity,
    density,
    aiSlop,
    ghostwriterFindings,
    strongProofs,
    seoSignals,
    verdict,
    handoffs,
  };
}

/**
 * Live wrapper: fetches a page via SSRF-safe `growth-http.js` and audits its HTML.
 */
async function auditPageUrl(urlString, options = {}) {
  const res = await fetchUrl(urlString, {
    allowLocal: options.allowLocal === true,
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxBytes,
  });
  const report = auditHtmlDocument(res.body, {
    ...options,
    url: res.finalUrl || urlString,
  });
  return {
    ...report,
    httpStatus: res.status,
  };
}

module.exports = {
  auditHtmlDocument,
  auditPageUrl,
  extractStrongProofs,
};
