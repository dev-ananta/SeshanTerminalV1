// node-pty's prebuilt macOS `spawn-helper` is published without its execute
// bit, which makes every shell fail with "posix_spawnp failed". Restore it.
'use strict';
const fs = require('fs');
const path = require('path');

let root;
try {
  root = path.dirname(require.resolve('node-pty/package.json'));
} catch {
  process.exit(0);
}

for (const dir of ['prebuilds/darwin-arm64', 'prebuilds/darwin-x64', 'build/Release']) {
  const helper = path.join(root, dir, 'spawn-helper');
  if (fs.existsSync(helper)) {
    fs.chmodSync(helper, 0o755);
    console.log(`made executable: ${path.relative(process.cwd(), helper)}`);
  }
}
