'use strict';
// Console JawlaDev (routes signées), invitation, sauvegardes, démo et contrat naim-kb. Base de TEST vide.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const I18N = require('../web/js/i18n.js');
const PORT = 8767, BASE = `http://127.0.0.1:${PORT}`, CLE = 'c'.repeat(40), MDP = 'mdp-de-test-1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lamsa-'));
const env = { ...process.env, LAMSA_EDITEUR_MDP: MDP, LAMSA_DATA_DIR: tmp + '/data', LAMSA_APP_URL: BASE, JAWLA_ADMIN_KEY: CLE };
const hex = n => crypto.randomBytes(n).toString('hex');

async function app(action, d = {}, jeton = '') {
  const r = await fetch(BASE + '/api.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lamsa-Jeton': jeton }, body: JSON.stringify({ action, ...d }) });
  const j = await r.json();
  if (!j.ok) assert(I18N[j.erreur === 'lecture_seule' ? 'lecture_seule_erreur' : j.erreur], 'erreur sans traduction : ' + j.erreur);
  return j;
}
async function ok(...a) { const r = await app(...a); assert(r.ok, a[0] + ' : ' + r.erreur); return r; }
async function refus(cle, ...a) { assert.strictEqual((await app(...a)).erreur, cle, a[0]); }

async function console_(methode, route, corps, o = {}) {
  const chemin = '/jawla-admin/v1/' + route, texte = corps ? JSON.stringify(corps) : '';
  const t = String(Math.floor(Date.now() / 1000)), nonce = o.nonce || hex(16);
  const sig = crypto.createHmac('sha256', o.cle || CLE).update([methode, chemin, t, nonce, crypto.createHash('sha256').update(texte).digest('hex')].join('\n')).digest('hex');
  const r = await fetch(BASE + chemin, { method: methode, body: corps ? texte : undefined,
    headers: { 'X-JD-Time': t, 'X-JD-Nonce': nonce, 'X-JD-Sig': sig, ...(methode === 'POST' ? { 'X-JD-Idem': o.idem || hex(16) } : {}) } });
  const brut = await r.text();
  return { http: r.status, j: brut ? JSON.parse(brut) : null };
}

