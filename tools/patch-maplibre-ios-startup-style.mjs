// Gives the iOS MapLibre view an empty inline style at creation, so it does not load the
// default demo style from the network before Planar sets the offline style.
//
// Run from apps/mobile (postinstall and eas-build-post-install). Installs that do not include
// the mobile app, such as the backend Docker image, skip it with a warning. A version or source
// layout the patch does not know only fails the install on CI or EAS Build.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const SUPPORTED_VERSION = '11.5.2';
const strict = Boolean(process.env.CI || process.env.EAS_BUILD);

function warn(message) {
  process.stderr.write(`MapLibre iOS startup style patch skipped: ${message}\n`);
}

function refuse(message) {
  if (!strict) {
    warn(message);
    return;
  }
  process.stderr.write(`MapLibre iOS startup style patch failed: ${message}\n`);
  process.exitCode = 1;
}

async function main() {
  // Resolve from the mobile workspace so hoisted and nested installs both work.
  const require = createRequire(new URL('../apps/mobile/package.json', import.meta.url));
  let packageJsonPath;
  try {
    packageJsonPath = require.resolve('@maplibre/maplibre-react-native/package.json');
  } catch {
    warn('@maplibre/maplibre-react-native is not installed.');
    return;
  }

  const packageRoot = path.dirname(packageJsonPath);
  const { version } = JSON.parse(await readFile(packageJsonPath, 'utf8'));
  if (version !== SUPPORTED_VERSION) {
    refuse(
      `it supports @maplibre/maplibre-react-native ${SUPPORTED_VERSION}, found ${version}. Review the native initializer before updating this patch.`,
    );
    return;
  }

  const nativeFile = path.join(packageRoot, 'ios/components/map-view/MLRNMapView.m');
  const originalInitializer = 'if (self = [super initWithFrame:frame]) {';
  const patchedInitializer =
    'if (self = [super initWithFrame:frame styleJSON:@"{\\"version\\":8,\\"sources\\":{},\\"layers\\":[]}"]) {';
  let source;
  try {
    source = await readFile(nativeFile, 'utf8');
  } catch {
    refuse(`${nativeFile} is missing.`);
    return;
  }

  if (source.includes(patchedInitializer)) {
    process.stdout.write('MapLibre iOS startup style patch already applied.\n');
    return;
  }

  const occurrences = source.split(originalInitializer).length - 1;
  if (occurrences !== 1) {
    refuse(`expected one map initializer in ${nativeFile}, found ${occurrences}.`);
    return;
  }

  await writeFile(nativeFile, source.replace(originalInitializer, patchedInitializer));
  process.stdout.write('Applied MapLibre iOS empty startup style patch.\n');
}

await main();
