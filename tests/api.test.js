'use strict';
// Démarre « php -S » sur web/ et vérifie l'API, les droits, l'isolation des salons et les traductions.
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const I18N = require('../web/js/i18n.js');
const PORT = 8765, URL_ = `http://127.0.0.1:${PORT}/api.php`;
const MDP = 'mdp-de-test-1', NEUF = 'mdp-de-test-2';

async function appel(action, d = {}, jeton = '') {
  const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lamsa-Jeton': jeton }, body: JSON.stringify({ action, ...d }) });
  const j = await r.json();
  if (!j.ok) assert(I18N[j.erreur === 'lecture_seule' ? 'lecture_seule_erreur' : j.erreur], 'erreur sans traduction : ' + j.erreur);
  return j;
}
async function ok(...a) { const r = await appel(...a); assert(r.ok, a[0] + ' : ' + r.erreur); return r; }
async function refus(cle, ...a) { const r = await appel(...a); assert.strictEqual(r.erreur, cle, a[0]); }

(async () => {
  for (const [k, p] of Object.entries(I18N)) assert(p.length === 3 && p.every(Boolean), 'traduction manquante : ' + k);
  execFileSync('php', ['web/installer.php', 'editeur'], { env: { ...process.env, LAMSA_EDITEUR_MDP: MDP } });
  const serveur = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', 'web'], { stdio: 'ignore' });
  try {
    await new Promise(r => setTimeout(r, 700));
    const ed = (await ok('editeur_connexion', { identifiant: 'editeur', mdp: MDP })).jeton;
    await refus('session', 'editeur_salons', {}, 'faux');
    await ok('editeur_creer', { code: 'alpha', nom: 'Salon Alpha', identifiant: 'gerante', mdp: MDP }, ed);
    await ok('editeur_creer', { code: 'beta', nom: 'Salon Beta', identifiant: 'gerante', mdp: MDP, base: process.env.LAMSA_BASE_PROPRE || '' }, ed);
    await refus('code_pris', 'editeur_creer', { code: 'alpha', nom: 'x', identifiant: 'gerante', mdp: MDP }, ed);
    await refus('champ', 'editeur_creer', { code: 'a_b', nom: 'x', identifiant: 'gerante', mdp: MDP }, ed);

    await refus('identifiants', 'connexion', { salon: 'alpha', identifiant: 'gerante', mdp: 'mauvais' });
    await refus('identifiants', 'connexion', { salon: 'inconnu', identifiant: 'gerante', mdp: MDP });
    const g = (await ok('connexion', { salon: 'alpha', identifiant: 'gerante', mdp: MDP })).jeton;
    await refus('changer_mdp_dabord', 'equipe_liste', {}, g);
    await refus('ancien_mdp', 'mot_de_passe', { ancien: 'x', nouveau: NEUF }, g);
    await refus('mdp_court', 'mot_de_passe', { ancien: MDP, nouveau: 'court' }, g);
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, g);

    // Isolation : le secret d'un salon ne vaut rien dans un autre.
    await refus('session', 'moi', {}, 'beta.' + g.split('.')[1]);

    await ok('espace_ajouter', { nom: 'Espace femmes' }, g);
    await ok('salon_enregistrer', { nom: 'Salon Alpha', telephone: '', adresse: '' }, g);
    await ok('equipe_ajouter', { identifiant: 'emp', nom: 'Employée test', role: 'employee', mdp: MDP }, g);
    await refus('identifiant_pris', 'equipe_ajouter', { identifiant: 'emp', nom: 'x', role: 'employee', mdp: MDP }, g);
    const liste = (await ok('equipe_liste', {}, g)).equipe;
    assert.strictEqual(liste.length, 2);
    await refus('derniere_gerante', 'equipe_modifier', { id: liste.find(u => u.role === 'gerante').id, actif: false }, g);

    const e = (await ok('connexion', { salon: 'alpha', identifiant: 'emp', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, e);
    await refus('interdit', 'equipe_liste', {}, e);
    await refus('interdit', 'salon_enregistrer', { nom: 'pirate' }, e);
    await ok('equipe_modifier', { id: liste.find(u => u.identifiant === 'emp').id, actif: false }, g);
    await refus('session', 'moi', {}, e);

    const autre = (await ok('connexion', { salon: 'beta', identifiant: 'gerante', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, autre);
    assert.strictEqual((await ok('equipe_liste', {}, autre)).equipe.length, 1);
    assert.strictEqual((await ok('salon_lire', {}, autre)).espaces.length, 0);

    await ok('editeur_licence', { code: 'alpha', statut: 'grace', fin: '' }, ed);
    await refus('lecture_seule', 'espace_ajouter', { nom: 'x' }, g);
    await ok('equipe_liste', {}, g);
    await ok('editeur_licence', { code: 'alpha', statut: 'suspendu', fin: '' }, ed);
    await refus('suspendu', 'moi', {}, g);

    for (let i = 0; i < 5; i++) await refus('identifiants', 'connexion', { salon: 'beta', identifiant: 'x', mdp: 'non' });
    await refus('trop_essais', 'connexion', { salon: 'beta', identifiant: 'x', mdp: 'non' });
    console.log('API : tout passe.');
  } finally {
    serveur.kill();
  }
})().catch(e => { console.error(e.message); process.exit(1); });
