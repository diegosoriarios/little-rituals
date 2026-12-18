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
  '.well-known/assetlinks.json',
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

if (!failed) {
  try {
    const appConfig = JSON.parse(readFileSync(resolve(ROOT, 'app.json'), 'utf8'));
    const expectedPackage = appConfig.expo?.android?.package;
    const assetLinks = JSON.parse(
      readFileSync(resolve(DIST, '.well-known/assetlinks.json'), 'utf8'),
    );
    const fingerprintPattern = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
    const matchingTarget = Array.isArray(assetLinks)
      ? assetLinks.find(
          (entry) =>
            entry?.target?.namespace === 'android_app' &&
            entry?.target?.package_name === expectedPackage &&
            Array.isArray(entry?.relation) &&
            entry.relation.includes('delegate_permission/common.handle_all_urls'),
        )
      : null;

    if (!matchingTarget) {
      console.error(
        'dist/.well-known/assetlinks.json is missing a matching Android App Links target.',
      );
      failed = true;
    } else if (
      !Array.isArray(matchingTarget.target.sha256_cert_fingerprints) ||
      matchingTarget.target.sha256_cert_fingerprints.length === 0 ||
      !matchingTarget.target.sha256_cert_fingerprints.every(
        (fingerprint) => typeof fingerprint === 'string' && fingerprintPattern.test(fingerprint),
      )
    ) {
      console.error(
        'dist/.well-known/assetlinks.json must contain at least one valid SHA-256 fingerprint.',
      );
      failed = true;
    }
  } catch (error) {
    console.error(`Could not validate dist/.well-known/assetlinks.json: ${error.message}`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

console.log(
  'Web build verified: PWA manifest, icons, service worker, _redirects, and Android App Links are present.',
);
