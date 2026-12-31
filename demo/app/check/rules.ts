/** Checks a page from its HTML alone. Runs in the browser: scripts in the page never run and nothing is sent. */
export type Finding = {
  id: string;
  category: string;
  title: string;
  passed: boolean;
  points: number;
  found: string;
  problem: string;
  fix: string;
  examples: string[];
};
export type Result = {
  title: string;
  total: number;
  breakdown: { category: string; score: number }[];
  checks: Finding[];
};

/**
 * Same formula as the full app (packages/core/src/model.ts). Security weighs less here and
 * technical quality more, because page code does not show the server's security headers.
 */
const weights: Record<string, number> = {
  Performance: 25,
  Accessibility: 20,
  SEO: 20,
  "Technical quality": 15,
  "Mobile experience": 15,
  "Security headers": 5,
};
const names: Record<string, string> = { "Security headers": "Security" };

const snippet = (el: Element) => {
  const tag = (el.cloneNode(false) as Element).outerHTML;
  return tag.length > 140 ? `${tag.slice(0, 137)}...` : tag;
};
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Leaves out noscript, as a browser with JavaScript does. DOMParser reads it as normal code, so the
 * tracking picture that Meta puts there would count as a bad image and end the head early.
 */
function withoutNoscript(html: string) {
  const opening = /<!--|<(script|style|noscript)\b/gi;
  let kept = "";
  let from = 0;
  for (let m = opening.exec(html); m; m = opening.exec(html)) {
    const closing = m[1] ? new RegExp(`</${m[1]}\\s*>`, "gi") : /-->/g;
    closing.lastIndex = opening.lastIndex;
    if (!closing.exec(html)) break;
    if (m[1]?.toLowerCase() === "noscript") {
      kept += html.slice(from, m.index);
      from = closing.lastIndex;
    }
    opening.lastIndex = closing.lastIndex;
  }
  return kept + html.slice(from);
}

const countArabic = (text: string) =>
  (text.match(/[\u0600-\u06FF]/g) ?? []).length;

function named(el: Element) {
  return Boolean(
    el.textContent?.trim() ||
    el.getAttribute("aria-label")?.trim() ||
    el.getAttribute("aria-labelledby")?.trim() ||
    el.getAttribute("title")?.trim() ||
    el.getAttribute("value")?.trim() ||
    [...el.querySelectorAll("img[alt], [aria-label], svg title")].some((x) =>
      (
        x.getAttribute("alt") ??
        x.getAttribute("aria-label") ??
        x.textContent
      )?.trim(),
    ),
  );
}

