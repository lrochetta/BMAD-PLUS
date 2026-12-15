'use strict';

function toSet(list) {
  return new Set(Array.isArray(list) ? list.filter(Boolean) : []);
}

function setDiff(oldList, newList) {
  const a = toSet(oldList);
  const b = toSet(newList);
  return {
    added: [...b].filter((x) => !a.has(x)).sort(),
    removed: [...a].filter((x) => !b.has(x)).sort(),
  };
}

function sitemapCountOf(snap) {
  if (!snap || typeof snap !== 'object') return 0;
  if (Number.isFinite(snap.sitemap?.totalCount)) return snap.sitemap.totalCount;
  if (Number.isFinite(snap.sitemapVelocity?.totalEntries)) return snap.sitemapVelocity.totalEntries;
  if (Array.isArray(snap.sitemap?.urls)) return snap.sitemap.urls.length;
  return 0;
}

function extractDnsVerifTools(snap) {
  const verifs = snap?.dns?.verifications || [];
  return verifs.map((v) => (typeof v === 'string' ? v : v?.tool)).filter(Boolean);
}

function extractEmailProviders(snap) {
  const providers = snap?.dns?.emailProviders || [];
  return providers.map((p) => (typeof p === 'string' ? p : p?.provider)).filter(Boolean);
}

function extractStackTools(snap) {
  const stack = snap?.stack || [];
  return stack.map((s) => (typeof s === 'string' ? s : s?.tool)).filter(Boolean);
}

function extractPricingFingerprint(snap) {
  if (!snap || typeof snap !== 'object') return null;
  if (snap.pricing && typeof snap.pricing === 'object') return JSON.stringify(snap.pricing);
  if (Array.isArray(snap.strongProofs)) {
    const prices = snap.strongProofs
      .filter((p) => p?.type === 'currency')
      .map((p) => p.value)
      .sort();
    if (prices.length) return JSON.stringify(prices);
  }
  const pricingUrls = (snap.sitemap?.urls || [])
    .filter((u) => /pricing|tarif|plans/i.test(u?.loc || ''))
    .map((u) => `${u.loc}|${u.lastmod || ''}`)
    .sort();
  return pricingUrls.length ? JSON.stringify(pricingUrls) : null;
}

/**
 * Diff two growth recon/snapshot payloads across distinct signal categories.
 */
