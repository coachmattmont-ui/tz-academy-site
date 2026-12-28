/**
 * Academy A/B router for Cloudflare Workers static assets.
 *
 * /academy/ stays the only indexable Academy URL.
 * Query overrides (?variant=a|b) win, then the assignment cookie, then control.
 * Search crawlers always receive Variant A so indexed content stays stable.
 */

const COOKIE = "tz_academy_variant";
const CONTROL = "control";
const VARIANT_B = "variant-b";

function academyRoot(pathname) {
  return pathname === "/academy" || pathname === "/academy/";
}

function parseVariant(value) {
  if (!value) return null;
  const v = String(value).trim().toLowerCase();
  if (v === "a" || v === "control" || v === "variant-a") return CONTROL;
  if (v === "b" || v === "variant-b" || v === "variant_b") return VARIANT_B;
  return null;
}

function readCookie(header, name) {
  if (!header) return null;
  const parts = header.split(";");
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("=") || "");
  }
  return null;
}

function isCrawler(ua) {
  return /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora|pinterest|redditbot|applebot|semrush|ahrefs|duckduck|yandex|baidu|linkedinbot|twitterbot/i.test(
    ua || ""
  );
}

function cookieHeader(variant) {
  return `${COOKIE}=${encodeURIComponent(variant)}; Path=/academy; SameSite=Lax; Max-Age=2592000`;
}

async function serveAcademyVariant(request, env, variant) {
  const url = new URL(request.url);
  // Directory URLs avoid Cloudflare html_handling 307s from */index.html.
  const assetPath =
    variant === VARIANT_B ? "/academy/variant-b/" : "/academy/control/";
  const assetUrl = new URL(assetPath, url.origin);
  const assetResponse = await env.ASSETS.fetch(new Request(assetUrl, request));

  let response = assetResponse;
  if (assetResponse.ok) {
    let html = await assetResponse.text();
    // Helper files are noindex; the canonical /academy/ URL stays indexable.
    html = html.replace(
      /<meta\s+name=["']robots["']\s+content=["']noindex,\s*nofollow["']\s*\/?>/i,
      ""
    );
    response = new Response(html, assetResponse);
  }

  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.append("Vary", "Cookie");
  headers.set("X-Academy-Variant", variant);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!academyRoot(url.pathname) || request.method !== "GET") {
      return env.ASSETS.fetch(request);
    }

    const queryVariant = parseVariant(url.searchParams.get("variant"));
    const cookieVariant = parseVariant(
      readCookie(request.headers.get("Cookie"), COOKIE)
    );
    const crawler = isCrawler(request.headers.get("User-Agent"));

    let variant = CONTROL;
    if (queryVariant) variant = queryVariant;
    else if (crawler) variant = CONTROL;
    else if (cookieVariant) variant = cookieVariant;

    const response = await serveAcademyVariant(request, env, variant);

    if (queryVariant) {
      const headers = new Headers(response.headers);
      headers.append("Set-Cookie", cookieHeader(queryVariant));
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return response;
  },
};