(async () => {
  assert.strictEqual(fs.readFileSync(__dirname + '/../web/naim-kb.json', 'utf8'), require('../tools/gen-kb.js')(), 'naim-kb.json à régénérer (node tools/gen-kb.js)');
  const kb = JSON.parse(fs.readFileSync(__dirname + '/../web/naim-kb.json', 'utf8'));
  for (const p of kb.passages) assert(p.texte.length >= 40 && p.texte.length <= 1200 && p.titre.length >= 3 && p.titre.length <= 120 && !/https?:|\d{9}/.test(p.texte), 'passage ' + p.id + ' ' + p.langue);
  const version = JSON.parse(fs.readFileSync(__dirname + '/../web/version.json')).version;
  assert.strictEqual(JSON.parse(fs.readFileSync(__dirname + '/../web/nouveautes.json')).versions[0].version, version);
  for (const f of ['app.js', 'admin.js']) assert(fs.readFileSync(__dirname + '/../web/js/' + f, 'utf8').includes(version), f + ' : version');

  execFileSync('php', ['web/installer.php', 'editeur'], { env });
  const mail = tmp + '/mail.txt';
  const serveur = spawn('php', ['-d', `sendmail_path=tee -a ${mail} >/dev/null`, '-d', 'variables_order=EGPCS', '-S', `127.0.0.1:${PORT}`, '-t', 'web', 'tests/routeur.php'],
    { env: { ...env, LAMSA_JAWLA_HTTP: '1' }, stdio: 'ignore' });
  try {
    await new Promise(r => setTimeout(r, 700));
    assert.strictEqual((await console_('GET', 'ping', null, { cle: 'x'.repeat(40) })).http, 401);
    assert.strictEqual((await console_('GET', 'ping')).j.app, 'lamsa');
    const nonce = hex(16);
    await console_('GET', 'ping', null, { nonce });
    assert.strictEqual((await console_('GET', 'ping', null, { nonce })).http, 401, 'rejeu accepté');

    // évaluation : création, invitation, aucun mot de passe dans la réponse
    const idem = hex(16), demande = { nom: 'Salon Évaluation', contact_email: 'gerante@exemple.test', jours: 14 };
    const a = await console_('POST', 'evaluation', demande, { idem });
    assert.strictEqual(a.http, 200);
    assert.strictEqual(a.j.client.licence.statut, 'essai');
    assert(!/mdp|password|jeton/.test(JSON.stringify(a.j)));
    const b = await console_('POST', 'evaluation', demande, { idem });
    assert.deepStrictEqual(b.j, a.j, 'idempotence');
    assert.strictEqual((await console_('GET', 'clients')).j.clients.length, 1);
    assert.strictEqual((await console_('POST', 'evaluation', { ...demande, jours: 90 })).http, 422);

    const code = a.j.client.id;
    const secret = fs.readFileSync(mail, 'utf8').match(/#invitation=([a-f0-9]{64})/)[1];
    await refus('mdp_court', 'invitation', { invitation: secret, nouveau: 'court' });
    assert.strictEqual((await ok('invitation', { invitation: secret, nouveau: MDP })).salon, code);
    await refus('invitation', 'invitation', { invitation: secret, nouveau: MDP });
    const g = (await ok('connexion', { salon: code, identifiant: 'gerante', mdp: MDP })).jeton;

    // licence
    const lic = c => console_('POST', 'licence', { id: code, ...c });
    assert.strictEqual((await lic({ action: 'convertir', type: 'annuel', fin: '2028-01-01', limite_utilisateurs: 2 })).j.client.licence.statut, 'actif');
    assert.strictEqual((await lic({ action: 'convertir', type: 'annuel', fin: '2028-01-01', limite_utilisateurs: 2 })).http, 409);
    assert.strictEqual((await lic({ action: 'prolonger', jours: 10 })).j.client.licence.fin, '2028-01-11');
    assert.strictEqual((await lic({ action: 'fin', date: '2020-01-01' })).j.client.licence.statut, 'lecture_seule');
    await refus('lecture_seule', 'espace_ajouter', { nom: 'x' }, g);
    await lic({ action: 'fin', date: '2028-01-01' });
    assert.strictEqual((await lic({ action: 'suspendre' })).j.client.licence.statut, 'suspendu');
    await refus('suspendu', 'moi', {}, g);
    await lic({ action: 'reactiver' });
    assert.strictEqual((await console_('POST', 'licence', { id: 'inconnu', action: 'suspendre' })).http, 404);
    await ok('equipe_ajouter', { identifiant: 'emp1', nom: 'Un', role: 'employee', mdp: MDP }, g);
    await refus('limite', 'equipe_ajouter', { identifiant: 'emp2', nom: 'Deux', role: 'employee', mdp: MDP }, g);

    // sauvegardes : salon, console, restauration
    await ok('espace_ajouter', { nom: 'Avant' }, g);
    await ok('sauvegarde_creer', {}, g);
    const [s] = (await ok('sauvegardes_liste', {}, g)).sauvegardes;
    const f = await ok('sauvegarde_telecharger', { id: s.id }, g);
    assert(!Buffer.from(f.base64, 'base64').includes('Avant'), 'sauvegarde non chiffrée');
    await ok('espace_ajouter', { nom: 'Après' }, g);
    await refus('confirmation', 'sauvegarde_restaurer', { id: s.id, confirme: 'autre' }, g);
    await ok('sauvegarde_restaurer', { id: s.id, confirme: 'Salon Évaluation' }, g);
    await refus('session', 'moi', {}, g);
    const g2 = (await ok('connexion', { salon: code, identifiant: 'gerante', mdp: MDP })).jeton;
    assert.deepStrictEqual((await ok('salon_lire', {}, g2)).espaces.map(e => e.nom), ['Avant']);

    const liste = (await console_('GET', 'sauvegardes')).j;
    assert(liste.sauvegardes.length >= 2);
    assert.strictEqual((await console_('POST', 'sauvegarde', { espace: 'tous' })).j.echecs.length, 0);
    const lien = (await console_('GET', `sauvegardes/${s.id}/fichier`)).j;
    assert.strictEqual(lien.ok, true);
    assert.strictEqual((await console_('POST', 'restauration', { id: s.id, espace: 'ADMIN', confirme: 'admin' })).http, 409, 'entreprise vers éditeur accepté');
    const editeur = (await console_('POST', 'sauvegarde', { espace: 'ADMIN' })).j.sauvegardes[0];
    assert.strictEqual((await console_('POST', 'restauration', { id: editeur.id, espace: 'ADMIN', confirme: 'éditeur' })).http, 200);

    // démonstration
    const demo = await ok('connexion', { salon: 'demo', identifiant: 'demo', mdp: 'demo' });
    assert.strictEqual(demo.salon.demo, true);
    await refus('demo', 'sauvegarde_creer', {}, demo.jeton);
    await refus('demo', 'mot_de_passe', { ancien: 'demo', nouveau: MDP }, demo.jeton);
    assert.strictEqual((await console_('GET', 'clients')).j.clients.length, 1, 'la démo n’est pas un client');
    console.log('Console, sauvegardes, démo et aide : tout passe.');
  } finally {
    serveur.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exit(1); });
