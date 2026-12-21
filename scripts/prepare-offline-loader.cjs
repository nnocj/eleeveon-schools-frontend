/** Run before next build so the root-scoped loader is present in public. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const release = crypto.randomBytes(12).toString('hex');
const publicDir = path.resolve(__dirname, '..', 'public');
fs.mkdirSync(publicDir, { recursive: true });
const loader = [
  '/* ELEEVEON_OFFLINE_SHELL_STATUS | ELEEVEON_OFFLINE_PROGRESS_V3 | ELEEVEON_OFFLINE_LOADER_V1 */',
  "'use strict';",
  'importScripts("/_next/static/eleeveon-offline-release/' + release + '.js");',
  '',
].join('\n');
const target = path.join(publicDir, 'sw.js');
fs.writeFileSync(target + '.tmp', loader);
fs.renameSync(target + '.tmp', target);
console.log('[eleeveon] Offline loader ' + release);
