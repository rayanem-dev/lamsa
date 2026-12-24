'use strict';
var jeton = sessionStorage.getItem('lamsa_editeur') || '';
var vue = document.getElementById('vue');
function echec(e) { if (e.message === 'session') { jeton = ''; sessionStorage.removeItem('lamsa_editeur'); rendre(); } message(e.message, true); }

function rendre() {
  message('');
  document.getElementById('titre').textContent = t('console');
  if (!jeton) {
    return vue.replaceChildren(formulaire('se_connecter', function (d) {
      api('editeur_connexion', d).then(function (r) { jeton = r.jeton; sessionStorage.setItem('lamsa_editeur', jeton); rendre(); }).catch(echec);
    }, champ('identifiant', 'identifiant', { autocomplete: 'username' }), champ('mdp', 'mdp', { type: 'password', autocomplete: 'current-password' })));
  }
  api('editeur_salons', {}, jeton).then(function (r) {
    var bloc = el('div', null, el('h1', null, t('salons')));
    r.salons.forEach(function (s) {
      bloc.append(formulaire('enregistrer', function (d) {
        d.code = s.code;
        api('editeur_licence', d, jeton).then(function () { rendre(); }).catch(echec);
      }, el('strong', null, s.nom + ' (' + s.code + ')'),
        choix('statut', 'statut', ['essai', 'actif', 'grace', 'suspendu'], 'statut_', s.statut),
        champ('fin', 'fin_licence', { type: 'date', value: s.fin || '' })));
    });
    vue.replaceChildren(bloc, el('h2', null, t('creer_salon')), formulaire('ajouter', function (d) {
      api('editeur_creer', d, jeton).then(function () { rendre(); }).catch(echec);
    }, champ('nom', 'nom'), champ('code', 'code_regle', { autocapitalize: 'none' }),
      champ('identifiant', 'identifiant_gerante', { autocapitalize: 'none', autocomplete: 'off' }),
      champ('mdp', 'mdp_provisoire', { type: 'password', autocomplete: 'new-password' }),
      champ('base', 'base_propre', { autocomplete: 'off' })));
  }).catch(echec);
}
function appliquer(l) { langue = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; rendre(); }
BasDePage.monter({
  nom: 'Lamsa', version: '2026.12.24.1', comparer: { urlSite: 'version.json' },
  copyright: '© 2026 JawlaDev — Tous droits réservés', copyrightLien: { texte: 'JawlaDev', href: 'https://jawladev.com' },
  liens: [], actualiser: function () { location.reload(); },
  langues: [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']], cle: 'lamsa', t: tPied, surLangue: appliquer
});
langue = LANGUES.indexOf(document.documentElement.lang) < 0 ? 'fr' : document.documentElement.lang;
rendre();
