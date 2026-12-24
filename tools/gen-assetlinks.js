'use strict';
// Écrit <site>/.well-known/assetlinks.json à partir des empreintes publiques de android/empreintes.txt (rien si vide).
const fs = require('fs'), path = require('path');
function generer(texte) {
  const e = texte.split('\n').map(l => l.trim().toUpperCase()).filter(l => l && l[0] !== '#');
  if (!e.length) return null;
  for (const x of e) if (!/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x)) throw new Error('empreinte SHA-256 invalide : ' + x);
  return [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.jawladev.lamsa', sha256_cert_fingerprints: e } }];
}
if (require.main === module) {
  const j = generer(fs.readFileSync(path.join(__dirname, '..', 'android', 'empreintes.txt'), 'utf8'));
  if (j) {
    const d = path.join(process.argv[2], '.well-known');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'assetlinks.json'), JSON.stringify(j, null, 1));
  }
}
module.exports = generer;
