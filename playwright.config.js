const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', headless: true, acceptDownloads: true },
  webServer: [
    { command: 'node tests/browser/qrTestServer.js', url: 'http://127.0.0.1:4173/qr', reuseExistingServer: false, timeout: 15000 },
    // Main app on a disposable in-memory MongoDB (first run may download a mongod binary).
    { command: 'node tests/browser/appTestServer.js', url: 'http://127.0.0.1:4174/healthz', reuseExistingServer: false, timeout: 120000 }
  ],
  reporter: [['list']]
});
