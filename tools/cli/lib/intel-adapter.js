'use strict';

const ADAPTERS = Object.freeze({
  tier0: Object.freeze({
    id: 'tier0',
    name: 'Tier 0 Native Recon & Page Audit',
    tier: 0,
    costPerTargetUsd: 0,
    requiresConsent: false,
    auth: 'none',
    capabilities: ['recon', 'page-audit', 'sitemap-velocity', 'dns', 'wayback'],
  }),
  gsc: Object.freeze({
    id: 'gsc',
    name: 'Google Search Console',
    tier: 1,
    costPerTargetUsd: 0,
    requiresConsent: true,
    auth: 'oauth-owner',
    capabilities: ['brand-nonbrand', 'queries', 'pages', 'impressions', 'clicks'],
  }),
  ga4: Object.freeze({
    id: 'ga4',
    name: 'Google Analytics 4',
    tier: 1,
    costPerTargetUsd: 0,
    requiresConsent: true,
    auth: 'oauth-owner',
    capabilities: ['sessions', 'conversions', 'landing-pages'],
  }),
  plausible: Object.freeze({
    id: 'plausible',
    name: 'Plausible Analytics',
    tier: 1,
    costPerTargetUsd: 0,
    requiresConsent: true,
    auth: 'api-key-owner',
    capabilities: ['visitors', 'sources', 'pages'],
  }),
  openseo: Object.freeze({
    id: 'openseo',
    name: 'OpenSEO',
    tier: 2,
    costPerTargetUsd: 0.25,
    requiresConsent: true,
    auth: 'api-key-or-mcp',
    capabilities: ['keywords', 'serp', 'backlinks', 'keyword-gaps'],
  }),
  dataforseo: Object.freeze({
    id: 'dataforseo',
    name: 'DataForSEO',
    tier: 2,
    costPerTargetUsd: 0.45,
    requiresConsent: true,
    auth: 'api-key-or-mcp',
    capabilities: ['keywords', 'serp', 'backlinks', 'keyword-gaps', 'traffic-estimates'],
  }),
  ahrefs: Object.freeze({
    id: 'ahrefs',
    name: 'Ahrefs',
    tier: 2,
    costPerTargetUsd: 1.5,
    requiresConsent: true,
    auth: 'api-key-or-mcp',
    capabilities: ['backlinks', 'link-magnets', 'keywords', 'keyword-gaps', 'dr'],
  }),
  semrush: Object.freeze({
    id: 'semrush',
    name: 'Semrush',
    tier: 2,
    costPerTargetUsd: 1.5,
    requiresConsent: true,
    auth: 'api-key-or-mcp',
    capabilities: ['keywords', 'traffic-estimates', 'keyword-gaps', 'ads'],
  }),
  'ai-visibility': Object.freeze({
    id: 'ai-visibility',
    name: 'AI Visibility & GEO Monitor',
    tier: 2,
    costPerTargetUsd: 0.8,
    requiresConsent: true,
    auth: 'api-key-or-mcp',
    capabilities: ['geo-citations', 'ai-overviews', 'share-of-voice'],
  }),
});

const MODE_MULTIPLIER = {
  light: 0.5,
  standard: 1.0,
  deep: 2.0,
};

function resolveAdaptersList(adapters) {
  const list = Array.isArray(adapters)
    ? adapters
    : typeof adapters === 'string'
      ? adapters.split(',').map((s) => s.trim())
      : [];
  const clean = list.filter(Boolean);
  if (!clean.length) return ['tier0'];
  for (const id of clean) {
    if (!Object.prototype.hasOwnProperty.call(ADAPTERS, id)) {
      throw new Error(
        `Unknown intel adapter "${id}". Supported: ${Object.keys(ADAPTERS).join(', ')}`
      );
    }
  }
  return [...new Set(clean)];
}

/**
 * Mandatory pre-call cost & call-count quote before any Tier 1/Tier 2 execution.
 */
