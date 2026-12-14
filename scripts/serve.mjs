#!/usr/bin/env node
// Local test server for test/harness (no Dynamics needed).
//   /WebResources/<name>  -> build/webresources/<name>   (run `npm run build` first)
//   /*                    -> test/harness/*
// Usage: node scripts/serve.mjs [port] [--no-compress]   (default 8282)
// Web resources are compressed (br, else gzip) when the browser accepts it,
// like Dynamics online; --no-compress (or BNZ_NO_COMPRESS=1) serves them as
// is, like an on-premises IIS without dynamic compression (issue #18).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const compress = !argv.includes('--no-compress') && !process.env.BNZ_NO_COMPRESS;
const port = Number(argv.find((arg) => /^\d+$/.test(arg)) || process.env.PORT || 8282);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.aspx': 'text/html; charset=utf-8',
  '.js': 'text/javascript', // no charset on purpose: mimics Dynamics (DYN-004)
  '.xml': 'text/xml',
  '.xsl': 'text/xml',
  '.css': 'text/css'
};

function resolve(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  let base = path.join(ROOT, 'test', 'harness');
  let rel = clean;
  let webResource = false;
  if (/^\/webresources\//i.test(clean)) {
    base = path.join(ROOT, 'build', 'webresources');
    rel = clean.replace(/^\/webresources\//i, '/');
    webResource = true;
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(base, rel));
  return file.startsWith(base) ? { file, webResource } : null;
}

// Compressed bodies, keyed by file, encoding and mtime (a rebuild changes it).
const compressedCache = new Map();
function compressedBody(file, encoding) {
  const mtime = fs.statSync(file).mtimeMs;
  const key = `${encoding}:${file}`;
  const hit = compressedCache.get(key);
  if (hit && hit.mtime === mtime) return hit.body;
  const raw = fs.readFileSync(file);
  const body = encoding === 'br' ? zlib.brotliCompressSync(raw) : zlib.gzipSync(raw);
  compressedCache.set(key, { mtime, body });
  return body;
}

function pickEncoding(req) {
  const accepted = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(accepted)) return 'br';
  if (/\bgzip\b/.test(accepted)) return 'gzip';
  return null;
}

http
  .createServer((req, res) => {
    const target = resolve(req.url);
    const file = target && target.file;
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    const headers = {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    };
    const encoding = compress && target.webResource ? pickEncoding(req) : null;
    if (encoding) {
      const body = compressedBody(file, encoding);
      res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': body.length, Vary: 'Accept-Encoding' });
      res.end(body);
      return;
    }
    res.writeHead(200, { ...headers, 'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`harness: http://127.0.0.1:${port}/  (autotest: /?autotest=1, web resources ${compress ? 'compressed' : 'not compressed'})`);
  });
