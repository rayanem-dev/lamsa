'use strict';
// Demande une sauvegarde de tous les espaces avant un déploiement. Premier déploiement (site absent) : on continue.
const crypto = require('crypto');
const chemin = '/jawla-admin/v1/sauvegarde', corps = JSON.stringify({ espace: 'tous', type: 'manuelle' });
const t = String(Math.floor(Date.now() / 1000)), n = crypto.randomBytes(16).toString('hex');
const sig = crypto.createHmac('sha256', process.env.JAWLA_ADMIN_KEY)
  .update(['POST', chemin, t, n, crypto.createHash('sha256').update(corps).digest('hex')].join('\n')).digest('hex');
fetch('https://lamsa.jawladev.com' + chemin, { method: 'POST', body: corps, redirect: 'error',
  headers: { 'X-JD-Time': t, 'X-JD-Nonce': n, 'X-JD-Sig': sig, 'X-JD-Idem': crypto.randomBytes(16).toString('hex') } })
  .then(async r => {
    if (r.status === 404) return console.log('Premier déploiement : rien à sauvegarder.');
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok || j.echecs.length) { console.error('Sauvegarde refusée (HTTP ' + r.status + ') : déploiement arrêté.'); process.exit(1); }
    console.log(j.sauvegardes.length + ' sauvegarde(s) faite(s).');
  })
  .catch(e => { console.error('Site injoignable (' + e.message + ') : déploiement arrêté.'); process.exit(1); });
