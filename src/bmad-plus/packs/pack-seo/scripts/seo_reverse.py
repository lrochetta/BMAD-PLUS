#!/usr/bin/env python3
"""
SEO Reverse — Tier 0 URL section clustering, GEO liftability inspection,
and Tier 2 intelligence payload normalization.

Uses ONLY stdlib + requests, beautifulsoup4, defusedxml (no extra dependencies),
and routes all HTTP fetches through seo_fetch's SSRF-hardened pinned session.

Author: Laurent Rochetta
License: MIT
"""

import argparse
import json
import os
import re
import sys
from collections import defaultdict
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse

try:
    from bs4 import BeautifulSoup
except ImportError:
    print("Error: beautifulsoup4 required. Install: pip install beautifulsoup4", file=sys.stderr)
    sys.exit(1)

try:
    from defusedxml import ElementTree as ET
except ImportError:
    print("Error: defusedxml library required. Install: pip install defusedxml", file=sys.stderr)
    sys.exit(1)

try:
    import requests
except ImportError:
    print("Error: requests library required. Install: pip install requests", file=sys.stderr)
    sys.exit(1)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from seo_fetch import ALLOWED_SCHEMES, USER_AGENTS, UnsafeURLError, create_session
except ImportError:
    print(
        "Error: seo_fetch.create_session is required (SSRF protection). "
        "Ensure seo_fetch.py is present alongside seo_reverse.py.",
        file=sys.stderr,
    )
    sys.exit(1)

try:
    import lxml  # noqa: F401
    HTML_PARSER = "lxml"
except ImportError:
    HTML_PARSER = "html.parser"


DEFAULT_TIMEOUT = 15
DEFAULT_MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 5

LOCALE_SEGMENTS = frozenset({
    "en", "fr", "us", "de", "es", "uk", "ca", "au", "it", "pt", "nl",
    "ja", "jp", "ko", "zh", "br", "mx", "ch", "be", "at", "se", "no",
    "dk", "fi", "pl", "ie", "nz", "sg", "in",
})
LOCALE_REGION_RE = re.compile(r"^[a-z]{2}-[a-z]{2}$")

PROGRAMMATIC_SECTIONS = frozenset({
    "vs", "alternatives", "alternative", "templates", "template",
    "integrations", "integration", "tools", "tool", "glossary",
    "compare", "comparisons", "calculators", "calculator",
    "examples", "prompts", "directory", "schemas",
})

AI_CRAWLERS = (
    "GPTBot",
    "ClaudeBot",
    "PerplexityBot",
    "OAI-SearchBot",
    "Google-Extended",
)

TIER2_METRICS = (
    "organic_traffic_est",
    "referring_domains",
    "ai_overview_citations",
    "brand_share",
)

