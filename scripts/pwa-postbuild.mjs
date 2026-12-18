#!/usr/bin/env node
// Injects PWA/iOS home-screen metadata and service worker registration into
// the exported single-page web build (Expo's single output uses a stock HTML shell).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_PATH = resolve(ROOT, 'dist/index.html');

if (!existsSync(INDEX_PATH)) {
  console.error('dist/index.html not found. Run `expo export --platform web` first.');
  process.exit(1);
}

let html = readFileSync(INDEX_PATH, 'utf8');

html = html.replace(
  /<meta name="viewport"[^>]*>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
);

const headTags = `
    <meta name="theme-color" content="#FF6E6C" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="Little Rituals" />
    <meta name="description" content="Consent-aware weekly rituals for couples." />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <style>
      html, body, #root { background-color: #FFF8EE; }
      body { overscroll-behavior-y: none; -webkit-tap-highlight-color: transparent; }
    </style>
    <script>
      if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
        window.addEventListener('load', function () {
          var hadController = !!navigator.serviceWorker.controller;
          navigator.serviceWorker.addEventListener('controllerchange', function () {
            if (hadController) {
              window.location.reload();
            }
          });
          navigator.serviceWorker
            .register('/sw.js', { updateViaCache: 'none' })
            .catch(function () {});
        });
      }
    </script>
`;

if (!html.includes('manifest.webmanifest')) {
  // Avoid duplicate theme-color tags if Expo already injected one.
  html = html.replace(/<meta name="theme-color"[^>]*>\s*/g, '');
  html = html.replace('</head>', `${headTags}  </head>`);
  writeFileSync(INDEX_PATH, html, 'utf8');
  console.log('Injected PWA metadata and service worker registration into dist/index.html.');
} else {
  console.log('dist/index.html already contains PWA metadata; skipping injection.');
}