export function checkHtml(html: string): Result {
  const doc = new DOMParser().parseFromString(
    withoutNoscript(html),
    "text/html",
  );
  const all = (q: string) => [...doc.querySelectorAll(q)];
  /** Leaves out what screen readers do not get to see. */
  const spoken = (q: string) =>
    all(q).filter((x) => !x.closest('[hidden], [aria-hidden="true"]'));
  const meta = (q: string) =>
    doc.querySelector(q)?.getAttribute("content")?.trim() ?? "";
  const checks: Finding[] = [];
  const add = (
    category: string,
    title: string,
    points: number,
    bad: boolean | Element[],
    found: string,
    problem: string,
    fix: string,
  ) => {
    const list = Array.isArray(bad) ? bad : [];
    checks.push({
      id: title.toLowerCase().replace(/[^a-z]+/g, "-"),
      category,
      title,
      passed: Array.isArray(bad) ? bad.length === 0 : !bad,
      points,
      found,
      problem,
      fix,
      examples: list.slice(0, 3).map(snippet),
    });
  };

  const images = all("img");
  const visible = doc.body?.cloneNode(true) as HTMLElement | undefined;
  visible?.querySelectorAll("script,style,template").forEach((x) => {
    x.remove();
  });
  const words = (visible?.textContent ?? "").replace(/\s+/g, " ").trim();
  const arabic = countArabic(words);
  const latin = (words.match(/[A-Za-z]/g) ?? []).length;

  // Accessibility
  const lang = doc.documentElement.getAttribute("lang")?.trim() ?? "";
  add(
    "Accessibility",
    "Page language",
    15,
    !lang,
    lang || "Missing",
    "The page does not say which language it is in, so screen readers may read it in the wrong voice.",
    'Add the language to the html tag, for example lang="ar" or lang="en".',
  );
  if (arabic > latin && arabic > 20) {
    const rtl = all('[dir="rtl" i]').some(
      (x) => countArabic(x.textContent ?? "") > arabic / 2,
    );
    add(
      "Accessibility",
      "Arabic direction",
      8,
      !rtl,
      rtl ? 'dir="rtl"' : "Missing",
      "Most of the text is Arabic, but the page is not set to read from right to left.",
      'Add dir="rtl" to the html tag.',
    );
  }
  const noAlt = spoken("img").filter(
    (x) =>
      !x.hasAttribute("alt") &&
      !x.getAttribute("aria-label") &&
      !/^(presentation|none)$/i.test(x.getAttribute("role") ?? ""),
  );
  add(
    "Accessibility",
    "Image descriptions",
    10,
    noAlt,
    images.length
      ? `${noAlt.length} of ${plural(images.length, "image")} without one`
      : "No images",
    "Some images have no description, so blind visitors and search engines cannot tell what they show.",
    'Add a short alt text to each image. Use alt="" when the image is only decoration.',
  );
  const fields = spoken(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]), select, textarea",
  );
  const labels = new Set(all("label[for]").map((x) => x.getAttribute("for")));
  const noLabel = fields.filter(
    (x) =>
      !x.closest("label") &&
      !(x.id && labels.has(x.id)) &&
      !x.getAttribute("aria-label") &&
      !x.getAttribute("aria-labelledby") &&
      !x.getAttribute("title"),
  );
  add(
    "Accessibility",
    "Form labels",
    12,
    noLabel,
    fields.length
      ? `${noLabel.length} of ${plural(fields.length, "field")} without one`
      : "No form fields",
    "Some form fields have no label. Placeholder text is not enough, because it disappears when people type.",
    "Add a label to every field.",
  );
  const noName = spoken("a[href], button").filter((x) => !named(x));
  add(
    "Accessibility",
    "Buttons and links with names",
    8,
    noName,
    noName.length ? `${noName.length} without a name` : "All named",
    "Some buttons or links are only an icon, so a screen reader cannot say what they do.",
    "Add text or an aria-label to each one.",
  );
  const levels = all("h1,h2,h3,h4,h5,h6");
  const skipped = levels.filter(
    (x, i) => i > 0 && +x.tagName[1] - +levels[i - 1].tagName[1] > 1,
  );
  add(
    "Accessibility",
    "Heading order",
    8,
    skipped,
    skipped.length ? `${skipped.length} skipped` : "In order",
    "Some headings skip a level, which makes the page harder to follow with a screen reader.",
    "Go down one level at a time: h1, then h2, then h3.",
  );
  add(
    "Accessibility",
    "Main area",
    5,
    !doc.querySelector("main, [role=main]"),
    doc.querySelector("main, [role=main]") ? "Found" : "Missing",
    "The page does not mark its main content, so keyboard users cannot jump straight to it.",
    "Wrap the main content in a main tag.",
  );

  // SEO
  const title = doc.title.trim();
  add(
    "SEO",
    "Page title",
    title ? 6 : 15,
    title.length < 10 || title.length > 65,
    title ? `${title} (${title.length} letters)` : "Missing",
    title
      ? "The title is too short to say what the page is, or too long to fit in Google."
      : "The page has no title, so Google and browser tabs have nothing to show.",
    "Write a title of 10 to 65 letters with the business name and what it does.",
  );
  const description = meta('meta[name="description" i]');
  add(
    "SEO",
    "Description for Google",
    8,
    description.length < 50 || description.length > 170,
    description ? `${description.length} letters` : "Missing",
    description
      ? "The description is too short to be useful, or so long that Google cuts it."
      : "There is no description, so Google picks its own text for the search result.",
    "Write one or two sentences, 50 to 170 letters, that say why someone should visit.",
  );
  const h1 = all("h1");
  add(
    "SEO",
    "Main heading",
    8,
    h1.length !== 1,
    plural(h1.length, "main heading"),
    h1.length
      ? "The page has more than one main heading, so its topic is not clear."
      : "The page has no main heading.",
    "Use one h1 that says what the page is about.",
  );
  add(
    "SEO",
    "Share preview",
    6,
    !meta('meta[property="og:title" i]') ||
      !meta('meta[property="og:image" i]'),
    meta('meta[property="og:title" i]')
      ? meta('meta[property="og:image" i]')
        ? "Title and picture"
        : "No picture"
      : "Missing",
    "A link sent on WhatsApp or Facebook shows without a title or a picture.",
    "Add og:title, og:description and og:image tags.",
  );
  const canonical = doc
    .querySelector('link[rel~="canonical" i]')
    ?.getAttribute("href");
  add(
    "SEO",
    "Main address",
    4,
    !canonical,
    canonical || "Missing",
    "If the page opens from more than one address, Google may count them as separate pages.",
    "Add a canonical link with the address you want people to see.",
  );
  // "none" is short for noindex and nofollow.
  const hidden = all('meta[name="robots" i], meta[name="googlebot" i]').some(
    (x) => /\b(noindex|none)\b/i.test(x.getAttribute("content") ?? ""),
  );
  add(
    "SEO",
    "Allowed in search",
    20,
    hidden,
    hidden ? "Hidden from search" : "Yes",
    "The page asks search engines not to show it.",
    "Remove noindex if people should be able to find this page.",
  );
  const schema = all('script[type="application/ld+json" i]').length;
  add(
    "SEO",
    "Business details for Google",
    3,
    !schema,
    schema ? "Found" : "Missing",
    "There are no structured details, such as opening hours or prices, that Google can show.",
    "Add structured data that fits the business.",
  );

  // Mobile
  const viewport = meta('meta[name="viewport" i]');
  add(
    "Mobile experience",
    "Fits phones",
    35,
    !/width\s*=\s*device-width/i.test(viewport),
    viewport || "Missing",
    "The page is not set to fit phone screens, so the text will look tiny.",
    'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
  );
  // People need to be able to zoom to twice the size (WCAG 1.4.4).
  const largest = /maximum-scale\s*=\s*([\d.]+)/i.exec(viewport)?.[1];
  const noZoom =
    /user-scalable\s*=\s*(no|0)/i.test(viewport) || Number(largest ?? 5) < 2;
  add(
    "Mobile experience",
    "Zoom allowed",
    15,
    noZoom,
    noZoom ? "Blocked" : "Yes",
    "Visitors cannot zoom in to read small text.",
    "Remove maximum-scale and user-scalable from the viewport tag.",
  );

  // Performance
  const blocking = all("head script[src]").filter(
    (x) =>
      !x.hasAttribute("async") &&
      !x.hasAttribute("defer") &&
      // Current browsers skip nomodule scripts.
      !x.hasAttribute("nomodule") &&
      x.getAttribute("type") !== "module",
  );
  add(
    "Performance",
    "Scripts that hold the page",
    Math.min(20, 8 + blocking.length * 2),
    blocking,
    blocking.length ? plural(blocking.length, "script") : "None",
    "Some scripts load before the page can show, so visitors look at a blank screen for longer.",
    "Add defer to these scripts.",
  );
  const noSize = images.filter(
    (x) =>
      !(x.getAttribute("width") && x.getAttribute("height")) &&
      !/aspect-ratio|height\s*:/i.test(x.getAttribute("style") ?? ""),
  );
  add(
    "Performance",
    "Image sizes",
    8,
    noSize,
    images.length
      ? `${noSize.length} of ${plural(images.length, "image")} without a size`
      : "No images",
    "Images without a set size make the page jump while it loads.",
    "Add width and height to each image.",
  );
  const lazy = images.filter((x) => x.getAttribute("loading") === "lazy");
  add(
    "Performance",
    "Images that wait",
    8,
    images.length > 5 && !lazy.length,
    images.length ? `${lazy.length} of ${images.length} wait` : "No images",
    "Every image loads at once, even the ones far down the page.",
    'Add loading="lazy" to images below the first screen.',
  );
  const kb = Math.round(new TextEncoder().encode(html).length / 1024);
  add(
    "Performance",
    "Page code size",
    8,
    kb > 300,
    `${kb} KB`,
    "The page code is heavy, which is slow on mobile data.",
    "Move large inline styles, scripts and images into their own files.",
  );

  // Technical quality
  const ids = new Map<string, Element[]>();
  all("[id]:not([id=''])").forEach((x) =>
    ids.set(x.id, [...(ids.get(x.id) ?? []), x]),
  );
  const repeated = [...ids.values()].filter((x) => x.length > 1);
  add(
    "Technical quality",
    "Repeated IDs",
    6,
    repeated.map((x) => x[1]),
    repeated.length ? plural(repeated.length, "repeated ID") : "None",
    "Some IDs are used twice, which can break links, labels and scripts.",
    "Give every ID its own name.",
  );
  const http = all(
    'script[src^="http:"], link[rel~="stylesheet"][href^="http:"], img[src^="http:"], iframe[src^="http:"], video[src^="http:"], source[src^="http:"]',
  );
  add(
    "Technical quality",
    "Files loaded without HTTPS",
    12,
    http,
    http.length ? plural(http.length, "file") : "None",
    "Some files load over plain http. Browsers block them on a secure site.",
    "Change their addresses to https.",
  );
  add(
    "Technical quality",
    "Page setup",
    10,
    !/^\s*(<!--[\s\S]*?-->\s*)*<!doctype html/i.test(html) ||
      !/<meta[^>]+charset/i.test(html.slice(0, 4000)),
    /<!doctype html/i.test(html)
      ? /<meta[^>]+charset/i.test(html.slice(0, 4000))
        ? "Complete"
        : "No text encoding"
      : "No doctype",
    "The page is missing its first setup lines, so some browsers may show it wrongly.",
    'Start with <!doctype html> and add <meta charset="utf-8">.',
  );
  const dead = all("a").filter((x) =>
    ["", "#", "javascript:void(0)", "javascript:;"].includes(
      (x.getAttribute("href") ?? "#").trim(),
    ),
  );
  const deadLinks = dead.filter(
    (x) => x.hasAttribute("href") && !x.getAttribute("role"),
  );
  add(
    "Technical quality",
    "Links that go nowhere",
    6,
    deadLinks,
    deadLinks.length ? plural(deadLinks.length, "link") : "None",
    "Some links do not open anything.",
    "Give each link a real address, or make it a button.",
  );

  // Security
  const plainForms = all('form[action^="http:"]');
  add(
    "Security headers",
    "Safe forms",
    50,
    plainForms,
    plainForms.length ? plural(plainForms.length, "unsafe form") : "Yes",
    "A form sends what people type without encryption.",
    "Send the form to an https address.",
  );
  const outside = all("script[src]").filter((x) =>
    /^(https?:)?\/\//.test(x.getAttribute("src") ?? ""),
  );
  const unchecked = outside.filter((x) => !x.hasAttribute("integrity"));
  add(
    "Security headers",
    "Scripts from other sites",
    10,
    unchecked.length > 5,
    plural(unchecked.length, "script"),
    "The page runs many scripts from other companies. Each one can read the page.",
    "Remove the ones you do not use.",
  );

  const breakdown = Object.keys(weights).map((category) => ({
    category: names[category] ?? category,
    weight: weights[category],
    score: Math.max(
      0,
      100 -
        checks
          .filter((x) => x.category === category && !x.passed)
          .reduce((sum, x) => sum + x.points, 0),
    ),
  }));
  checks.forEach((x) => (x.category = names[x.category] ?? x.category));
  return {
    title: title || h1[0]?.textContent?.trim() || "Untitled page",
    total: Math.round(
      breakdown.reduce((sum, x) => sum + x.score * x.weight, 0) / 100,
    ),
    breakdown: breakdown.map(({ category, score }) => ({ category, score })),
    checks: checks.sort(
      (a, b) => Number(a.passed) - Number(b.passed) || b.points - a.points,
    ),
  };
}

/** True when the text has HTML tags and some content. */
export function looksLikeHtml(text: string) {
  return /<(html|head|body|div|main|section|p|h1|a|img)\b/i.test(text);
}