DEFINITION_RE = re.compile(r"\b(?:is|are|refers to|means|helps|lets)\b", re.IGNORECASE)
DATE_TEXT_RE = re.compile(
    r"\b(?:updated|published|last modified)\b[:\s-]*"
    r"([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)


def fetch_url(
    url: str,
    timeout: int = DEFAULT_TIMEOUT,
    max_bytes: int = DEFAULT_MAX_BYTES,
    user_agent: str = "default",
) -> Dict[str, Any]:
    """Centralized SSRF-safe HTTP GET with manual redirect revalidation and byte cap."""
    result: Dict[str, Any] = {
        "url": url,
        "final_url": None,
        "status_code": None,
        "content": None,
        "content_type": None,
        "content_length": 0,
        "truncated": False,
        "error": None,
    }

    parsed = urlparse(url)
    if not parsed.scheme:
        url = f"https://{url}"
        parsed = urlparse(url)

    if parsed.scheme not in ALLOWED_SCHEMES:
        result["error"] = f"Invalid URL scheme: {parsed.scheme}"
        return result

    current_url = url
    headers = {"User-Agent": USER_AGENTS.get(user_agent, user_agent)}
    session = create_session()
    try:
        hops = 0
        response = None
        while True:
            response = session.get(
                current_url,
                headers=headers,
                timeout=timeout,
                allow_redirects=False,
                stream=True,
            )
            if not response.is_redirect:
                break
            location = response.headers.get("Location")
            response.close()
            if not location:
                break
            next_url = urljoin(current_url, location)
            if urlparse(next_url).scheme not in ALLOWED_SCHEMES:
                result["error"] = f"Blocked redirect to non-HTTP(S) URL: {next_url}"
                return result
            hops += 1
            if hops > MAX_REDIRECTS:
                result["error"] = f"Too many redirects (max {MAX_REDIRECTS})"
                return result
            current_url = next_url

        chunks: List[bytes] = []
        total = 0
        truncated = False
        for chunk in response.iter_content(chunk_size=16384):
            if not chunk:
                continue
            remaining = max_bytes - total
            if len(chunk) > remaining:
                chunks.append(chunk[:remaining])
                total += remaining
                truncated = True
                break
            chunks.append(chunk)
            total += len(chunk)

        raw = b"".join(chunks)
        encoding = response.encoding or "utf-8"
        result["final_url"] = current_url
        result["status_code"] = response.status_code
        result["content_type"] = response.headers.get("Content-Type", "")
        result["content_length"] = total
        result["truncated"] = truncated
        result["content"] = raw.decode(encoding, errors="replace")
        response.close()
    except UnsafeURLError as exc:
        result["error"] = f"Blocked (SSRF protection): {exc}"
    except requests.RequestException as exc:
        result["error"] = f"Request failed: {exc}"
    finally:
        session.close()

    return result


def _clean_host(host_or_url: Optional[str]) -> str:
    if not host_or_url:
        return ""
    raw = host_or_url.strip().lower()
    if "://" in raw:
        raw = urlparse(raw).hostname or ""
    else:
        raw = raw.split("/")[0].split(":")[0]
    return raw[4:] if raw.startswith("www.") else raw


def _is_locale_segment(segment: str) -> bool:
    low = segment.lower()
    return low in LOCALE_SEGMENTS or bool(LOCALE_REGION_RE.fullmatch(low))


def _strip_locale_segments(segments: List[str]) -> tuple:
    stripped = 0
    idx = 0
    while idx < len(segments) and _is_locale_segment(segments[idx]):
        stripped += 1
        idx += 1
    return segments[idx:], stripped


def cluster_urls_by_section(urls: List[str], domain: Optional[str] = None) -> Dict[str, Any]:
    """Group URLs by subdomain or first non-locale path folder and spot programmatic templates."""
    base_domain = _clean_host(domain)
    if not base_domain:
        for u in urls:
            candidate = _clean_host(u)
            if candidate:
                base_domain = candidate
                break

    buckets: Dict[str, List[str]] = defaultdict(list)
    stripped_total = 0

    for raw_url in urls:
        if not raw_url or not isinstance(raw_url, str):
            continue
        parsed = urlparse(raw_url.strip())
        host = _clean_host(parsed.netloc) if parsed.netloc else base_domain

        if base_domain and host and host != base_domain and host.endswith(f".{base_domain}"):
            sub = host[: -(len(base_domain) + 1)]
            section = f"subdomain:{sub}"
        else:
            raw_segments = [seg for seg in parsed.path.split("/") if seg]
            remaining, stripped_count = _strip_locale_segments(raw_segments)
            stripped_total += stripped_count
            section = f"/{remaining[0].lower()}/" if remaining else "/"

        buckets[section].append(raw_url.strip())

    total = sum(len(items) for items in buckets.values())
    sections = []
    programmatic_candidates = []

    for section, items in sorted(buckets.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        slug = section.strip("/").lower()
        if section.startswith("subdomain:"):
            slug = section.split(":", 1)[1].lower()
        is_prog = slug in PROGRAMMATIC_SECTIONS
        if is_prog:
            programmatic_candidates.append(section)
        sections.append({
            "section": section,
            "count": len(items),
            "share": round(len(items) / total, 4) if total else 0.0,
            "is_programmatic_candidate": is_prog,
            "sample_urls": items[:5],
        })

    return {
        "domain": base_domain or None,
        "total_urls": total,
        "sections": sections,
        "programmatic_candidates": programmatic_candidates,
        "locale_prefixes_stripped": stripped_total,
    }


def _parse_robots_ai_rules(robots_txt: Optional[str]) -> Dict[str, str]:
    if robots_txt is None:
        return {bot: "unverified" for bot in AI_CRAWLERS}

    rules: Dict[str, List[tuple]] = defaultdict(list)
    current_agents: List[str] = []

    for raw_line in robots_txt.splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            if not line:
                current_agents = []
            continue
        directive, value = [part.strip() for part in line.split(":", 1)]
        low_dir = directive.lower()
        if low_dir == "user-agent":
            if current_agents and rules and any(rules[a] for a in current_agents if a in rules):
                current_agents = [value.lower()]
            else:
                current_agents.append(value.lower())
        elif low_dir in ("allow", "disallow") and current_agents:
            for agent in current_agents:
                rules[agent].append((low_dir, value))

    status: Dict[str, str] = {}
    wildcard_rules = rules.get("*", [])
    for bot in AI_CRAWLERS:
        bot_rules = rules.get(bot.lower()) or wildcard_rules
        if not bot_rules:
            status[bot] = "unspecified"
            continue
        disallows = [val for d, val in bot_rules if d == "disallow" and val]
        allows = [val for d, val in bot_rules if d == "allow" and val]
        if "/" in disallows and "/" not in allows:
            status[bot] = "disallowed"
        elif disallows:
            status[bot] = "partial"
        else:
            status[bot] = "allowed"
    return status


def _extract_jsonld_objects(soup: BeautifulSoup) -> List[Dict[str, Any]]:
    objects: List[Dict[str, Any]] = []
    for script in soup.find_all("script", attrs={"type": re.compile(r"application/ld\+json", re.I)}):
        text = script.string or script.get_text()
        if not text or not text.strip():
            continue
        try:
            data = json.loads(text)
        except (json.JSONDecodeError, TypeError):
            continue
        stack = data if isinstance(data, list) else [data]
        while stack:
            item = stack.pop(0)
            if not isinstance(item, dict):
                continue
            objects.append(item)
            graph = item.get("@graph")
            if isinstance(graph, list):
                stack.extend(graph)
    return objects


def inspect_page_geo_signals(
    html: str,
    url: str = "",
    robots_txt: Optional[str] = None,
    llms_txt: Optional[str] = None,
) -> Dict[str, Any]:
    """Inspect an HTML page (+ optional robots.txt / llms.txt) for GEO liftability signals."""
    soup = BeautifulSoup(html or "", HTML_PARSER)

    # AI crawler access
    ai_crawlers = _parse_robots_ai_rules(robots_txt)

    # JSON-LD schemas
    jsonld_objects = _extract_jsonld_objects(soup)
    schema_types: List[str] = []
    ld_author: Optional[str] = None
    ld_published: Optional[str] = None
    ld_modified: Optional[str] = None
    for obj in jsonld_objects:
        raw_type = obj.get("@type")
        if isinstance(raw_type, list):
            schema_types.extend(str(t) for t in raw_type)
        elif isinstance(raw_type, str):
            schema_types.append(raw_type)

        if not ld_author and obj.get("author"):
            author_val = obj["author"]
            if isinstance(author_val, dict):
                ld_author = author_val.get("name")
            elif isinstance(author_val, list) and author_val and isinstance(author_val[0], dict):
                ld_author = author_val[0].get("name")
            elif isinstance(author_val, str):
                ld_author = author_val

        ld_published = ld_published or obj.get("datePublished")
        ld_modified = ld_modified or obj.get("dateModified")

    schema_types = sorted(set(schema_types))

    # Title & H1
    title_text = soup.title.get_text(" ", strip=True) if soup.title else ""
    h1_tag = soup.find("h1")
    h1_text = h1_tag.get_text(" ", strip=True) if h1_tag else ""

    # Main content container
    main_container = soup.find("main") or soup.find("article") or soup.body or soup
    paragraphs = [
        p.get_text(" ", strip=True)
        for p in main_container.find_all("p")
        if len(p.get_text(" ", strip=True).split()) >= 5
    ]
    lead_text = paragraphs[0] if paragraphs else ""
    lead_words = lead_text.split()
    lead_word_count = len(lead_words)
    direct_answer_first = bool(
        lead_text and (10 <= lead_word_count <= 75 or DEFINITION_RE.search(" ".join(lead_words[:60])))
    )

    # FAQ / Table / List presence
    tables = main_container.find_all("table")
    lists = main_container.find_all(["ul", "ol"])
    question_headings = [
        h.get_text(" ", strip=True)
        for h in main_container.find_all(["h2", "h3"])
        if h.get_text(" ", strip=True).endswith("?")
    ]
    details_blocks = main_container.find_all("details")
    has_faq = bool("FAQPage" in schema_types or question_headings or details_blocks)

    # Named author
    meta_author = soup.find("meta", attrs={"name": re.compile(r"^author$", re.I)})
    rel_author = soup.find(attrs={"rel": "author"}) or soup.find(attrs={"itemprop": "author"})
    class_author = soup.find(class_=re.compile(r"\bauthor(?:-name)?\b", re.I))
    named_author = (
        (meta_author.get("content") if meta_author else None)
        or (rel_author.get_text(" ", strip=True) if rel_author else None)
        or (class_author.get_text(" ", strip=True) if class_author else None)
        or ld_author
    )
    if named_author:
        named_author = named_author.strip() or None

    # Visible publish/update dates
    meta_pub = soup.find("meta", attrs={"property": "article:published_time"})
    meta_mod = soup.find("meta", attrs={"property": "article:modified_time"})
    time_tag = soup.find("time")
    published_date = (
        (meta_pub.get("content") if meta_pub else None)
        or ld_published
        or (time_tag.get("datetime") or time_tag.get_text(" ", strip=True) if time_tag else None)
    )
    updated_date = (meta_mod.get("content") if meta_mod else None) or ld_modified
    if not updated_date:
        text_match = DATE_TEXT_RE.search(main_container.get_text(" ", strip=True))
        if text_match:
            updated_date = text_match.group(1)

    has_visible_dates = bool(published_date or updated_date)

    # llms.txt & markdown parity check
    if llms_txt is None:
        llms_status = "unverified"
        llms_links = 0
        markdown_parity = "unverified"
    elif not llms_txt.strip():
        llms_status = "missing"
        llms_links = 0
        markdown_parity = "missing"
    else:
        llms_status = "present"
        llms_links = len(re.findall(r"\]\((?:https?://|/)", llms_txt))
        probe_terms = [
            tok.lower()
            for tok in re.split(r"\W+", f"{title_text} {h1_text}")
            if len(tok) >= 4
        ]
        low_llms = llms_txt.lower()
        hits = sum(1 for tok in set(probe_terms) if tok in low_llms)
        if not probe_terms:
            markdown_parity = "present"
        elif hits >= max(1, len(set(probe_terms)) // 2):
            markdown_parity = "matched"
        elif hits > 0:
            markdown_parity = "partial"
        else:
            markdown_parity = "unmatched"

    # Template vs editorial cues
    cues: List[str] = []
    parsed_path = urlparse(url).path.lower() if url else ""
    path_segs = [s for s in parsed_path.split("/") if s]
    _, _ = _strip_locale_segments(path_segs)
    remaining_segs, _ = _strip_locale_segments(path_segs)
    first_seg = remaining_segs[0] if remaining_segs else ""
    if first_seg in PROGRAMMATIC_SECTIONS:
        cues.append(f"programmatic_section:{first_seg}")
    if tables:
        cues.append("comparison_or_data_table")
    if re.search(r"\b(?:vs\.?|alternatives?|pricing|template|calculator)\b", f"{h1_text} {title_text}", re.I):
        cues.append("commercial_or_comparison_heading")
    if soup.find("article") or any(t in schema_types for t in ("Article", "BlogPosting", "NewsArticle")):
        cues.append("article_markup")
    if named_author:
        cues.append("named_author")
    body_words = len(main_container.get_text(" ", strip=True).split())
    if body_words >= 400:
        cues.append("long_form_prose")

    if first_seg in PROGRAMMATIC_SECTIONS or ("comparison_or_data_table" in cues and "article_markup" not in cues):
        archetype = "programmatic-template"
    elif "article_markup" in cues or ("named_author" in cues and "long_form_prose" in cues):
        archetype = "editorial"
    elif "commercial_or_comparison_heading" in cues:
        archetype = "commercial"
    else:
        archetype = "unknown"

    return {
        "url": url or None,
        "title": title_text or None,
        "h1": h1_text or None,
        "ai_crawlers": ai_crawlers,
        "llms_txt": {
            "status": llms_status,
            "link_count": llms_links,
            "markdown_parity": markdown_parity,
        },
        "schema_types": schema_types,
        "direct_answer": {
            "lead_word_count": lead_word_count,
            "direct_answer_first": direct_answer_first,
            "lead_preview": lead_text[:200] if lead_text else None,
        },
        "has_faq": has_faq,
        "faq_question_count": len(question_headings) + len(details_blocks),
        "has_table": len(tables) > 0,
        "table_count": len(tables),
        "list_count": len(lists),
        "has_named_author": bool(named_author),
        "named_author": named_author,
        "has_visible_dates": has_visible_dates,
        "published_date": published_date,
        "updated_date": updated_date,
        "page_archetype": archetype,
        "template_vs_editorial_cues": cues,
        "word_count": body_words,
    }


def normalize_intel_report(
    tier0_data: Dict[str, Any],
    tier2_payload: Optional[Dict[str, Any]] = None,
    adapter: str = "tier0",
) -> Dict[str, Any]:
    """Normalize Tier 0 observations + optional Tier 2 adapter data, marking absent fields unverified."""
    payload = tier2_payload if isinstance(tier2_payload, dict) else {}
    supplied_provenance = payload.get("provenance") if isinstance(payload.get("provenance"), dict) else {}

    domain = (
        (tier0_data or {}).get("domain")
        or payload.get("domain")
        or "unverified"
    )

    metrics: Dict[str, Any] = {}
    provenance: Dict[str, str] = {}
    unverified_fields: List[str] = []

    for field in TIER2_METRICS:
        val = payload.get(field)
        if val is None or val == "":
            metrics[field] = "unverified"
            provenance[field] = "unverified"
            unverified_fields.append(field)
        else:
            metrics[field] = val
            provenance[field] = str(supplied_provenance.get(field) or "observed")

    for optional_list in ("top_sections", "link_magnets", "monthly_searches"):
        val = payload.get(optional_list)
        if val is None:
            metrics[optional_list] = "unverified"
            provenance[optional_list] = "unverified"
        else:
            metrics[optional_list] = val
            provenance[optional_list] = str(supplied_provenance.get(optional_list) or "observed")

    return {
        "schema_version": 1,
        "adapter": adapter or "tier0",
        "domain": domain,
        "epistemic_status": "partial" if unverified_fields else "verified",
        "tier0": tier0_data or {},
        "metrics": metrics,
        "provenance": provenance,
        "unverified_fields": unverified_fields,
    }


def parse_sitemap_xml(xml_text: str) -> List[str]:
    """Safely parse XML sitemap <loc> URLs using defusedxml (XXE-hardened)."""
    if not xml_text or not xml_text.strip():
        return []
    try:
        root = ET.fromstring(xml_text.encode("utf-8") if isinstance(xml_text, str) else xml_text)
    except ET.ParseError:
        return []
    urls: List[str] = []
    for elem in root.iter():
        if elem.tag.endswith("loc") and elem.text:
            loc = elem.text.strip()
            if loc:
                urls.append(loc)
    return urls


def run_tier0_recon(target: str, max_sitemap_urls: int = 500) -> Dict[str, Any]:
    """Run live Tier 0 fetch (homepage + robots.txt + llms.txt + sitemap.xml) via fetch_url."""
    base_url = target if "://" in target else f"https://{target}"
    parsed = urlparse(base_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"

    home_res = fetch_url(base_url)
    robots_res = fetch_url(f"{origin}/robots.txt")
    llms_res = fetch_url(f"{origin}/llms.txt")
    sitemap_res = fetch_url(f"{origin}/sitemap.xml")

    robots_txt = robots_res["content"] if robots_res["status_code"] == 200 else ""
    llms_txt = llms_res["content"] if llms_res["status_code"] == 200 else ""
    sitemap_urls = (
        parse_sitemap_xml(sitemap_res["content"] or "")[:max_sitemap_urls]
        if sitemap_res["status_code"] == 200
        else []
    )
    if not sitemap_urls:
        sitemap_urls = [home_res["final_url"] or base_url]

    sections = cluster_urls_by_section(sitemap_urls, domain=parsed.netloc)
    geo = inspect_page_geo_signals(
        home_res["content"] or "",
        url=home_res["final_url"] or base_url,
        robots_txt=robots_txt if robots_res["error"] is None else None,
        llms_txt=llms_txt if llms_res["error"] is None else None,
    )
    return {
        "domain": _clean_host(parsed.netloc),
        "origin": origin,
        "fetch_errors": {
            k: v["error"]
            for k, v in (
                ("homepage", home_res),
                ("robots", robots_res),
                ("llms", llms_res),
                ("sitemap", sitemap_res),
            )
            if v["error"]
        },
        "sections": sections,
        "homepage_geo": geo,
    }


def main():
    parser = argparse.ArgumentParser(
        description="SEO Reverse — Tier 0 section clustering, GEO signals & report normalizer"
    )
    parser.add_argument("target", nargs="?", default="", help="Target domain or URL")
    parser.add_argument("--fetch", action="store_true", help="Fetch homepage, robots.txt, llms.txt, sitemap.xml")
    parser.add_argument("--urls-file", help="Path to newline-delimited URL list")
    parser.add_argument("--html-file", help="Path to saved HTML file for GEO signal inspection")
    parser.add_argument("--robots-file", help="Optional robots.txt file for crawler checks")
    parser.add_argument("--llms-file", help="Optional llms.txt file for parity checks")
    parser.add_argument("--adapter-json", help="Optional Tier 2 adapter JSON payload file")
    parser.add_argument("--adapter", default="tier0", help="Adapter identifier (default: tier0)")
    parser.add_argument("--json", "-j", action="store_true", help="Output JSON")

    args = parser.parse_args()

    tier0: Dict[str, Any] = {"domain": _clean_host(args.target) or None}

    if args.fetch and args.target:
        tier0 = run_tier0_recon(args.target)

    if args.urls_file:
        with open(args.urls_file, "r", encoding="utf-8") as fh:
            urls = [line.strip() for line in fh if line.strip()]
        tier0["sections"] = cluster_urls_by_section(urls, domain=args.target or None)

    if args.html_file:
        with open(args.html_file, "r", encoding="utf-8") as fh:
            html_text = fh.read()
        robots_text = None
        llms_text = None
        if args.robots_file:
            with open(args.robots_file, "r", encoding="utf-8") as rf:
                robots_text = rf.read()
        if args.llms_file:
            with open(args.llms_file, "r", encoding="utf-8") as lf:
                llms_text = lf.read()
        tier0["page_geo"] = inspect_page_geo_signals(
            html_text,
            url=args.target or "",
            robots_txt=robots_text,
            llms_txt=llms_text,
        )

    tier2_payload = None
    if args.adapter_json:
        with open(args.adapter_json, "r", encoding="utf-8") as af:
            tier2_payload = json.load(af)

    report = normalize_intel_report(tier0, tier2_payload=tier2_payload, adapter=args.adapter)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
