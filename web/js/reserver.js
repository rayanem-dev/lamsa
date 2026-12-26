// Page publique de réservation : aucun compte, la demande est confirmée par le salon.
'use strict';
var salon = new URLSearchParams(location.search).get('salon') || '';
var vue = document.getElementById('vue'), infos = null, envoyee = false;
function erreur(e) { message(e.message, true); }

function rendre() {
  message('');
  document.getElementById('titre').textContent = infos ? infos.nom : 'LAMSA · لمسة';
  if (!infos) return vue.replaceChildren();
  if (envoyee) return vue.replaceChildren(el('p', { class: 'carte' }, t('demande_envoyee')));
  var presta = el('select', { name: 'prestation' });
  infos.prestations.forEach(function (p) {
    presta.append(el('option', { value: p.id }, p.nom + ' (' + p.duree + ' ' + t('min') + (p.prix !== null ? ' · ' + p.prix + ' ' + t('da') : '') + ')'));
  });
  var jour = el('input', { type: 'date', name: 'jour', min: new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' }) });
  var heure = el('select', { name: 'heure' });
  function creneaux() {
    heure.replaceChildren();
    if (!jour.value) return;
    api('public_creneaux', { salon: salon, jour: jour.value, prestation: presta.value }).then(function (r) {
      message(r.heures.length ? '' : 'aucun_creneau');
      r.heures.forEach(function (h) { heure.append(el('option', { value: h }, h)); });
    }).catch(erreur);
  }
  jour.addEventListener('change', creneaux);
  presta.addEventListener('change', creneaux);
  function etiquette(cle, c) { return el('label', null, el('span', null, t(cle)), c); }
  vue.replaceChildren(el('h1', null, t('reserver')), formulaire('envoyer_demande', function (d) {
    d.salon = salon;
    api('public_demander', d).then(function () { envoyee = true; rendre(); }).catch(erreur);
  }, etiquette('prestation', presta), etiquette('jour', jour), etiquette('heure', heure),
    champ('nom', 'nom', { autocomplete: 'name' }), champ('telephone', 'telephone', { type: 'tel', autocomplete: 'tel' }),
    champ('email', 'email', { type: 'email', autocomplete: 'email' })), el('p', { class: 'doux' }, t('salon_confirme')));
}
function appliquer(l) { langue = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; rendre(); }
BasDePage.monter({
  nom: 'Lamsa', version: '2026.12.26.1', comparer: { urlSite: 'version.json' },
  copyright: '© 2026 JawlaDev — Tous droits réservés', copyrightLien: { texte: 'JawlaDev', href: 'https://jawladev.com' },
  liens: [], actualiser: function () { location.reload(); },
  langues: [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']], cle: 'lamsa', t: tPied, surLangue: appliquer
});
langue = LANGUES.indexOf(document.documentElement.lang) < 0 ? 'fr' : document.documentElement.lang;
api('public_info', { salon: salon }).then(function (r) { infos = r; rendre(); }).catch(erreur);
