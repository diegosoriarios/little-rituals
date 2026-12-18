#!/usr/bin/env node
// Verifies the exported web build contains the PWA assets and Cloudflare Pages files.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');

const requiredFiles = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  '_redirects',
  'favicon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

let failed = false;

for (const relativePath of requiredFiles) {
  const fullPath = resolve(DIST, relativePath);

  if (!existsSync(fullPath) || statSync(fullPath).size === 0) {
    console.error(`Missing or empty web build file: dist/${relativePath}`);
    failed = true;
  }
}

if (!failed) {
  const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');

  for (const needle of ['manifest.webmanifest', 'apple-touch-icon.png', 'serviceWorker']) {
    if (!html.includes(needle)) {
      console.error(`dist/index.html is missing expected PWA reference: ${needle}`);
      failed = true;
    }
  }
}

if (failed) {
  process.exit(1);
}

console.log('Web build verified: PWA manifest, icons, service worker, and _redirects are present.');