function estimatePlanCost({ adapters = ['tier0'], targetsCount = 1, mode = 'standard' } = {}) {
  const ids = resolveAdaptersList(adapters);
  const count =
    Number.isFinite(Number(targetsCount)) && Number(targetsCount) > 0 ? Number(targetsCount) : 1;
  const mult = MODE_MULTIPLIER[mode] ?? 1.0;
  const callsPerTarget = mode === 'deep' ? 4 : mode === 'light' ? 1 : 2;

  let plannedCalls = 0;
  let estimatedUsd = 0;
  const perAdapter = [];

  for (const id of ids) {
    const spec = ADAPTERS[id];
    const adapterCalls = spec.tier === 0 ? count : count * callsPerTarget;
    const adapterCost = Number((spec.costPerTargetUsd * count * mult).toFixed(4));
    plannedCalls += adapterCalls;
    estimatedUsd += adapterCost;
    perAdapter.push({
      id: spec.id,
      tier: spec.tier,
      plannedCalls: adapterCalls,
      estimatedUsd: Number(adapterCost.toFixed(2)),
    });
  }

  return {
    adapters: ids,
    targetsCount: count,
    mode: MODE_MULTIPLIER[mode] ? mode : 'standard',
    plannedCalls,
    estimatedUsd: Number(estimatedUsd.toFixed(2)),
    perAdapter,
  };
}

/**
 * Build a gated adapter execution plan.
 * Refuses unapproved paid plans exceeding `budgetCapUsd` or any Tier 1/2 plan lacking consent.
 */
function buildAdapterPlan({
  adapters = ['tier0'],
  targetsCount = 1,
  mode = 'standard',
  budgetCapUsd = 5,
  approved = false,
  consent = undefined,
} = {}) {
  const quote = estimatePlanCost({ adapters, targetsCount, mode });
  const cap = Number.isFinite(Number(budgetCapUsd)) ? Number(budgetCapUsd) : 5;
  const specs = quote.adapters.map((id) => ADAPTERS[id]);
  const hasTier1 = specs.some((s) => s.tier === 1);
  const hasPaid = quote.estimatedUsd > 0 || specs.some((s) => s.tier === 2);

  let allowed = true;
  let reason = 'Plan approved within policy.';
  const blockingReasons = [];

  if (hasPaid && quote.estimatedUsd > cap && !approved) {
    allowed = false;
    blockingReasons.push(
      `Estimated cost ($${quote.estimatedUsd.toFixed(2)}) exceeds budgetCapUsd ($${cap.toFixed(2)}) without --approve-budget approval.`
    );
  }

  const hasConsent = consent === true || approved === true;
  if ((hasPaid || hasTier1) && (consent === false || !hasConsent)) {
    allowed = false;
    blockingReasons.push(
      'Tier 1/Tier 2 adapters require explicit owner/user consent (--consent or --approve-budget).'
    );
  }

  if (!allowed) {
    reason = blockingReasons.join(' ');
  }

  return {
    schemaVersion: 1,
    allowed,
    reason,
    budgetCapUsd: cap,
    approved: Boolean(approved),
    consentGiven: hasConsent,
    quote,
    adapters: specs.map((s) => ({
      id: s.id,
      name: s.name,
      tier: s.tier,
      auth: s.auth,
      capabilities: s.capabilities,
    })),
    provenance: 'observed',
  };
}

function unverifiedOrNull(val, provenance = 'observed') {
  return val !== undefined && val !== null
    ? { value: val, provenance }
    : { value: null, provenance: 'unverified' };
}

/**
 * Normalize raw adapter payloads into a unified intel contract shape.
 * Missing metrics are explicitly marked `unverified` — never invented.
 */
