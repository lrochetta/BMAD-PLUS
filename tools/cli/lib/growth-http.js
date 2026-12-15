'use strict';

/**
 * Centralized egress boundary for `bmad-plus growth`.
 * ONLY this module in the growth engine imports `node:http`, `node:https`, `node:dns`, and `node:net`.
 */

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { URL } = require('node:url');
const zlib = require('node:zlib');

const DEFAULT_TIMEOUT_MS = 12000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
const USER_AGENT = 'bmad-plus-growth/0.29 (SSRF-safe CLI recon)';

function ipv4ToInt(ip) {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isBlockedIpv4(ip) {
  const num = ipv4ToInt(ip);
  if (num === null) return true;
  const first = (num >>> 24) & 0xff;
  const second = (num >>> 16) & 0xff;
  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 127) return true; // 127.0.0.0/8
  if (first === 169 && second === 254) return true; // 169.254.0.0/16
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  return false;
}

function expandIpv6(ip) {
  const clean = ip.split('%')[0].toLowerCase();
  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  const lastColon = clean.lastIndexOf(':');
  let normalized = clean;
  if (clean.includes('.')) {
    const v4Part = clean.slice(lastColon + 1);
    const v4Num = ipv4ToInt(v4Part);
    if (v4Num === null) return null;
    const hi = ((v4Num >>> 16) & 0xffff).toString(16);
    const lo = (v4Num & 0xffff).toString(16);
    normalized = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  return groups.map((g) => Number.parseInt(g || '0', 16));
}

/**
 * Pure check: returns true if an IPv4 or IPv6 address is loopback, private, link-local, or unspecified.
 */
function isPrivateIp(ip) {
  if (typeof ip !== 'string' || !ip.trim()) return true;
  const trimmed = ip
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0];
  const version = net.isIP(trimmed);
  if (version === 4) return isBlockedIpv4(trimmed);
  if (version !== 6) return true;

  const groups = expandIpv6(trimmed);
  if (!groups) return true;

  const isUnspecified = groups.every((g) => g === 0);
  if (isUnspecified) return true;

  const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  if (isLoopback) return true;

  // fc00::/7 (Unique Local Addresses: fc00..fdff)
  if ((groups[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-local: fe80..febf)
  if ((groups[0] & 0xffc0) === 0xfe80) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  const isV4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff;
  if (isV4Mapped) {
    const v4 = [
      (groups[6] >>> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >>> 8) & 0xff,
      groups[7] & 0xff,
    ].join('.');
    return isBlockedIpv4(v4);
  }

  return false;
}

/**
 * Pure URL validator: accepts only http: / https: URLs with a non-empty hostname and no credentials.
 */
function validateUrl(urlString) {
  let parsed;
  try {
    parsed = new URL(String(urlString));
  } catch {
    throw Object.assign(new Error(`Invalid URL: ${urlString}`), { code: 'ERR_INVALID_URL' });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(
      new Error(`Unsupported protocol "${parsed.protocol}"; only http/https allowed`),
      {
        code: 'ERR_SSRF_PROTOCOL',
      }
    );
  }
  if (!parsed.hostname) {
    throw Object.assign(new Error('URL missing hostname'), { code: 'ERR_INVALID_URL' });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Credentials in URL are not allowed'), {
      code: 'ERR_SSRF_CREDENTIALS',
    });
  }
  return parsed;
}

async function resolveAndValidateHost(hostname, { allowLocal = false } = {}) {
  const cleanHost = hostname.replace(/^\[|\]$/g, '');
  const literalType = net.isIP(cleanHost);
  const records = literalType
    ? [{ address: cleanHost, family: literalType }]
    : await dns.promises.lookup(cleanHost, { all: true, verbatim: true });

  if (!records || records.length === 0) {
    throw Object.assign(new Error(`DNS resolution returned no records for ${hostname}`), {
      code: 'ENOTFOUND',
    });
  }

  if (!allowLocal) {
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw Object.assign(
          new Error(`Blocked SSRF target "${hostname}" resolved to restricted IP ${rec.address}`),
          { code: 'ERR_SSRF_BLOCKED' }
        );
      }
    }
  }
  return records;
}

function decodeBody(buffer, contentEncoding) {
  const enc = String(contentEncoding || '')
    .toLowerCase()
    .trim();
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return zlib.gunzipSync(buffer);
    if (enc === 'deflate') return zlib.inflateSync(buffer);
    if (enc === 'br' && typeof zlib.brotliDecompressSync === 'function') {
      return zlib.brotliDecompressSync(buffer);
    }
  } catch {
    return buffer;
  }
  return buffer;
}

