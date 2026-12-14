#!/usr/bin/env node
// Size of the polyfill web resource, raw / gzip / brotli (issue #18).
//   node scripts/size.mjs            (needs a prior `npm run build` or `npm run check`)
//   node scripts/size.mjs --json     (machine-readable)
//
// Rows: the built web resource, its parts (emscripten glue, embedded wasm),
// and alternative encodings of the same wasm, to weigh the current one:
//   - "binary string": current single-file build, wasm bytes as a JS string
//     literal decoded by binaryDecode() (needs UTF-8 decoding, DYN-004);
//   - "base64": what an older SINGLE_FILE build or a text web resource would carry;
//   - "bare wasm": the .wasm file itself, which Dynamics cannot serve
//     (no wasm web resource type), as the lower bound.
// Compression levels: gzip 6 (IIS and most servers by default), gzip 9, brotli 11.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const asJson = process.argv.includes('--json');
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'solution', 'solution.config.json'), 'utf8'));
const polyfillWr = config.webResources.find((wr) => wr.build === 'polyfill');
const builtPath = path.join(ROOT, 'build', 'webresources', ...polyfillWr.name.split('/'));
const gluePath = path.join(ROOT, 'vendor', 'xslt_polyfill', 'dist', 'xslt-wasm.js');

if (!fs.existsSync(builtPath)) {
  console.error(`${path.relative(ROOT, builtPath)} is missing: run \`npm run check\` first.`);
  process.exit(2);
}

// The glue embeds the wasm as binaryDecode('<literal>'). Fails loudly if an
// upstream bump changes that format: the rows below would be meaningless.
function extractWasm(glue) {
  const marker = "binaryDecode('";
  const start = glue.indexOf(marker);
  if (start === -1 || glue.indexOf(marker, start + 1) !== -1) {
    throw new Error(`${path.relative(ROOT, gluePath)}: expected exactly one ${marker}...') literal (emscripten format changed?)`);
  }
  let end = start + marker.length;
  while (end < glue.length && glue[end] !== "'") end += glue[end] === '\\' ? 2 : 1;
  if (end >= glue.length) throw new Error('unterminated binaryDecode literal');
  const literal = glue.slice(start + marker.length - 1, end + 1);
  const decoded = (0, eval)(literal); // a plain string literal from the vendored glue
  // Same mapping as emscripten's binaryDecode(): ~c >> 8 & c.
  const wasm = Buffer.alloc(decoded.length);
  for (let i = 0; i < decoded.length; i++) {
    const code = decoded.charCodeAt(i);
    wasm[i] = ~code >> 8 & code;
  }
  if (wasm.readUInt32BE(0) !== 0x0061736d) throw new Error('decoded literal is not a wasm module (no \\0asm magic)');
  return { literal, wasm, glueOnly: glue.slice(0, start) + glue.slice(end + 2) };
}

const sizes = (buffer) => ({
  raw: buffer.length,
  gzip6: zlib.gzipSync(buffer, { level: 6 }).length,
  gzip9: zlib.gzipSync(buffer, { level: 9 }).length,
  br11: zlib.brotliCompressSync(buffer, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length
});

const glue = fs.readFileSync(gluePath, 'utf8');
const { literal, wasm, glueOnly } = extractWasm(glue);
const rows = [
  { name: `${polyfillWr.name} (built, served)`, ...sizes(fs.readFileSync(builtPath)) },
  { name: 'glue without the wasm (vendor, unminified)', ...sizes(Buffer.from(glueOnly, 'utf8')) },
  { name: 'wasm as binary string (current, UTF-8)', ...sizes(Buffer.from(literal, 'utf8')) },
  { name: 'wasm as base64 (alternative)', ...sizes(Buffer.from(wasm.toString('base64'), 'latin1')) },
  { name: 'bare wasm (lower bound, not servable)', ...sizes(wasm) }
];

if (asJson) {
  console.log(JSON.stringify({ polyfill: polyfillWr.name, rows }, null, 2));
} else {
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  const header = ['', 'raw', 'gzip 6', 'gzip 9', 'brotli 11'];
  const table = [header, ...rows.map((row) => [row.name, kb(row.raw), kb(row.gzip6), kb(row.gzip9), kb(row.br11)])];
  const widths = header.map((_, col) => Math.max(...table.map((line) => line[col].length)));
  for (const line of table) {
    console.log(line.map((cell, col) => (col === 0 ? cell.padEnd(widths[col]) : cell.padStart(widths[col]))).join('  '));
  }
  const current = rows[2];
  const bare = rows[4];
  const overhead = (key) => `${(((current[key] - bare[key]) / bare[key]) * 100).toFixed(1)} %`;
  console.log(`binary string vs bare wasm: +${overhead('raw')} raw, +${overhead('gzip6')} gzip 6, +${overhead('br11')} brotli 11`);
}