function normalizePayload(adapterId, rawPayload = {}) {
  if (!Object.prototype.hasOwnProperty.call(ADAPTERS, adapterId)) {
    throw new Error(`Unknown adapterId "${adapterId}"`);
  }
  const spec = ADAPTERS[adapterId];
  const raw = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
  const unverifiedFields = [];

  const totalTraffic =
    raw.traffic?.total ?? raw.totalTraffic ?? raw.clicks ?? raw.sessions ?? raw.visitors ?? null;
  const brandShare = raw.traffic?.brandShare ?? raw.brandShare ?? null;
  const nonBrandShare =
    raw.traffic?.nonBrandShare ??
    raw.nonBrandShare ??
    (typeof brandShare === 'number' ? Number((100 - brandShare).toFixed(2)) : null);

  if (totalTraffic === null) unverifiedFields.push('traffic.total');
  if (brandShare === null) unverifiedFields.push('traffic.brandShare');
  if (nonBrandShare === null) unverifiedFields.push('traffic.nonBrandShare');

  const traffic = {
    total: unverifiedOrNull(totalTraffic, 'observed'),
    brandShare: unverifiedOrNull(brandShare, 'observed'),
    nonBrandShare: unverifiedOrNull(nonBrandShare, 'observed'),
  };

  const rawSections = Array.isArray(raw.sectionShares)
    ? raw.sectionShares
    : Array.isArray(raw.sections)
      ? raw.sections
      : null;
  if (!rawSections) unverifiedFields.push('sectionShares');
  const sectionShares = (rawSections || []).map((s) => ({
    section: s.section || s.path || '/',
    sharePct: s.sharePct ?? s.share ?? null,
    pages: s.pages ?? s.count ?? null,
    traffic: s.traffic ?? s.clicks ?? null,
    provenance: s.provenance || (spec.tier <= 1 ? 'observed' : 'inferred'),
  }));

  const rawMagnets = Array.isArray(raw.linkMagnets)
    ? raw.linkMagnets
    : Array.isArray(raw.topPagesByLinks)
      ? raw.topPagesByLinks
      : null;
  if (!rawMagnets) unverifiedFields.push('linkMagnets');
  const linkMagnets = (rawMagnets || []).map((m) => ({
    url: m.url || m.target || null,
    referringDomains: m.referringDomains ?? m.refDomains ?? null,
    anchors: Array.isArray(m.anchors) ? m.anchors : [],
    provenance: m.provenance || 'observed',
  }));

  const rawGeo = raw.geoCitations || raw.aiVisibility || null;
  if (!rawGeo) unverifiedFields.push('geoCitations');
  const geoCitations = rawGeo
    ? {
        citationCount: rawGeo.citationCount ?? rawGeo.citations ?? null,
        shareOfVoicePct: rawGeo.shareOfVoicePct ?? rawGeo.shareOfVoice ?? null,
        promptsTested: rawGeo.promptsTested ?? null,
        citedUrls: Array.isArray(rawGeo.citedUrls) ? rawGeo.citedUrls : [],
        provenance: rawGeo.provenance || 'observed',
      }
    : {
        citationCount: null,
        shareOfVoicePct: null,
        promptsTested: null,
        citedUrls: [],
        provenance: 'unverified',
      };

  const rawGaps = Array.isArray(raw.keywordGaps)
    ? raw.keywordGaps
    : Array.isArray(raw.keywords)
      ? raw.keywords
      : null;
  if (!rawGaps) unverifiedFields.push('keywordGaps');
  const keywordGaps = (rawGaps || []).map((k) => ({
    keyword: k.keyword || k.term || '',
    volume: k.volume ?? k.searchVolume ?? null,
    difficulty: k.difficulty ?? k.kd ?? null,
    targetRank: k.targetRank ?? k.rank ?? null,
    competitorRank: k.competitorRank ?? null,
    intent: k.intent ?? null,
    provenance: k.provenance || (k.volume !== undefined ? 'observed' : 'unverified'),
  }));

  return {
    schemaVersion: 1,
    adapterId,
    tier: spec.tier,
    target: raw.target || raw.domain || null,
    traffic,
    sectionShares,
    linkMagnets,
    geoCitations,
    keywordGaps,
    unverifiedFields,
  };
}

module.exports = {
  ADAPTERS,
  estimatePlanCost,
  buildAdapterPlan,
  normalizePayload,
};
