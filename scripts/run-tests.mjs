import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('.test-dist');
fs.rmSync(distDir, { recursive: true, force: true });

const tscBin = path.resolve('node_modules', 'typescript', 'bin', 'tsc');
const tsc = spawnSync(
  process.execPath,
  [tscBin, '-p', 'tsconfig.tests.json'],
  { stdio: 'inherit' }
);
if (tsc.error) {
  console.error(tsc.error);
  process.exit(1);
}
if (tsc.status !== 0) {
  process.exit(tsc.status ?? 1);
}

// Mark .test-dist as CommonJS so Node 22 loads compiled modules cleanly from ESM test files.
fs.writeFileSync(
  path.join(distDir, 'package.json'),
  JSON.stringify({ type: 'commonjs' }, null, 2)
);

const testRun = spawnSync(
  process.execPath,
  ['--test', 'tests/domain.test.mjs'],
  { stdio: 'inherit' }
);

fs.rmSync(distDir, { recursive: true, force: true });
process.exit(testRun.status ?? 1);
