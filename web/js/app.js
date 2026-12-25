'use strict';
var VERSION = '2026.12.25.1';
var jeton = localStorage.getItem('lamsa_jeton') || '';
var moi = null;
var vue = document.getElementById('vue');
var nav = document.getElementById('nav');

function appeler(action, donnees) {
  return api(action, donnees, jeton).catch(function (e) {
    if (e.message === 'session') { oublier(); rendre(); }
    message(e.message, true);
    throw e;
  });
}
function oublier() { jeton = ''; moi = null; localStorage.removeItem('lamsa_jeton'); }
function ignorer() {}

function connexion() {
  var essai = el('p', { class: 'centre' }, el('a', { href: 'https://jawladev.com/#lamsa/essai' }, t('essayer')));
  var f = formulaire('se_connecter', function (d) {
    message('');
    api('connexion', d).then(function (r) {
      jeton = r.jeton; localStorage.setItem('lamsa_jeton', jeton); moi = r;
      var l = r.utilisateur.langue;
      if (l !== langue) choisirLangue(l); else rendre();
    }).catch(function (e) { message(e.message, true); });
  },
    el('h1', null, t('connexion')),
    champ('salon', 'code_salon', { autocomplete: 'organization', autocapitalize: 'none' }),
    champ('identifiant', 'identifiant', { autocomplete: 'username', autocapitalize: 'none' }),
    champ('mdp', 'mdp', { type: 'password', autocomplete: 'current-password' }));
  vue.replaceChildren(el('img', { class: 'logo', src: 'icon-512.png', alt: 'Lamsa · لمسة' }), f, essai);
}

function formulaireMdp() {
  return formulaire('enregistrer', function (d) {
    appeler('mot_de_passe', d).then(function () { moi.utilisateur.doit_changer = false; rendre(); message('enregistre'); }).catch(ignorer);
  },
    champ('ancien', 'ancien_mdp_champ', { type: 'password', autocomplete: 'current-password' }),
    champ('nouveau', 'nouveau_mdp', { type: 'password', autocomplete: 'new-password' }));
}

Object.assign(PAGES, {
  equipe: function () {
    appeler('equipe_liste').then(function (r) {
      var liste = el('div', { class: 'carte' });
      r.equipe.forEach(function (u) {
        liste.append(el('div', { class: 'ligne' },
          el('div', null, el('strong', null, u.nom), el('div', { class: 'doux' }, u.identifiant + ' · ' + t('role_' + u.role))),
          el('button', { type: 'button', onclick: function () {
            appeler('equipe_modifier', { id: u.id, actif: !u.actif }).then(rendre).catch(ignorer);
          } }, t(u.actif ? 'desactiver' : 'reactiver'))));
      });
      var f = formulaire('ajouter', function (d) {
        appeler('equipe_ajouter', d).then(function () { rendre(); message('enregistre'); }).catch(ignorer);
      },
        champ('nom', 'nom'), champ('identifiant', 'identifiant', { autocapitalize: 'none', autocomplete: 'off' }),
        choix('role', 'role', ['employee', 'reception', 'gerante'], 'role_'),
        champ('mdp', 'mdp_provisoire', { type: 'password', autocomplete: 'new-password' }));
      vue.replaceChildren(el('h1', null, t('equipe')), liste, f);
    }).catch(ignorer);
  },
  salon: function () {
    appeler('salon_lire').then(function (s) {
      var f = formulaire('enregistrer', function (d) {
        appeler('salon_enregistrer', d).then(function () { moi.salon.nom = d.nom; rendre(); message('enregistre'); }).catch(ignorer);
      }, champ('nom', 'nom', { value: s.nom }), champ('telephone', 'telephone', { value: s.telephone, type: 'tel' }),
        champ('adresse', 'adresse', { value: s.adresse }));
      var espaces = formulaire('ajouter', function (d) { appeler('espace_ajouter', d).then(rendre).catch(ignorer); },
        el('h2', null, t('espaces')));
      s.espaces.forEach(function (e) {
        espaces.insertBefore(el('div', { class: 'ligne' }, el('div', null, e.nom),
          el('button', { type: 'button', onclick: function () { appeler('espace_retirer', { id: e.id }).then(rendre).catch(ignorer); } }, t('retirer'))), espaces.lastChild);
      });
      espaces.insertBefore(champ('nom', 'nom'), espaces.lastChild);
      vue.replaceChildren(el('h1', null, t('salon')), f, espaces);
    }).catch(ignorer);
  },
  compte: function () {
    vue.replaceChildren(el('h1', null, t('compte')),
      el('p', { class: 'doux' }, moi.utilisateur.identifiant + ' · ' + t('role_' + moi.utilisateur.role)),
      formulaireMdp(),
      el('button', { type: 'button', onclick: function () {
        appeler('deconnexion').catch(ignorer).finally(function () { oublier(); location.hash = ''; rendre(); });
      } }, t('deconnexion')));
  }
});

