'use strict';
// Sauvegarde avant déploiement, contre un faux site : ne bloque que si l'application est installée.
const assert = require('assert'), http = require('http'), path = require('path');
const { execFile } = require('child_process');

function essai(sauvegarde, api) {
  return new Promise(fin => {
    const s = http.createServer((q, r) => {
      const [code, corps] = q.url === '/api.php' ? api : sauvegarde;
      r.writeHead(code); r.end(corps);
    }).listen(0, '127.0.0.1', () => {
      execFile('node', [path.join(__dirname, '..', 'tools', 'sauvegarde-avant.js')],
        { env: { ...process.env, LAMSA_URL: 'http://127.0.0.1:' + s.address().port, JAWLA_ADMIN_KEY: 'k'.repeat(32) } },
        (e, out, err) => { s.close(); fin({ code: e ? e.code : 0, texte: out + err }); });
    });
  });
}

(async () => {
  const reussie = [200, '{"ok":true,"sauvegardes":[1,2],"echecs":[]}'], partielle = [200, '{"ok":true,"sauvegardes":[1],"echecs":[{}]}'];
  const installee = [404, '{"ok":false,"erreur":"reservation_fermee"}'], sansBase = [500, '{"ok":false,"erreur":"serveur"}'];
  assert.match((await essai(reussie, installee)).texte, /2 sauvegarde/);
  for (const refus of [[503, ''], [404, ''], [403, ''], [401, '']]) {
    for (const api of [sansBase, [404, '<html>absent</html>'], [500, '']]) assert.strictEqual((await essai(refus, api)).code, 0, refus[0] + ' non installé');
    assert.strictEqual((await essai(refus, installee)).code, 1, refus[0] + ' installé');
  }
  assert.strictEqual((await essai(partielle, installee)).code, 1, 'échec partiel');
  console.log('Déploiement : tout passe.');
})().catch(e => { console.error(e.message); process.exit(1); });
