'use strict';
// Créneaux (sans base), puis prestations, clientes, agenda et droits sur une base de TEST vide.
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const I18N = require('../web/js/i18n.js');
const PORT = 8768, URL_ = `http://127.0.0.1:${PORT}/api.php`, MDP = 'mdp-de-test-1', NEUF = 'mdp-de-test-2';

async function appel(action, d = {}, jeton = '') {
  const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lamsa-Jeton': jeton }, body: JSON.stringify({ action, ...d }) });
  const j = await r.json();
  if (!j.ok) assert(I18N[j.erreur === 'lecture_seule' ? 'lecture_seule_erreur' : j.erreur], 'erreur sans traduction : ' + j.erreur);
  return j;
}
async function ok(...a) { const r = await appel(...a); assert(r.ok, a[0] + ' : ' + r.erreur); return r; }
async function refus(cle, ...a) { assert.strictEqual((await appel(...a)).erreur, cle, a[0] + ' ' + JSON.stringify(a[1])); }

(async () => {
  execFileSync('php', ['-r', `require 'web/vendor/agenda/Creneaux.php';
    [$o, $f] = Creneaux::occupation(0, [['duree'=>90,'pose_debut'=>30,'pose'=>30]]);
    if ($o !== [[0,30],[60,90]] || $f !== 90) exit(1);
    if (Creneaux::chevauche([[0,30]], [[30,60]])) exit(2);
    if (Creneaux::chevauche($o, [[30,60]])) exit(3);
    if (!Creneaux::chevauche($o, [[45,61]])) exit(4);`]);
  execFileSync('php', ['web/installer.php', 'editeur'], { env: { ...process.env, LAMSA_EDITEUR_MDP: MDP } });
  const serveur = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', 'web'], { stdio: 'ignore', env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' } });
  try {
    await new Promise(r => setTimeout(r, 700));
    const ed = (await ok('editeur_connexion', { identifiant: 'editeur', mdp: MDP })).jeton;
    await ok('editeur_creer', { code: 'alpha', nom: 'Alpha', identifiant: 'gerante', mdp: MDP }, ed);
    const g = (await ok('connexion', { salon: 'alpha', identifiant: 'gerante', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, g);
    for (const [id, role] of [['reception', 'reception'], ['lina', 'employee'], ['sara', 'employee']]) await ok('equipe_ajouter', { identifiant: id, nom: id, role, mdp: MDP }, g);

    await refus('pose', 'prestation_enregistrer', { nom: 'x', categorie: 'coiffure', duree: 30, pose_debut: 20, pose: 20 }, g);
    await ok('prestation_enregistrer', { nom: 'Couleur', categorie: 'coiffure', duree: 90, pose_debut: 30, pose: 30 }, g);
    await ok('prestation_enregistrer', { nom: 'Coupe', categorie: 'coiffure', duree: 30, prix: '' }, g);
    await ok('poste_ajouter', { nom: 'Fauteuil 1' }, g);
    await ok('poste_ajouter', { nom: 'Fauteuil 2' }, g);
    const cat = await ok('catalogue', {}, g);
    const couleur = cat.prestations.find(p => p.nom === 'Couleur').id, coupe = cat.prestations.find(p => p.nom === 'Coupe').id;
    const [f1, f2] = cat.postes.map(p => p.id), emp = Object.fromEntries(cat.employees.map(e => [e.nom, e.id]));
    const c1 = (await ok('cliente_enregistrer', { nom: 'Cliente un', telephone: '0000', allergies: 'test', rappels: '1' }, g)).id;
    const c2 = (await ok('cliente_enregistrer', { nom: 'Cliente deux' }, g)).id;

    const rdv = (o) => ({ cliente: c1, employee: emp.lina, poste: f1, jour: '2027-01-10', heure: '10:00', prestations: [couleur], ...o });
    const premier = (await ok('rdv_creer', rdv(), g)).id;
    await refus('conflit_poste', 'rdv_creer', rdv({ employee: emp.sara, heure: '11:00', prestations: [coupe] }), g);
    await refus('conflit_employee', 'rdv_creer', rdv({ poste: f2, heure: '10:15', prestations: [coupe] }), g);
    await ok('rdv_creer', rdv({ cliente: c2, poste: f2, heure: '10:30', prestations: [coupe] }), g); // pendant la pose
    await ok('rdv_creer', rdv({ heure: '11:30', prestations: [coupe] }), g);                          // bout à bout
    await refus('champ', 'rdv_creer', rdv({ jour: '2027-13-01' }), g);
    await refus('champ', 'rdv_creer', rdv({ prestations: [] }), g);

    // deux demandes simultanées pour le même créneau : une seule passe
    const course = await Promise.all([1, 2, 3, 4].map(() => appel('rdv_creer', rdv({ heure: '15:00' }), g)));
    assert.strictEqual(course.filter(r => r.ok).length, 1, 'double réservation');

    await ok('rdv_statut', { id: premier, statut: 'annule' }, g);
    await refus('champ', 'rdv_statut', { id: premier, statut: 'confirme' }, g);
    await ok('rdv_creer', rdv(), g); // le créneau annulé est libre

    // droits de l'employée : son agenda, ses clientes à venir, aucune écriture
    const s = (await ok('connexion', { salon: 'alpha', identifiant: 'sara', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, s);
    assert.strictEqual((await ok('agenda', { jour: '2027-01-10' }, s)).rendezvous.length, 0);
    assert.strictEqual((await ok('clientes_liste', {}, s)).clientes.length, 0);
    await refus('introuvable', 'cliente_lire', { id: c1 }, s);
    await refus('interdit', 'rdv_creer', rdv(), s);
    await refus('interdit', 'cliente_enregistrer', { nom: 'x' }, s);
    const l = (await ok('connexion', { salon: 'alpha', identifiant: 'lina', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, l);
    assert((await ok('clientes_liste', {}, l)).clientes.length >= 1);
    assert.strictEqual((await ok('clientes_liste', { recherche: '%' }, g)).clientes.length, 0);

    await refus('rappel', 'rdv_rappel_email', { id: premier }, g);
    await ok('cliente_effacer', { id: c1 }, g);
    await refus('introuvable', 'cliente_lire', { id: c1 }, g);
    console.log('Agenda : tout passe.');
  } finally {
    serveur.kill();
  }
})().catch(e => { console.error(e.message); process.exit(1); });
