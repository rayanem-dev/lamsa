'use strict';
var LANGUES = ['fr', 'en', 'ar'];
var langue = 'fr';
function t(k) { var p = I18N[k]; return p ? p[LANGUES.indexOf(langue)] : k; }
// Petits textes du pied de page (brique basdepage).
function tPied(x) {
  var k = { 'version': 'version', 'nouveautés': 'nouveautes_pied', 'Actualiser': 'actualiser' }[x];
  // <html lang> est déjà à jour quand basdepage redessine le pied de page.
  var i = LANGUES.indexOf(document.documentElement.lang);
  return k ? I18N[k][i < 0 ? 0 : i] : x;
}
// Construction du DOM sans innerHTML : les données restent du texte.
function el(nom, attrs) {
  var e = document.createElement(nom);
  for (var a in attrs || {}) {
    if (a.slice(0, 2) === 'on') e.addEventListener(a.slice(2), attrs[a]);
    else if (attrs[a] !== false && attrs[a] != null) e.setAttribute(a, attrs[a]);
  }
  for (var i = 2; i < arguments.length; i++) if (arguments[i] != null) e.append(arguments[i]);
  return e;
}
function champ(nom, libelle, attrs) {
  var i = el('input', Object.assign({ name: nom }, attrs || {}));
  return el('label', null, el('span', null, t(libelle)), i);
}
function choix(nom, libelle, valeurs, prefixe, courant) {
  var s = el('select', { name: nom });
  valeurs.forEach(function (v) { s.append(el('option', { value: v, selected: v === courant ? '' : false }, t(prefixe + v))); });
  return el('label', null, el('span', null, t(libelle)), s);
}
function formulaire(bouton, envoyer) {
  var f = el('form', { class: 'carte', novalidate: '' });
  for (var i = 2; i < arguments.length; i++) if (arguments[i] != null) f.append(arguments[i]);
  f.append(el('button', { class: 'primaire', type: 'submit' }, t(bouton)));
  f.addEventListener('submit', function (ev) { ev.preventDefault(); envoyer(Object.fromEntries(new FormData(f))); });
  return f;
}
function message(k, erreur) {
  var m = document.getElementById('message');
  m.textContent = k ? t(k) : '';
  m.className = erreur ? 'erreur' : '';
}
function api(action, donnees, jeton) {
  return fetch('api.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Lamsa-Jeton': jeton || '' },
    body: JSON.stringify(Object.assign({ action: action }, donnees || {}))
  }).then(function (r) { return r.json(); }).catch(function () { return { ok: false, erreur: 'serveur' }; })
    .then(function (r) {
      if (!r.ok) throw new Error(r.erreur === 'lecture_seule' ? 'lecture_seule_erreur' : r.erreur);
      return r;
    });
}