function singleHttpRequest(urlObj, resolvedRecords, options) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const transport = urlObj.protocol === 'https:' ? https : http;
  const primary = resolvedRecords[0];

  const customLookup = (_hostname, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    if (opts && typeof opts === 'object' && opts.all) {
      callback(
        null,
        resolvedRecords.map((r) => ({ address: r.address, family: r.family }))
      );
      return;
    }
    callback(null, primary.address, primary.family);
  };

  const reqOptions = {
    protocol: urlObj.protocol,
    hostname: urlObj.hostname.replace(/^\[|\]$/g, ''),
    port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
    path: `${urlObj.pathname}${urlObj.search}`,
    method: options.method || 'GET',
    headers: {
      'user-agent': options.userAgent || USER_AGENT,
      accept:
        options.accept || 'text/html,application/xhtml+xml,application/xml,text/plain,*/*;q=0.8',
      'accept-encoding': 'gzip, deflate, br',
      ...(options.headers || {}),
    },
    lookup: customLookup,
    timeout: timeoutMs,
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(value);
    };

    const req = transport.request(reqOptions, (res) => {
      const chunks = [];
      let total = 0;

      res.on('data', (chunk) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > maxBytes) {
          req.destroy();
          res.destroy();
          finish(
            Object.assign(new Error(`Response exceeded maxBytes cap (${maxBytes} bytes)`), {
              code: 'EMAXBYTES',
            })
          );
          return;
        }
        chunks.push(buf);
      });

      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const decoded = decodeBody(raw, res.headers['content-encoding']);
        finish(null, {
          status: res.statusCode || 0,
          headers: res.headers,
          body: decoded.toString('utf8'),
          bytes: raw.length,
        });
      });

      res.on('error', (err) => finish(err));
    });

    req.on('timeout', () => {
      req.destroy();
      finish(
        Object.assign(new Error(`Request timed out after ${timeoutMs} ms: ${urlObj.href}`), {
          code: 'ETIMEDOUT',
        })
      );
    });

    req.on('error', (err) => finish(err));
    if (options.body) req.write(options.body);
    req.end();
  });
}

/**
 * SSRF-safe HTTP/HTTPS fetch with manual redirect re-validation, timeout, and maxBytes cap.
 */
async function fetchUrl(urlString, options = {}) {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const allowLocal = options.allowLocal === true;
  let currentUrl = validateUrl(urlString);
  const redirects = [];

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const records = await resolveAndValidateHost(currentUrl.hostname, { allowLocal });
    const res = await singleHttpRequest(currentUrl, records, options);
    const isRedirect =
      res.status >= 300 && res.status < 400 && typeof res.headers.location === 'string';

    if (!isRedirect) {
      return {
        url: urlString,
        finalUrl: currentUrl.href,
        status: res.status,
        headers: res.headers,
        body: res.body,
        bytes: res.bytes,
        redirects,
      };
    }

    if (hop === maxRedirects) {
      throw Object.assign(new Error(`Exceeded maxRedirects (${maxRedirects})`), {
        code: 'ERR_TOO_MANY_REDIRECTS',
      });
    }

    const nextHref = new URL(res.headers.location, currentUrl).href;
    redirects.push({ status: res.status, from: currentUrl.href, to: nextHref });
    currentUrl = validateUrl(nextHref);
  }
  throw new Error('Unreachable redirect loop termination');
}

/**
 * Resolve DNS TXT and MX records for a domain.
 */
async function dnsResolve(hostname) {
  const cleanHost = String(hostname || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0];
  if (!cleanHost) throw new Error('Hostname is required for dnsResolve');

  const [txtResult, mxResult] = await Promise.allSettled([
    dns.promises.resolveTxt(cleanHost),
    dns.promises.resolveMx(cleanHost),
  ]);

  const txtRecords =
    txtResult.status === 'fulfilled'
      ? txtResult.value.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks)))
      : [];
  const mxRecords =
    mxResult.status === 'fulfilled'
      ? mxResult.value.map((r) => ({ exchange: r.exchange, priority: r.priority }))
      : [];

  return {
    hostname: cleanHost,
    txtRecords,
    mxRecords,
    errors: {
      txt:
        txtResult.status === 'rejected'
          ? txtResult.reason?.code || txtResult.reason?.message
          : null,
      mx: mxResult.status === 'rejected' ? mxResult.reason?.code || mxResult.reason?.message : null,
    },
  };
}

module.exports = {
  fetchUrl,
  dnsResolve,
  isPrivateIp,
  validateUrl,
};
