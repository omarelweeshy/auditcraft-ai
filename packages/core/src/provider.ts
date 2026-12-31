import { findingInput, type Evidence, type FindingInput } from "./model";
import { SafeError } from "./security";
export interface ProviderContext {
  evidence: Evidence[];
  pages: { title: string; url: string }[];
  prospect: { businessName: string; industry: string; notes: string };
  services: string[];
}
export interface ExplanationProvider {
  name: string;
  generate(context: ProviderContext): Promise<unknown[]>;
}
// What each check means and how to fix it, in plain words. Checks without an entry use the fallback.
const advice: Record<string, [problem: string, fix: string]> = {
  "Images must have alternative text": [
    "An image has no text description.",
    "Add a short description to every image.",
  ],
  "<html> element must have a lang attribute": [
    "The page does not say which language it is in.",
    "Add the language to the page.",
  ],
  "Heading levels should only increase by one": [
    "The headings skip a level.",
    "Put the headings in order, without gaps.",
  ],
  "Heading order": [
    "The headings skip a level.",
    "Put the headings in order, without gaps.",
  ],
  "Zooming and scaling must not be disabled": [
    "Visitors cannot zoom in on a phone.",
    "Remove the setting that blocks zoom.",
  ],
  "Zoom restrictions": [
    "Visitors cannot zoom in on a phone.",
    "Remove the setting that blocks zoom.",
  ],
  "All page content should be contained by landmarks": [
    "Some content sits outside the main parts of the page.",
    "Move it into the header, the main area or the footer.",
  ],
  "Page title": ["The page has no title.", "Write a short, clear title."],
  "Meta description": [
    "The page has no description for search results.",
    "Write one or two sentences that describe the page.",
  ],
  "Canonical URL": [
    "The page does not name its main address.",
    "Add a canonical link to the page.",
  ],
  "Main heading": [
    "The page does not have one clear main heading.",
    "Use one main heading that says what the page is about.",
  ],
  "Open Graph metadata": [
    "Shared links have no title or picture of their own.",
    "Add a title, a description and an image for sharing.",
  ],
  "Structured data": [
    "Search engines get no extra details about the business.",
    "Add structured data for the business.",
  ],
  "Horizontal mobile overflow": [
    "On a phone, the page is wider than the screen.",
    "Make every section fit the width of the screen.",
  ],
  "Small interactive targets": [
    "Some buttons and links are too small to tap.",
    "Make them bigger and leave space between them.",
  ],
};
const relevance: Record<Evidence["category"], string> = {
  Performance: "People leave pages that load slowly.",
  Accessibility:
    "People who use a screen reader, a keyboard or zoom may get stuck here.",
  SEO: "Search engines use this to understand and show the page.",
  "Mobile experience": "This makes the page hard to use on a phone.",
  "Technical quality": "Broken parts make the site harder to use.",
  "Security headers":
    "These settings help browsers protect visitors. A missing one does not mean the site was hacked.",
};
export function explain(e: Evidence, order = 0): FindingInput {
  const [problem, fix] = advice[e.check] ?? [
    e.category === "Security headers"
      ? `The ${e.check} setting is missing.`
      : `We found: ${e.observed}. Expected: ${e.expected}.`,
    e.category === "Security headers"
      ? "Ask your developer or hosting company to add it."
      : "Fix this, then run the check again.",
  ];
  return {
    title: e.check,
    category: e.category,
    severity: e.severity,
    confidence: e.confidence,
    explanation: problem,
    businessRelevance: relevance[e.category],
    recommendation: fix,
    effort: "Needs scoping",
    evidenceIds: [e.id],
    assumptions: ["The effort depends on how the website was built."],
    aiGenerated: true,
    reviewerNotes: "",
    order,
  };
}
export class MockProvider implements ExplanationProvider {
  name = "Deterministic template provider";
  async generate(c: ProviderContext) {
    return c.evidence.filter((e) => !e.passed).map(explain);
  }
}
export function validateGenerated(
  raw: unknown,
  evidence: Evidence[],
): FindingInput {
  const f = findingInput.parse(raw);
  const refs = f.evidenceIds.map((id) => evidence.find((e) => e.id === id));
  if (refs.some((e) => !e) || !refs.length)
    throw new SafeError("UNSUPPORTED_EVIDENCE");
  // Fail closed: only exact check-specific templates accepted. External free-form AI is not yet supported.
  const expected = explain(refs[0]!, f.order);
  if (
    f.evidenceIds.length !== 1 ||
    JSON.stringify({ ...f, order: 0 }) !==
      JSON.stringify({ ...expected, order: 0 })
  )
    throw new SafeError("UNSUPPORTED_CLAIM");
  return f;
}
/** Promises that a website check cannot prove. */
export const unsupportedClaim = (text: string) =>
  /guarantee|certifi|legally compliant|will (increase|improve|boost)|revenue (increase|growth)|competitor/i.test(
    text,
  );
/** The numbers in a text: "1,800", "٨" and "0.10" are read as 1800, 8 and 0.1. */
function numbers(text: string) {
  const plain = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  return [...plain.matchAll(/\b(\d+(?:\.\d+)?)(%?)/g)].map(
    ([, n, percent]) => Number(n) + percent,
  );
}
export function validateReviewed(f: FindingInput, evidence: Evidence[]) {
  if (f.evidenceIds.some((id) => !evidence.some((e) => e.id === id)))
    throw new SafeError("UNSUPPORTED_EVIDENCE");
  const text = [
    f.title,
    f.explanation,
    f.businessRelevance,
    f.recommendation,
  ].join(" ");
  if (unsupportedClaim(text)) throw new SafeError("UNSUPPORTED_CLAIM");
  const measured = numbers(
    evidence
      .filter((e) => f.evidenceIds.includes(e.id))
      .map((e) => `${e.check} ${e.observed} ${e.expected}`)
      .join(" "),
  );
  // "50" may quote a measured "50%", but not the other way round.
  const known = new Set([
    ...measured,
    ...measured.map((n) => n.replace("%", "")),
  ]);
  const invented = numbers(text).find((n) => !known.has(n));
  if (invented)
    throw new SafeError(
      "UNSUPPORTED_NUMBER",
      `The evidence for this finding does not mention ${invented}.`,
    );
}
