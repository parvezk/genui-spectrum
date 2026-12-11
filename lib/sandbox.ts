import { IMAGE_HOST } from "./prompts";

/**
 * Host-side hardening for model-written HTML.
 *
 * The document is only ever shown through <iframe sandbox srcdoc>, which gives
 * it an opaque origin: no cookies, no storage, no parent DOM access. A
 * Content-Security-Policy is prepended that denies every network fetch except
 * images from the one host the data's logos and headshots come from.
 */
export const SANDBOX_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  `img-src data: blob: ${IMAGE_HOST}`,
  "media-src data: blob:",
  "font-src data:",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

export function withCsp(document: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`;
  const head = /<head[^>]*>/i.exec(document);
  if (head) {
    const at = head.index + head[0].length;
    return document.slice(0, at) + meta + document.slice(at);
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(document);
  if (doctype) {
    return doctype[0] + meta + document.slice(doctype[0].length);
  }
  return meta + document;
}
