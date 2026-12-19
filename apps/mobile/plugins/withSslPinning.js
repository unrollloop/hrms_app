const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
} = require('@expo/config-plugins');

/**
 * Native Release-Only SSL/TLS Certificate Pinning (SPKI SHA-256 CA Pinning)
 * Target domain: minihrms.unrollloop.com (Cloudflare Edge TLS)
 *
 * IMPORTANT:
 * - Never pin leaf certificates on Cloudflare because they auto-rotate every 90 days.
 * - These pins are verified Root CA SPKI SHA-256 hashes covering the active live chain
 *   (GTS Root R4 -> GlobalSign Root CA) plus Cloudflare's backup CA roots
 *   (GTS Root R1, Let's Encrypt ISRG Root X1, DigiCert Global Root G2).
 * - Expiration on Android ensures older APKs never permanently brick themselves.
 * - Set DISABLE_SSL_PINNING=true in CI/dev builds only when inspecting traffic with a proxy.
 */

const PINNED_DOMAIN = 'minihrms.unrollloop.com';
const PIN_EXPIRATION_DATE = '2028-01-01';

const VERIFIED_CA_SPKI_PINS = [
  { name: 'GTS Root R4', sha256: 'mEflZT5enoR1FuXLgYYGqnVEoZvmf9c2bVBpiOjYQ0c=' },
  { name: 'GTS Root R1', sha256: 'hxqRlPTu1bMS/0DITB1SSu0vd4u/8l8TjPgfaAp63Gc=' },
  { name: 'GlobalSign Root CA', sha256: 'K87oWBWM9UZfyddvDfoxL+8lpNyoUB2ptGtn0fv6G2Q=' },
  { name: 'ISRG Root X1', sha256: 'C5+lpZ7tcVwmwQIMcRtPbsQtWLABXhQzejna0wHFr8M=' },
  { name: 'DigiCert Global Root G2', sha256: 'i7WTqTvh0OioIruIfFR4kMPnBqrS2rdiVPl/s2uC/CY=' },
];

function buildReleaseNetworkSecurityConfigXml() {
  const pinLines = VERIFIED_CA_SPKI_PINS.map(
    p => `      <!-- ${p.name} -->\n      <pin digest="SHA-256">${p.sha256}</pin>`
  ).join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="true">${PINNED_DOMAIN}</domain>
    <pin-set expiration="${PIN_EXPIRATION_DATE}">
${pinLines}
    </pin-set>
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </domain-config>
</network-security-config>
`;
}

function buildDebugNetworkSecurityConfigXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;
}

function writeXmlFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function withSslPinning(config) {
  const pinningDisabled = String(process.env.DISABLE_SSL_PINNING || '').toLowerCase() === 'true';

  // 1. Android: reference @xml/network_security_config
  config = withAndroidManifest(config, modConfig => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (app && app.$) {
      app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    }
    return modConfig;
  });

  // 2. Android: write release-only pinned config + unpinned debug config
  config = withDangerousMod(config, [
    'android',
    modConfig => {
      const appSrcDir = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src');
      const mainXml = path.join(appSrcDir, 'main', 'res', 'xml', 'network_security_config.xml');
      const debugXml = path.join(appSrcDir, 'debug', 'res', 'xml', 'network_security_config.xml');
      const releaseXml = path.join(appSrcDir, 'release', 'res', 'xml', 'network_security_config.xml');

      // Base fallback in main/res/xml (system trust, no cleartext)
      writeXmlFile(
        mainXml,
        `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`
      );
      // Debug builds allow dev Metro/localhost & proxy inspection
      writeXmlFile(debugXml, buildDebugNetworkSecurityConfigXml());
      // Release builds enforce SPKI CA pinning (unless explicitly disabled)
      writeXmlFile(
        releaseXml,
        pinningDisabled ? buildDebugNetworkSecurityConfigXml() : buildReleaseNetworkSecurityConfigXml()
      );
      return modConfig;
    },
  ]);

  // 3. iOS: configure NSPinnedDomains inside NSAppTransportSecurity
  config = withInfoPlist(config, modConfig => {
    if (pinningDisabled) return modConfig;
    const ats =
      modConfig.modResults.NSAppTransportSecurity &&
      typeof modConfig.modResults.NSAppTransportSecurity === 'object'
        ? modConfig.modResults.NSAppTransportSecurity
        : {};
    const existingPinned =
      ats.NSPinnedDomains && typeof ats.NSPinnedDomains === 'object' ? ats.NSPinnedDomains : {};

    modConfig.modResults.NSAppTransportSecurity = {
      ...ats,
      NSPinnedDomains: {
        ...existingPinned,
        [PINNED_DOMAIN]: {
          NSIncludesSubdomains: true,
          NSPinnedCAIdentities: VERIFIED_CA_SPKI_PINS.map(p => ({
            'SPKI-SHA256-BASE64': p.sha256,
          })),
        },
      },
    };
    return modConfig;
  });

  return config;
}

module.exports = withSslPinning;
