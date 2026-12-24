'use strict';
// Génère web/naim-kb.json à partir de web/js/aide.js, à la version de web/version.json.
const fs = require('fs'), path = require('path');
const web = path.join(__dirname, '..', 'web');
function generer() {
  const version = JSON.parse(fs.readFileSync(path.join(web, 'version.json'), 'utf8')).version;
  const passages = [];
  for (const a of require('../web/js/aide.js')) {
    ['fr', 'en', 'ar'].forEach((langue, i) => passages.push({ id: a.id, langue, titre: a.titre[i], texte: a.texte[i], url: '#aide/' + a.id, audience: a.audience }));
  }
  return JSON.stringify({ schema: 1, appli: 'lamsa', version, passages }, null, 1) + '\n';
}
if (require.main === module) fs.writeFileSync(path.join(web, 'naim-kb.json'), generer());
module.exports = generer;