function sauvegarderFichier(r) {
  var octets = Uint8Array.from(atob(r.base64), function (c) { return c.charCodeAt(0); });
  var url = URL.createObjectURL(new Blob([octets], { type: r.mime }));
  el('a', { href: url, download: r.nom }).click();
  URL.revokeObjectURL(url);
}

PAGES.sauvegardes = function () {
  appeler('sauvegardes_liste').then(function (r) {
    var liste = el('div', { class: 'carte' });
    if (!r.sauvegardes.length) liste.append(el('p', null, t('aucune_sauvegarde')));
    r.sauvegardes.forEach(function (s) {
      liste.append(el('div', { class: 'ligne' },
        el('div', null, el('strong', null, new Date(s.date).toLocaleString(langue === 'ar' ? 'ar-DZ' : langue)),
          el('div', { class: 'doux' }, t('type_' + s.type))),
        el('span', { class: 'actions' },
          el('button', { type: 'button', onclick: function () { appeler('sauvegarde_telecharger', { id: s.id }).then(sauvegarderFichier).catch(ignorer); } }, t('telecharger')),
          el('button', { type: 'button', onclick: function () { confirmer(s.id); } }, t('restaurer')))));
    });
    var creer = el('button', { type: 'button', class: 'primaire', onclick: function () {
      appeler('sauvegarde_creer').then(function () { rendre(); }).catch(ignorer);
    } }, t('sauvegarder'));
    var zone = el('div', null);
    function confirmer(id) {
      zone.replaceChildren(formulaire('restaurer', function (d) {
        appeler('sauvegarde_restaurer', { id: id, confirme: d.confirme }).then(function () { oublier(); location.hash = ''; rendre(); message('restaure'); }).catch(ignorer);
      }, champ('confirme', 'retaper_nom', { autocomplete: 'off' })));
      zone.scrollIntoView();
    }
    vue.replaceChildren(el('h1', null, t('sauvegardes')), creer, zone, liste);
  }).catch(ignorer);
};

// Aide intégrée (#aide, #aide/<id>) : les mêmes passages que naim-kb.json, ouverte avec ou sans connexion.
function aide(id) {
  var i = LANGUES.indexOf(langue);
  var bloc = el('div', null, el('h1', null, t('aide')));
  AIDE.forEach(function (a) {
    bloc.append(el('details', { class: 'carte', id: a.id, open: a.id === id ? '' : false },
      el('summary', null, a.titre[i]), el('p', null, a.texte[i])));
  });
  vue.replaceChildren(bloc);
}

// Lien reçu par e-mail : #invitation=<secret>.
function invitation(secret) {
  vue.replaceChildren(formulaire('enregistrer', function (d) {
    api('invitation', { invitation: secret, nouveau: d.nouveau }).then(function (r) {
      history.replaceState(null, '', location.pathname);
      connexion();
      vue.querySelector('[name=salon]').value = r.salon;
      vue.querySelector('[name=identifiant]').value = r.identifiant;
      message('compte_pret');
    }).catch(function (e) { message(e.message, true); });
  }, el('p', null, t('bienvenue')), champ('nouveau', 'nouveau_mdp', { type: 'password', autocomplete: 'new-password' })));
}

