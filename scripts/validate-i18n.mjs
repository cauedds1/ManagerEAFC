#!/usr/bin/env node
/**
 * validate-i18n.mjs
 * Verifies that every Record<Lang, ...> section in i18n.ts has identical
 * top-level keys across all supported languages (pt, en, de, es).
 * Exits with code 1 if any mismatch is found.
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dir = dirname(fileURLToPath(import.meta.url));
const i18nPath = resolve(__dir, '../artifacts/fc-career-manager/src/lib/i18n.ts');
const LANGS = ['pt', 'en', 'de', 'es'];

const src = readFileSync(i18nPath, 'utf8');

function extractTopLevelBlock(src, startIdx) {
  let depth = 0, i = startIdx;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(startIdx + 1, i); }
  }
  return '';
}

/** Returns null if the lang key is absent.
 *  Returns '' if present but value is not an object (e.g. string[]).
 *  Returns the inner block string if value is an object. */
function extractLangBlock(body, lang) {
  // Match "  pt: {" or "  pt: ["
  const pattern = new RegExp(`(?:^|\\n)\\s{2}${lang}:\\s*([{\\[])`, 'm');
  const m = pattern.exec(body);
  if (!m) return null;                     // lang key absent
  const opener = m[1];
  if (opener === '[') return '';           // array value — presence only, no key comparison
  const openBrace = body.indexOf('{', m.index + m[0].length - 1);
  return extractTopLevelBlock(body, openBrace);
}

function extractTopLevelKeys(block) {
  const keys = new Set();
  for (const m of block.matchAll(/^\s{4}(\w+):/gm)) keys.add(m[1]);
  return keys;
}

// Find all exported Record<Lang, ...> consts
const exportPattern = /export const (\w+):\s*Record<Lang[^>]*>/g;
let errors = 0;
let checked = 0;

for (const expMatch of src.matchAll(exportPattern)) {
  const name = expMatch[1];
  const defStart = src.indexOf('=', expMatch.index + expMatch[0].length);
  const openBrace = src.indexOf('{', defStart);
  if (openBrace === -1) continue;
  const body = extractTopLevelBlock(src, openBrace);

  const langBlocks = {};
  let hasArrayValue = false;
  for (const lang of LANGS) {
    const block = extractLangBlock(body, lang);
    if (block === null) {
      console.error(`❌  ${name}: missing "${lang}" entry entirely`);
      errors++;
    } else if (block === '') {
      hasArrayValue = true; // string[] — just check presence, no key comparison
    } else {
      langBlocks[lang] = extractTopLevelKeys(block);
    }
  }

  checked++;
  if (hasArrayValue) continue; // array-valued Record — presence already verified above

  const ptKeys = langBlocks['pt'];
  if (!ptKeys) continue;

  for (const lang of LANGS.slice(1)) {
    const lKeys = langBlocks[lang];
    if (!lKeys) continue;
    const missing = [...ptKeys].filter(k => !lKeys.has(k));
    const extra = [...lKeys].filter(k => !ptKeys.has(k));
    if (missing.length || extra.length) {
      errors++;
      if (missing.length) console.error(`❌  ${name}[${lang}] missing keys: ${missing.join(', ')}`);
      if (extra.length)   console.error(`⚠️   ${name}[${lang}] extra keys (not in pt): ${extra.join(', ')}`);
    }
  }
}

if (errors === 0) {
  console.log(`✅  All ${checked} i18n Record<Lang,...> sections are consistent across pt/en/de/es.`);
  process.exit(0);
} else {
  console.error(`\n🔴  ${errors} i18n issue(s) found. Fix them before deploying.`);
  process.exit(1);
}