function diffSnapshots(oldSnap = {}, newSnap = {}) {
  const oldObj = oldSnap && typeof oldSnap === 'object' ? oldSnap : {};
  const newObj = newSnap && typeof newSnap === 'object' ? newSnap : {};

  const changesByCategory = {};
  const categoriesChanged = [];

  // 1. new_subdomain
  const subDiff = setDiff(oldObj.subdomains, newObj.subdomains);
  if (subDiff.added.length || subDiff.removed.length) {
    changesByCategory.new_subdomain = {
      added: subDiff.added,
      removed: subDiff.removed,
      provenance: 'observed',
    };
    if (subDiff.added.length > 0) categoriesChanged.push('new_subdomain');
  }

  // 2. sitemap_jump
  const oldSitemapCount = sitemapCountOf(oldObj);
  const newSitemapCount = sitemapCountOf(newObj);
  const deltaUrls = newSitemapCount - oldSitemapCount;
  const oldSections = (oldObj.sitemapVelocity?.sections || []).map((s) => s.section);
  const newSections = (newObj.sitemapVelocity?.sections || []).map((s) => s.section);
  const sectionDiff = setDiff(oldSections, newSections);
  const pctIncrease = oldSitemapCount > 0 ? deltaUrls / oldSitemapCount : deltaUrls > 0 ? 1 : 0;
  const isJump =
    deltaUrls >= 10 ||
    (oldSitemapCount >= 4 && pctIncrease >= 0.25) ||
    sectionDiff.added.length > 0;
  if (isJump) {
    changesByCategory.sitemap_jump = {
      oldCount: oldSitemapCount,
      newCount: newSitemapCount,
      delta: deltaUrls,
      addedSections: sectionDiff.added,
      provenance: 'observed',
    };
    categoriesChanged.push('sitemap_jump');
  }

  // 3. dns_verification
  const verifDiff = setDiff(extractDnsVerifTools(oldObj), extractDnsVerifTools(newObj));
  const mxDiff = setDiff(extractEmailProviders(oldObj), extractEmailProviders(newObj));
  if (
    verifDiff.added.length ||
    verifDiff.removed.length ||
    mxDiff.added.length ||
    mxDiff.removed.length
  ) {
    changesByCategory.dns_verification = {
      verificationsAdded: verifDiff.added,
      verificationsRemoved: verifDiff.removed,
      emailProvidersAdded: mxDiff.added,
      emailProvidersRemoved: mxDiff.removed,
      provenance: 'observed',
    };
    categoriesChanged.push('dns_verification');
  }

  // 4. stack_or_pixel_change
  const stackDiff = setDiff(extractStackTools(oldObj), extractStackTools(newObj));
  if (stackDiff.added.length || stackDiff.removed.length) {
    changesByCategory.stack_or_pixel_change = {
      added: stackDiff.added,
      removed: stackDiff.removed,
      provenance: 'observed',
    };
    categoriesChanged.push('stack_or_pixel_change');
  }

  // 5. pricing_change
  const oldPrice = extractPricingFingerprint(oldObj);
  const newPrice = extractPricingFingerprint(newObj);
  if (oldPrice !== null && newPrice !== null && oldPrice !== newPrice) {
    changesByCategory.pricing_change = {
      previous: JSON.parse(oldPrice),
      current: JSON.parse(newPrice),
      provenance: 'observed',
    };
    categoriesChanged.push('pricing_change');
  }

  const metadataChanges = [];
  if (oldObj.htmlSignals?.title !== newObj.htmlSignals?.title) {
    metadataChanges.push({
      field: 'title',
      from: oldObj.htmlSignals?.title || null,
      to: newObj.htmlSignals?.title || null,
    });
  }
  if (Boolean(oldObj.llmsTxt?.present) !== Boolean(newObj.llmsTxt?.present)) {
    metadataChanges.push({
      field: 'llmsTxt',
      from: Boolean(oldObj.llmsTxt?.present),
      to: Boolean(newObj.llmsTxt?.present),
    });
  }

  return {
    schemaVersion: 1,
    target: newObj.target || oldObj.target || null,
    fromTimestamp: oldObj.measuredAt || null,
    toTimestamp: newObj.measuredAt || null,
    categoriesChanged,
    changesByCategory,
    metadataChanges,
    summary: {
      changedCategoryCount: categoriesChanged.length,
      metadataChangeCount: metadataChanges.length,
    },
    provenance: 'observed',
  };
}

/**
 * Launch Radar gate: alerts ONLY when >= 2 distinct signal categories changed.
 */
function evaluateLaunchRadar(diff) {
  const categoriesChanged = Array.isArray(diff?.categoriesChanged) ? diff.categoriesChanged : [];
  const signalCount = categoriesChanged.length;
  const launchRadarAlert = signalCount >= 2;
  const severity =
    signalCount >= 3 ? 'high' : signalCount === 2 ? 'medium' : signalCount === 1 ? 'low' : 'none';

  const reasons = [];
  const byCat = diff?.changesByCategory || {};
  if (byCat.new_subdomain?.added?.length) {
    reasons.push(`New subdomain(s): ${byCat.new_subdomain.added.join(', ')}`);
  }
  if (byCat.sitemap_jump) {
    reasons.push(
      `Sitemap jump: ${byCat.sitemap_jump.oldCount} -> ${byCat.sitemap_jump.newCount} URLs`
    );
  }
  if (byCat.dns_verification) {
    reasons.push(
      `DNS verification change (+${byCat.dns_verification.verificationsAdded.join(', ') || 'mx'})`
    );
  }
  if (byCat.stack_or_pixel_change) {
    reasons.push(
      `Stack/pixel change (+${byCat.stack_or_pixel_change.added.join(', ') || 'none'} / -${byCat.stack_or_pixel_change.removed.join(', ') || 'none'})`
    );
  }
  if (byCat.pricing_change) {
    reasons.push('Pricing or plan signal changed');
  }

  return {
    launchRadarAlert,
    threshold: 2,
    signalCount,
    categoriesChanged,
    severity,
    reasons,
    automationHint: launchRadarAlert
      ? 'Correlated launch activity detected; eligible for pack-teach watch automation.'
      : 'Below correlated Launch Radar threshold (< 2 signal categories).',
    provenance: 'inferred',
  };
}

module.exports = {
  diffSnapshots,
  evaluateLaunchRadar,
};
