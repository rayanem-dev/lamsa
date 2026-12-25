'use strict';
// Horaires, réservation, attente, caisse, forfaits, commissions, stock, rappels. Base de TEST vide.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const I18N = require('../web/js/i18n.js');
const PORT = 8769, URL_ = `http://127.0.0.1:${PORT}/api.php`, MDP = 'mdp-de-test-1', NEUF = 'mdp-de-test-2';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lamsa-')), mail = tmp + '/mail.txt';
const env = { ...process.env, LAMSA_EDITEUR_MDP: MDP };
const jourAlger = d => new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' });

// Toute erreur que le serveur peut lever a une traduction.
for (const f of fs.readdirSync(__dirname + '/../web/src')) {
  if (!f.endsWith('.php') || f === 'Sauvegardes.php') continue;
  for (const m of fs.readFileSync(__dirname + '/../web/src/' + f, 'utf8').matchAll(/new Erreur\('([a-z_]+)'/g)) {
    assert(I18N[m[1] === 'lecture_seule' ? 'lecture_seule_erreur' : m[1]], f + ' : erreur sans traduction ' + m[1]);
  }
}

for (const [cle, v] of Object.entries(I18N)) {
  if (Array.isArray(v)) assert(v.length === 3 && v.every(x => typeof x === 'string' && x.trim()), 'traduction incomplète : ' + cle);
}

async function appel(action, d = {}, jeton = '') {
  const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lamsa-Jeton': jeton }, body: JSON.stringify({ action, ...d }) });
  return r.json();
}
async function ok(...a) { const r = await appel(...a); assert(r.ok, a[0] + ' : ' + r.erreur); return r; }
async function refus(cle, ...a) { assert.strictEqual((await appel(...a)).erreur, cle, a[0] + ' ' + JSON.stringify(a[1])); }

(async () => {
  execFileSync('php', ['web/installer.php', 'editeur'], { env });
  const serveur = spawn('php', ['-d', `sendmail_path=tee -a ${mail} >/dev/null`, '-S', `127.0.0.1:${PORT}`, '-t', 'web'], { env, stdio: 'ignore' });
  try {
    await new Promise(r => setTimeout(r, 700));
    const ed = (await ok('editeur_connexion', { identifiant: 'editeur', mdp: MDP })).jeton;
    await ok('editeur_creer', { code: 'alpha', nom: 'Alpha', identifiant: 'gerante', mdp: MDP }, ed);
    const g = (await ok('connexion', { salon: 'alpha', identifiant: 'gerante', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, g);
    await ok('equipe_ajouter', { identifiant: 'lina', nom: 'Lina', role: 'employee', mdp: MDP }, g);
    await ok('prestation_enregistrer', { nom: 'Coupe', categorie: 'coiffure', duree: 60, prix: 1000 }, g);
    const cat = await ok('catalogue', {}, g);
    const coupe = cat.prestations[0].id, lina = cat.employees.find(e => e.nom === 'Lina').id;
    const cliente = (await ok('cliente_enregistrer', { nom: 'Cliente un', email: 'c@exemple.test', rappels: '1' }, g)).id;

    // horaires, fermetures, réservation
    await refus('reservation_fermee', 'public_info', { salon: 'alpha' });
    await refus('horaires_requis', 'reglages_enregistrer', { reservation: '1' }, g);
    const semaine = {}; for (let j = 0; j < 7; j++) { semaine['o' + j] = '09:00'; semaine['f' + j] = '12:00'; }
    await refus('sms_url_invalide', 'reglages_enregistrer', { ...semaine, sms_actif: '1', sms_url: 'https://127.0.0.1/x' }, g);
    await refus('sms_url_invalide', 'reglages_enregistrer', { ...semaine, sms_url: 'http://exemple.test/x' }, g);
    await ok('reglages_enregistrer', { ...semaine, reservation: '1', rappels_auto: '1' }, g);
    const demain = jourAlger(1), apres = jourAlger(2);
    const rdv = o => ({ cliente, employee: lina, jour: demain, heure: '09:00', prestations: [coupe], ...o });
    await refus('hors_horaires', 'rdv_creer', rdv({ heure: '11:30' }), g);
    await ok('fermeture_ajouter', { debut: apres, motif: 'congé' }, g);
    await refus('ferme', 'rdv_creer', rdv({ jour: apres }), g);
    const r1 = (await ok('rdv_creer', rdv(), g)).id;

    assert.strictEqual((await ok('public_info', { salon: 'alpha' })).prestations.length, 1);
    const heures = (await ok('public_creneaux', { salon: 'alpha', jour: demain, prestation: coupe })).heures;
    assert(heures.includes('09:00'), 'la gérante est encore libre');
    assert.deepStrictEqual((await ok('public_creneaux', { salon: 'alpha', jour: apres, prestation: coupe })).heures, []);
    const demande = { salon: 'alpha', nom: 'Visiteuse', telephone: '0500000000', jour: demain, heure: '10:00', prestation: coupe };
    await refus('creneau_pris', 'public_demander', { ...demande, heure: '23:00' });
    await refus('champ', 'public_demander', { ...demande, telephone: '12' });
    await ok('public_demander', demande);
    const [d] = (await ok('demandes', {}, g)).demandes;
    await ok('demande_accepter', { id: d.id, employee: lina }, g);
    assert.strictEqual((await ok('demandes', {}, g)).demandes.length, 0);
    for (let i = 0; i < 4; i++) await appel('public_demander', { ...demande, heure: '11:00' });
    await refus('trop_essais', 'public_demander', { ...demande, heure: '11:00' });
    await ok('attente_ajouter', { cliente, prestation: coupe, jour: demain }, g);
    assert.strictEqual((await ok('attente', {}, g)).attente.length, 1);

    // rappels automatiques : une seule fois par rendez-vous
    assert(execFileSync('php', ['-d', `sendmail_path=tee -a ${mail} >/dev/null`, 'web/cron.php'], { env }).toString().includes('envoyés : '));
    assert(execFileSync('php', ['web/cron.php'], { env }).toString().includes('envoyés : 0'));

    // commissions, stock, caisse
    await ok('commission_taux', { employee: lina, taux: 30 }, g);
    await ok('produit_enregistrer', { nom: 'Shampoing', unite: 'flacon', seuil: 1, prix: 500 }, g);
    const produit = (await ok('produits', {}, g)).produits[0].id;
    await ok('stock_mouvement', { produit, type: 'entree', quantite: 3 }, g);
    await refus('erreur_stock', 'stock_mouvement', { produit, type: 'sortie', quantite: 4 }, g);
    await ok('acompte', { id: r1, montant: 200 }, g);
    const lignes = [{ type: 'prestation', ref: coupe, employee: lina }, { type: 'produit', ref: produit, qte: 2 }];
    await refus('erreur_remise', 'recu_creer', { mode: 'especes', remise: 9000, lignes }, g);
    await refus('erreur_stock', 'recu_creer', { mode: 'especes', lignes: [{ type: 'produit', ref: produit, qte: 4 }] }, g);
    const x = await ok('recu_creer', { rdv: r1, mode: 'especes', remise: 200, lignes }, g);
    assert.strictEqual(x.numero, 1);
    await refus('deja_encaisse', 'recu_creer', { rdv: r1, mode: 'especes', lignes }, g);
    const recu = (await ok('recu_lire', { id: x.id }, g)).recu;
    assert.deepStrictEqual([recu.total, recu.acompte], [1800, 200]);
    const mois = jourAlger(0).slice(0, 7);
    // prestation 1000 sur 2000, total net 1800 → net 900 → 30 %
    assert.strictEqual(Number((await ok('commissions', { mois }, g)).commissions[0].commission), 270);
    await ok('commission_regle', { employee: 0, prestation: coupe, type: 'fixe', valeur: 100 }, g);
    assert.strictEqual(Number((await ok('commissions', { mois }, g)).commissions[0].commission), 270, 'figée');
    assert.strictEqual((await ok('produits', {}, g)).produits[0].quantite, 1);

    // forfait : vendu, puis séances décomptées
    await ok('forfait_enregistrer', { nom: '2 coupes', prestation: coupe, seances: 2, prix: 1600 }, g);
    const forfait = (await ok('forfaits', {}, g)).forfaits[0].id;
    await refus('cliente_requise', 'recu_creer', { mode: 'carte', lignes: [{ type: 'forfait', ref: forfait }] }, g);
    await ok('recu_creer', { cliente, mode: 'carte', lignes: [{ type: 'forfait', ref: forfait }] }, g);
    const [f] = (await ok('forfaits_cliente', { cliente }, g)).forfaits;
    const seance = { type: 'seance', ref: f.id, employee: lina };
    await refus('forfait', 'recu_creer', { cliente, mode: 'especes', lignes: [seance, seance, seance] }, g);
    const s = await ok('recu_creer', { cliente, mode: 'especes', lignes: [seance] }, g);
    assert.strictEqual((await ok('forfaits_cliente', { cliente }, g)).forfaits[0].restantes, 1);
    await ok('recu_annuler', { id: s.id, motif: 'erreur de saisie' }, g);
    assert.strictEqual((await ok('forfaits_cliente', { cliente }, g)).forfaits[0].restantes, 2);
    await ok('recu_annuler', { id: x.id, motif: 'erreur de saisie' }, g);
    assert.strictEqual((await ok('produits', {}, g)).produits[0].quantite, 3, 'stock rendu');
    const jour = await ok('caisse_jour', { jour: jourAlger(0) }, g);
    assert.strictEqual(jour.recus.length, 3);
    assert.deepStrictEqual(jour.totaux, { carte: 1600 });
    assert((await ok('statistiques', { mois }, g)).encaisse >= 1600);

    // droits de l'employée
    const e = (await ok('connexion', { salon: 'alpha', identifiant: 'lina', mdp: MDP })).jeton;
    await ok('mot_de_passe', { ancien: MDP, nouveau: NEUF }, e);
    for (const a of ['caisse_jour', 'recu_creer', 'reglages', 'statistiques', 'commission_reglages', 'demandes']) await refus('interdit', a, {}, e);
    await ok('commissions', { mois }, e);
    console.log('Gestion : tout passe.');
  } finally {
    serveur.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exit(1); });
