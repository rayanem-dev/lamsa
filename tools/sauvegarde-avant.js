'use strict';
// Sauvegarde de tous les espaces avant un déploiement. Bloque seulement si l'application est INSTALLÉE et que la
// sauvegarde échoue : avant l'installation (ou base pas encore joignable), il n'y a rien à sauvegarder.
const crypto = require('crypto');
const base = process.env.LAMSA_URL || 'https://lamsa.jawladev.com';
const chemin = '/jawla-admin/v1/sauvegarde', corps = JSON.stringify({ espace: 'tous', type: 'manuelle' });

async function sauvegarder() {
  const t = String(Math.floor(Date.now() / 1000)), n = crypto.randomBytes(16).toString('hex');
  const sig = crypto.createHmac('sha256', process.env.JAWLA_ADMIN_KEY)
    .update(['POST', chemin, t, n, crypto.createHash('sha256').update(corps).digest('hex')].join('\n')).digest('hex');
  const r = await fetch(base + chemin, { method: 'POST', body: corps, redirect: 'error',
    headers: { 'X-JD-Time': t, 'X-JD-Nonce': n, 'X-JD-Sig': sig, 'X-JD-Idem': crypto.randomBytes(16).toString('hex') } });
  const j = await r.json().catch(() => null);
  return { code: r.status, faites: r.ok && j && j.ok && !j.echecs.length ? j.sauvegardes.length : null };
}

// Installée = l'API lit sa base et répond par un refus ordinaire ; sinon erreur « serveur », page de l'hébergeur ou rien.
async function installee() {
  const r = await fetch(base + '/api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'public_info', salon: 'verif' }) });
  const j = await r.json().catch(() => null);
  return !!j && j.ok === false && j.erreur !== 'serveur';
}

(async () => {
  const s = await sauvegarder();
  if (s.faites !== null) return console.log(s.faites + ' sauvegarde(s) faite(s).');
  if (await installee()) {
    console.error('::error::Sauvegarde refusée (HTTP ' + s.code + ') sur une application installée : déploiement arrêté.');
    process.exit(1);
  }
  console.log('::warning::Application pas encore installée ou base injoignable (HTTP ' + s.code + ') : publication sans sauvegarde préalable.');
})().catch(e => { console.error('::error::Site injoignable (' + e.message + ') : déploiement arrêté.'); process.exit(1); });
