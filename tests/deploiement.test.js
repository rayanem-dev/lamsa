'use strict';
// Sauvegarde avant déploiement, contre un faux site : ne bloque que si l'application est installée.
const assert = require('assert'), http = require('http'), path = require('path'), fs = require('fs');
const { execFile, spawn } = require('child_process');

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

// Comme en production (config sans data_dir) : un appel non signé doit donner 401, pas 503.
async function routeAdmin() {
  const racine = path.join(__dirname, '..'), donnees = path.join(racine, 'web', 'data'), existait = fs.existsSync(donnees);
  const env = { ...process.env, JAWLA_ADMIN_KEY: 'k'.repeat(32), LAMSA_JAWLA_HTTP: '1' };
  delete env.LAMSA_DATA_DIR;
  assert(!fs.existsSync(path.join(racine, 'web', 'src', 'config.php')), 'config.php local : essai impossible');
  const s = spawn('php', ['-S', '127.0.0.1:8772', '-t', 'web', 'tests/routeur.php'], { cwd: racine, env, stdio: 'ignore' });
  try {
    await new Promise(r => setTimeout(r, 700));
    assert.strictEqual((await fetch('http://127.0.0.1:8772/jawla-admin/v1/ping')).status, 401);
    // En local (root) la racine du disque est inscriptible : on vérifie aussi où le dossier est créé.
    assert(fs.existsSync(path.join(donnees, 'jawla-admin', 'appels.log')), 'dossier de la console hors de web/data');
  } finally {
    s.kill();
    if (!existait) fs.rmSync(donnees, { recursive: true, force: true });
  }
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
  await routeAdmin();
  console.log('Déploiement : tout passe.');
})().catch(e => { console.error(e.message); process.exit(1); });
