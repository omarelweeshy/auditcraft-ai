import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("demo/out");
const server = process.env.DEMO_URL
  ? null
  : createServer(async (req, res) => {
      try {
        const url = new URL(req.url ?? "/", "http://localhost");
        const file = path.resolve(
          root,
          "." +
            decodeURIComponent(
              url.pathname === "/"
                ? "/index.html"
                : url.pathname === "/check"
                  ? "/check.html"
                  : url.pathname,
            ),
        );
        if (!file.startsWith(root + path.sep)) {
          res.writeHead(404).end();
          return;
        }
        const data = await readFile(file);
        const types: Record<string, string> = {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".png": "image/png",
          ".pdf": "application/pdf",
        };
        res
          .writeHead(200, {
            "Content-Type":
              types[path.extname(file)] ?? "application/octet-stream",
          })
          .end(data);
      } catch {
        res.writeHead(404).end();
      }
    });
if (server)
  await new Promise<void>((resolve) =>
    server.listen(3201, "127.0.0.1", resolve),
  );
const url = process.env.DEMO_URL ?? "http://127.0.0.1:3201";
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const checks: string[] = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Review the findings" }).waitFor();
  await page.getByRole("tab", { name: "Findings" }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await page
      .getByRole("tab", { name: "Evidence" })
      .getAttribute("aria-selected"),
    "true",
  );
  await page.keyboard.press("Home");
  assert.equal(
    await page
      .getByRole("tab", { name: "Findings" })
      .getAttribute("aria-selected"),
    "true",
  );
  assert(
    await page.getByRole("button", { name: "Download findings" }).isDisabled(),
  );
  await page
    .getByRole("textbox", { name: "Recommendation for", exact: false })
    .first()
    .fill(
      "Replace the decorative image with an accessible equivalent, then verify the result.",
    );
  await page
    .getByRole("button", { name: "Approve finding", exact: true })
    .first()
    .click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download findings" }).click();
  const download = await downloadPromise;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  assert.equal(exported.findings.length, 1);
  assert.match(exported.findings[0].recommendation, /accessible equivalent/);
  checks.push("edit, approve, and export only approved findings");
  await page
    .getByRole("button", { name: "Reject", exact: true })
    .nth(1)
    .click();
  await page.getByRole("button", { name: "See evidence" }).first().click();
  assert.equal(await page.locator("article.evidence").count(), 1);
  await page.getByRole("button", { name: "Show all evidence" }).click();
  const total = await page.locator("article.evidence").count();
  await page.getByRole("combobox").selectOption("Issues");
  const issues = await page.locator("article.evidence").count();
  assert(issues > 0 && issues < total);
  await page.getByRole("combobox").selectOption("Passed");
  assert.equal(
    (await page.locator("article.evidence").count()) + issues,
    total,
  );
  checks.push("reject, evidence links, and passed/issue filters");
  await page.getByRole("tab", { name: "Screenshots" }).click();
  await page
    .locator("img")
    .evaluateAll((images) =>
      Promise.all(images.map((img) => (img as HTMLImageElement).decode())),
    );
  assert(
    await page
      .locator("img")
      .evaluateAll((images) =>
        images.every((img) => (img as HTMLImageElement).naturalWidth > 0),
      ),
  );
  await page.getByRole("tab", { name: "Sample proposal" }).click();
  const pdf = await page.request.get(url + "/sample-proposal.pdf");
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 4).toString(), "%PDF");
  checks.push("original captures and real PDF download");
  await page.getByRole("tab", { name: "Findings" }).click();
  await page.getByRole("button", { name: "Reset review" }).click();
  assert(
    await page.getByRole("button", { name: "Download findings" }).isDisabled(),
  );
  await mkdir("output/screenshots", { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "output/screenshots/public-demo-desktop.png",
    fullPage: true,
  });
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of [
      "Findings",
      "Evidence",
      "Screenshots",
      "Sample proposal",
    ]) {
      await page.getByRole("tab", { name: tab }).click();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${width} ${tab}: overflow`,
      );
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      assert.equal(
        axe.violations.length,
        0,
        JSON.stringify(
          axe.violations.map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target),
          })),
        ),
      );
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Findings" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "output/screenshots/public-demo-mobile.png",
    fullPage: true,
  });
  checks.push(
    "reset, responsive layout and WCAG A/AA checks across four tabs at three widths",
  );
  // Check your page: real rules, run in the browser on pasted code.
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.postData() || !request.url().startsWith(url))
      sent.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("link", { name: "Check your page" }).first().click();
  await page.getByRole("heading", { name: "Check your page" }).waitFor();
  const code = page.getByRole("textbox", { name: "Page code", exact: true });
  const run = page.getByRole("button", { name: "Check it" });
  assert(await run.isDisabled());
  await code.fill("just some words");
  await run.click();
  await page.getByText("This does not look like page code").waitFor();
  const goodPage = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Nile Lamps, handmade brass lamps in Cairo</title>
<meta name="description" content="Handmade brass and glass lamps from our workshop in Cairo. See prices and order online.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:title" content="Nile Lamps"><meta property="og:image" content="https://example.com/a.jpg">
<link rel="canonical" href="https://example.com/">
<script type="application/ld+json">{}</script></head>
<body><main><h1>Nile Lamps</h1><h2>New</h2>
<img src="/a.jpg" alt="Brass lamp" width="10" height="10">
<label>Email<input type="email"></label><button>Send</button></main></body></html>`;
  await code.fill(goodPage);
  await run.click();
  await page.getByRole("heading", { name: "Nothing to fix" }).waitFor();
  await page.getByLabel("Score 100 of 100").waitFor();
  // One change at a time, so each rule is proved to fail on its own.
  const breaks: [string, string, string][] = [
    ["Page language", ' lang="en"', ""],
    ["Image descriptions", ' alt="Brass lamp"', ""],
    ["Form labels", "<label>Email", "<label></label>Email"],
    ["Buttons and links with names", ">Send<", "><"],
    ["Heading order", "<h2>New</h2>", "<h3>New</h3>"],
    ["Main area", "<main>", "<div>"],
    ["Page title", "Nile Lamps, handmade brass lamps in Cairo", "Home"],
    ["Description for Google", 'name="description"', 'name="x"'],
    ["Main heading", "<h1>Nile Lamps</h1>", "<h1>A</h1><h1>B</h1>"],
    ["Share preview", "og:image", "og:x"],
    ["Main address", "canonical", "x"],
    [
      "Allowed in search",
      "</head>",
      '<meta name="robots" content="noindex"></head>',
    ],
    ["Business details for Google", "application/ld+json", "text/plain"],
    ["Fits phones", "width=device-width, ", ""],
    ["Zoom allowed", "initial-scale=1", "initial-scale=1, user-scalable=no"],
    [
      "Scripts that hold the page",
      "</head>",
      '<script src="/a.js"></script></head>',
    ],
    ["Image sizes", ' width="10" height="10"', ""],
    [
      "Images that wait",
      "</main>",
      '<img src="/b.jpg" alt="" width="1" height="1">'.repeat(6) + "</main>",
    ],
    ["Page code size", "</main>", `<!--${"x".repeat(320 * 1024)}--></main>`],
    ["Repeated IDs", "<h2>New</h2>", '<h2 id="a">New</h2><p id="a">x</p>'],
    [
      "Files loaded without HTTPS",
      'src="/a.jpg"',
      'src="http://example.com/a.jpg"',
    ],
    ["Page setup", "<!doctype html>", ""],
    ["Links that go nowhere", "</main>", '<a href="#">Shop</a></main>'],
    [
      "Safe forms",
      "</main>",
      '<form action="http://example.com"></form></main>',
    ],
    [
      "Scripts from other sites",
      "</main>",
      '<script src="https://example.com/a.js"></script>'.repeat(6) + "</main>",
    ],
    [
      "Arabic direction",
      "<h2>New</h2>",
      `<h2>${"مصابيح يدوية من القاهرة ".repeat(20)}</h2>`,
    ],
  ];
  for (const [title, from, to] of breaks) {
    const broken =
      from === "<label>Email"
        ? goodPage.replace(
            '<label>Email<input type="email"></label>',
            '<input type="email" placeholder="Email">',
          )
        : from === "<main>"
          ? goodPage.replace("<main>", "<div>").replace("</main>", "</div>")
          : goodPage.replace(from, to);
    assert.notEqual(broken, goodPage, title);
    await code.fill(broken);
    await run.click();
    await page.getByRole("heading", { name: "1 thing to fix" }).waitFor();
    assert.equal(await page.locator(".finding h3").innerText(), title);
  }
  checks.push(
    `page checker: a clean page scores 100 and ${breaks.length} rules each fail on their own`,
  );
  const pixel = `<noscript><img height="1" width="1" src="http://www.facebook.com/tr?id=1"></noscript>`;
  const stillGood: [string, string, string][] = [
    [
      "a tracking picture for browsers without scripts",
      "</head>",
      pixel + "</head>",
    ],
    ["the same in the page", "</main>", pixel + "</main>"],
    [
      "noscript written by a script",
      "</main>",
      "<script>var a='<noscript>'</script></main>",
    ],
    [
      "an icon link with a label",
      "</main>",
      '<a href="/ig"><svg aria-label="Instagram"></svg></a></main>',
    ],
    ["a decorative picture", ' alt="Brass lamp"', ' role="presentation"'],
    [
      "a hidden field",
      "</main>",
      '<div hidden><input type="text"></div></main>',
    ],
    [
      "zoom up to five times",
      "initial-scale=1",
      "initial-scale=1, maximum-scale=5",
    ],
    [
      "a script for old browsers",
      "</head>",
      '<script src="/old.js" nomodule></script></head>',
    ],
    [
      "robots that allow everything",
      "</head>",
      '<meta name="robots" content="index, max-image-preview:large"></head>',
    ],
    ["empty IDs", "<h2>New</h2>", '<h2 id="">New</h2><p id="">x</p>'],
    [
      "Arabic inside a right to left block",
      "<h2>New</h2>",
      `<div dir="RTL"><h2>${"مصابيح يدوية من القاهرة ".repeat(20)}</h2></div>`,
    ],
  ];
  for (const [name, from, to] of stillGood) {
    const changed = goodPage.replace(from, to);
    assert.notEqual(changed, goodPage, name);
    await code.fill(changed);
    await run.click();
    await page.getByText("This page passed every check.").waitFor();
    assert.equal(await page.locator(".finding").count(), 0, name);
  }
  const alsoBad: [string, string, string][] = [
    [
      "Allowed in search",
      "</head>",
      '<meta name="googlebot" content="none"></head>',
    ],
    ["Zoom allowed", "initial-scale=1", "initial-scale=1, maximum-scale=1.5"],
    [
      "Scripts that hold the page",
      "</head>",
      pixel + '<script src="/a.js"></script></head>',
    ],
  ];
  for (const [title, from, to] of alsoBad) {
    await code.fill(goodPage.replace(from, to));
    await run.click();
    await page.getByRole("heading", { name: "1 thing to fix" }).waitFor();
    assert.equal(await page.locator(".finding h3").innerText(), title);
  }
  checks.push(
    `page checker: ${stillGood.length} harmless pages raise no false alarm`,
  );
  const hostile = `<html lang="en"><body><h1>x</h1><img src="x" onerror="window.hacked=1"><script>window.hacked=1</script></body></html>`;
  await code.fill(hostile);
  await run.click();
  await page.locator(".finding").first().waitFor();
  assert.equal(await page.evaluate(() => "hacked" in window), false);
  await page.locator('input[type="file"]').setInputFiles({
    name: "page.html",
    mimeType: "text/html",
    buffer: Buffer.from(goodPage),
  });
  await page.getByRole("heading", { name: "Nothing to fix" }).waitFor();
  checks.push("page checker: pasted scripts never run, files open");
  await page.getByRole("button", { name: "Try a sample" }).click();
  await page.getByRole("heading", { name: "things to fix" }).waitFor();
  const found = await page.locator(".finding").count();
  await page.getByRole("checkbox").first().uncheck();
  await page.getByRole("textbox", { name: "Client" }).fill("Nile Lamps");
  await page.getByRole("textbox", { name: "Price" }).fill("9,000 EGP");
  await page
    .getByRole("textbox", { name: "Fix for" })
    .nth(1)
    .fill("My own fix.");
  await page.emulateMedia({ media: "print" });
  const print = await page.locator(".print").innerText();
  assert.equal(await page.locator(".print section").count(), found - 1);
  assert.match(print, /Website review: Nile Lamps/);
  assert.match(print, /My own fix\./);
  assert.match(print, /9,000 EGP/);
  assert.equal(await page.locator(".sidebar").isVisible(), false);
  await page.emulateMedia({ media: "screen" });
  assert.deepEqual(sent, []);
  checks.push(
    "page checker: proposal prints the chosen fixes, nothing is sent",
  );
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `${width} checker: overflow`,
    );
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    assert.deepEqual(
      axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      [],
    );
  }
  checks.push("page checker: WCAG A/AA and layout at three widths");
  for (const resource of [
    "/.env",
    "/api/session",
    "/api/login",
    "/data/artifacts",
    "/.git/config",
  ]) {
    assert.equal(
      (await page.request.get(url + resource)).status(),
      404,
      resource,
    );
  }
  assert.deepEqual(errors, []);
  checks.push("private paths absent and no browser errors");
  await writeFile(
    "output/public-demo-results.json",
    JSON.stringify(
      { url, checks, passed: true, timestamp: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ url, checks, passed: true }, null, 2));
} finally {
  await browser.close();
  server?.closeAllConnections();
  server?.close();
}