function nouveautes() {
  fetch('nouveautes.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (n) {
    var bloc = el('div', null, el('h1', null, t('nouveautes')));
    n.versions.forEach(function (v) {
      var ul = el('ul', null);
      v[langue].forEach(function (p) { ul.append(el('li', null, p)); });
      bloc.append(el('div', { class: 'carte' }, el('strong', null, v.version), ul));
    });
    vue.replaceChildren(bloc);
  });
}

function rendre() {
  message('');
  nav.replaceChildren();
  document.getElementById('titre').textContent = moi ? moi.salon.nom : 'LAMSA · لمسة';
  if (location.hash === '#nouveautes') return nouveautes();
  if (location.hash.indexOf('#aide') === 0) {
    nav.append(el('a', { href: '#accueil' }, t(moi ? 'accueil' : 'connexion')));
    return aide(location.hash.slice(6));
  }
  if (location.hash.indexOf('#invitation=') === 0) return invitation(location.hash.slice(12));
  if (!moi) return connexion();
  if (moi.utilisateur.doit_changer) return vue.replaceChildren(el('p', { class: 'carte' }, t('changer_mdp')), formulaireMdp());
  var role = moi.utilisateur.role;
  var pages = ['accueil', 'agenda'].concat(role !== 'employee' ? ['demandes', 'caisse'] : [], ['clientes', 'prestations', 'forfaits', 'stock', 'commissions'],
    role === 'gerante' ? ['statistiques', 'equipe', 'salon', 'reglages'] : [],
    role === 'gerante' && !moi.salon.demo ? ['sauvegardes'] : [], ['compte']);
  var page = location.hash.slice(1);
  if (pages.indexOf(page) < 0) page = 'accueil';
  pages.forEach(function (p) { nav.append(el('a', { href: '#' + p, 'aria-current': p === page ? 'page' : false }, t(p))); });
  nav.append(el('a', { href: '#aide' }, t('aide')));
  if (moi.salon.lecture_seule) message('lecture_seule', true);
  else if (moi.salon.demo) message('mode_demo');
  PAGES[page]();
}

function choisirLangue(l) {
  // Passe par basdepage pour que le sélecteur, le sens de lecture et le stockage restent d'accord.
  appliquerLangue(l);
  BasDePage.maj({ langue: l });
}
function appliquerLangue(l) {
  langue = l;
  document.documentElement.lang = l;
  document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
  BoutonInstaller.maj({ langue: l });
  ThemeDynamique.maj({ langue: l });
  rendre();
}

BasDePage.monter({
  nom: 'Lamsa', version: VERSION, versionLien: '#nouveautes', comparer: { urlSite: 'version.json' },
  copyright: '© 2026 JawlaDev — Tous droits réservés',
  copyrightLien: { texte: 'JawlaDev', href: 'https://jawladev.com' },
  liens: [], actualiser: function () { location.reload(); },
  langues: [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']], cle: 'lamsa', t: tPied,
  surLangue: function (code) { appliquerLangue(code); if (moi) api('langue', { langue: code }, jeton).catch(ignorer); }
});
BoutonInstaller.monter({ cible: '#installer', icone: 'icons/icon-192.png', serviceWorker: 'sw.js' });
ThemeDynamique.monter({ mode: 'travail', entete: '#entete' });
Naim.monter({ app: 'lamsa', nomApp: 'Lamsa' });
window.addEventListener('hashchange', rendre);

langue = LANGUES.indexOf(document.documentElement.lang) < 0 ? 'fr' : document.documentElement.lang;
if (jeton) appeler('moi').then(function (r) { moi = r; rendre(); }).catch(function () { rendre(); });
else rendre();
