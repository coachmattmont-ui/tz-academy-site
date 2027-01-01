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

const site = {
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

// Microsoft Clarity is injected into every HTML page, including future pages.
// Default masking is unchanged. Only the live Training Zone domains load Clarity.
const CLARITY_JS = [
  '(function(c,l,a,r,i,t,y){',
  '        var host = l.location.hostname.toLowerCase();',
  '        if (host !== "trainingzoneutah.com" && host !== "www.trainingzoneutah.com") return;',
  '        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};',
  '        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;',
  '        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);',
  '    })(window, document, "clarity", "script", "1021y4f8547");'
].join(String.fromCharCode(10));

const CLARITY_SNIPPET = [
  '',
  '<!-- Microsoft Clarity -->',
  '<script id="tz-clarity" type="text/javascript">',
  '    ' + CLARITY_JS,
  '</script>',
  '<!-- End Microsoft Clarity -->'
].join(String.fromCharCode(10));

export function applyClarity(html) {
  if (!html || html.includes('id="tz-clarity"') || html.includes("1021y4f8547")) return html;
  const marker = "<!-- End Google tag -->";
  const end = html.indexOf(marker);
  if (end !== -1) {
    const pos = end + marker.length;
    return html.slice(0, pos) + CLARITY_SNIPPET + html.slice(pos);
  }
  // New pages may not include Google Analytics yet.
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (!head) return html;
  let pos = head.index + head[0].length;
  const charset = /^\s*<meta\s+charset=[^>]*>/i.exec(html.slice(pos));
  if (charset) pos += charset[0].length;
  return html.slice(0, pos) + CLARITY_SNIPPET + html.slice(pos);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET") return site.fetch(request, env, ctx);

    const path = new URL(request.url).pathname;
    const last = path.slice(path.lastIndexOf("/") + 1);
    if (last.includes(".") && !last.toLowerCase().endsWith(".html")) {
      return site.fetch(request, env, ctx);
    }

    // Fetch the full page so a cached pre-Clarity response cannot be revalidated as current.
    let assetRequest = request;
    if (request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since")) {
      assetRequest = new Request(request);
      assetRequest.headers.delete("If-None-Match");
      assetRequest.headers.delete("If-Modified-Since");
    }
    const response = await site.fetch(assetRequest, env, ctx);
    const type = response.headers.get("content-type") || "";
    if (!type.toLowerCase().includes("text/html") || !response.body) return response;

    const original = await response.text();
    const html = applyClarity(original);
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    const etag = headers.get("ETag");
    if (etag && html !== original) {
      const updated = etag.endsWith('"') ? etag.slice(0, -1) + '-clarity-1021y4f8547"' : etag;
      headers.set("ETag", updated);
      const normalize = (value) => {
        const v = value.trim();
        return v.startsWith("W/") ? v.slice(2) : v;
      };
      const matches = (request.headers.get("If-None-Match") || "").split(",").map(normalize);
      if (response.status === 200 && (matches.includes(normalize(updated)) || matches.includes("*"))) {
        const notModified = new Headers(headers);
        // Preserve cookies generated by the Academy variant router.
        return new Response(null, { status: 304, headers: notModified });
      }
    }
    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
