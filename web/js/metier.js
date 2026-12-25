// Agenda, clientes et prestations.
'use strict';
function aujourdhui() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' }); }
var jourChoisi = aujourdhui();
function peutGerer() { return moi.utilisateur.role !== 'employee'; }
function bouton(cle, action, classe) { return el('button', { type: 'button', class: classe || false, onclick: action }, t(cle)); }
function liste(nom, libelle, elements, premier) {
  var s = el('select', { name: nom });
  if (premier !== undefined) s.append(el('option', { value: '' }, premier));
  elements.forEach(function (x) { s.append(el('option', { value: x.id }, x.nom)); });
  return el('label', null, el('span', null, t(libelle)), s);
}
function zoneTexte(nom, libelle, valeur) {
  var z = el('textarea', { name: nom, rows: '2' });
  z.value = valeur || '';
  return el('label', null, el('span', null, t(libelle)), z);
}
function coche(nom, texte, cochee, valeur) {
  return el('label', { class: 'coche' }, el('input', { type: 'checkbox', name: nom, value: valeur || '1', checked: cochee ? '' : false }), el('span', null, texte));
}
// Numéro algérien vers le format international de wa.me.
function numeroWa(tel) {
  var n = tel.replace(/[^\d+]/g, '').replace(/^\+|^00/, '');
  return n.charAt(0) === '0' ? '213' + n.slice(1) : n;
}
function lienWa(r) {
  var texte = t('rappel_texte').replace('{nom}', r.cliente_nom).replace('{quand}', r.debut.slice(8, 10) + '/' + r.debut.slice(5, 7) + ' ' + r.debut.slice(11, 16)).replace('{salon}', moi.salon.nom);
  return el('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer', href: 'https://wa.me/' + numeroWa(r.telephone) + '?text=' + encodeURIComponent(texte) }, 'WhatsApp');
}

var PAGES = {};
PAGES.agenda = function () {
  appeler('agenda', { jour: jourChoisi }).then(function (r) {
    var date = el('input', { type: 'date', value: jourChoisi, 'aria-label': t('jour'), onchange: function () { if (date.value) { jourChoisi = date.value; rendre(); } } });
    var bloc = el('div', null, el('h1', null, t('agenda')), date);
    if (peutGerer()) bloc.append(' ', bouton('nouveau_rdv', nouveauRdv, 'primaire'));
    if (!r.rendezvous.length) bloc.append(el('p', { class: 'carte' }, t('aucun_rdv')));
    r.rendezvous.forEach(function (x) {
      var c = el('div', { class: 'carte rdv statut-' + x.statut },
        el('div', { class: 'ligne' }, el('strong', null, x.debut.slice(11, 16) + ' – ' + x.fin.slice(11, 16)), el('span', { class: 'doux' }, t('rdv_' + x.statut))),
        el('div', null, x.cliente_nom + ' · ' + x.prestations),
        el('div', { class: 'doux' }, x.employee_nom + (x.poste_nom ? ' · ' + x.poste_nom : '') + (x.note ? ' · ' + x.note : '') + (x.acompte ? ' · ' + t('acompte') + ' ' + x.acompte + ' ' + t('da') : '')));
      if (x.allergies) c.append(el('div', { class: 'erreur' }, '⚠ ' + x.allergies));
      if (peutGerer() && (x.statut === 'prevu' || x.statut === 'confirme')) {
        var actions = el('div', { class: 'actions' });
        (x.statut === 'prevu' ? ['confirme', 'fait', 'absent', 'annule'] : ['fait', 'absent', 'annule']).forEach(function (s) {
          actions.append(bouton('action_' + s, function () { appeler('rdv_statut', { id: x.id, statut: s }).then(rendre).catch(ignorer); }));
        });
        actions.append(bouton('encaisser', function () { encaisser(x.id); }, 'primaire'), bouton('action_acompte', function () {
          var v = prompt(t('montant'), x.acompte || '');
          if (v !== null) appeler('acompte', { id: x.id, montant: v }).then(rendre).catch(ignorer);
        }));
        if (x.rappels && x.telephone) actions.append(lienWa(x));
        if (x.rappels && x.email && !moi.salon.demo) actions.append(bouton('rappel_email', function () {
          appeler('rdv_rappel_email', { id: x.id }).then(function () { message('envoye'); }).catch(ignorer);
        }));
        c.append(actions);
      }
      bloc.append(c);
    });
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};

function nouveauRdv() {
  Promise.all([appeler('catalogue'), appeler('clientes_liste')]).then(function (r) {
    var cat = r[0], clientes = r[1].clientes;
    if (!cat.prestations.length || !clientes.length) return message('rdv_prerequis', true);
    var prestations = el('fieldset', null, el('legend', null, t('prestations')));
    cat.prestations.forEach(function (p) { prestations.append(coche('prestation', p.nom + ' (' + p.duree + ' ' + t('min') + ')', false, p.id)); });
    var f = formulaire('enregistrer', function () {
      var fd = new FormData(f);
      var d = Object.fromEntries(fd);
      d.prestations = fd.getAll('prestation');
      appeler('rdv_creer', d).then(function () { jourChoisi = d.jour; rendre(); message('enregistre'); }).catch(ignorer);
    },
      liste('cliente', 'cliente', clientes), prestations,
      liste('employee', 'employee', cat.employees), liste('poste', 'poste', cat.postes, '—'),
      champ('jour', 'jour', { type: 'date', value: jourChoisi }), champ('heure', 'heure', { type: 'time', value: '09:00' }),
      champ('note', 'note'));
    vue.replaceChildren(el('h1', null, t('nouveau_rdv')), f, bouton('retour', rendre));
  }).catch(ignorer);
}

PAGES.clientes = function () {
  var resultats = el('div', null);
  function chercher(q) {
    appeler('clientes_liste', { recherche: q }).then(function (r) {
      resultats.replaceChildren();
      if (!r.clientes.length) resultats.append(el('p', { class: 'carte' }, t('aucune_cliente')));
      r.clientes.forEach(function (c) {
        resultats.append(el('button', { type: 'button', class: 'carte ligne', onclick: function () { fiche(c.id); } },
          el('span', null, (Number(c.alerte) ? '⚠ ' : '') + c.nom), el('span', { class: 'doux' }, c.telephone)));
      });
    }).catch(ignorer);
  }
  var rech = el('input', { type: 'search', placeholder: t('rechercher'), 'aria-label': t('rechercher'), oninput: function () { chercher(rech.value); } });
  var bloc = el('div', null, el('h1', null, t('clientes')), rech);
  if (peutGerer()) bloc.append(' ', bouton('nouvelle_cliente', function () { formCliente({}, []); }, 'primaire'));
  bloc.append(resultats);
  vue.replaceChildren(bloc);
  chercher('');
};

function fiche(id) {
  appeler('cliente_lire', { id: id }).then(function (r) { formCliente(r.cliente, r.historique); }).catch(ignorer);
}
function formCliente(c, historique) {
  var bloc = el('div', null, el('h1', null, c.id ? c.nom : t('nouvelle_cliente')));
  if (peutGerer()) {
    bloc.append(formulaire('enregistrer', function (d) {
      if (c.id) d.id = c.id;
      appeler('cliente_enregistrer', d).then(function (r) { fiche(r.id); message('enregistre'); }).catch(ignorer);
    },
      champ('nom', 'nom', { value: c.nom }), champ('telephone', 'telephone', { type: 'tel', value: c.telephone }),
      champ('email', 'email', { type: 'email', value: c.email }), zoneTexte('preferences', 'preferences', c.preferences),
      zoneTexte('allergies', 'allergies', c.allergies), zoneTexte('notes', 'note', c.notes),
      coche('rappels', t('accepte_rappels'), Number(c.rappels))));
  } else {
    bloc.append(el('div', { class: 'carte' }, el('div', null, c.telephone), el('div', null, c.preferences),
      c.allergies ? el('div', { class: 'erreur' }, '⚠ ' + c.allergies) : null, el('div', null, c.notes)));
  }
  if (historique.length) {
    var h = el('div', { class: 'carte' }, el('h2', null, t('historique')));
    historique.forEach(function (x) {
      h.append(el('div', null, x.debut.slice(0, 10) + ' · ' + x.prestations + ' · ' + t('rdv_' + x.statut)));
    });
    bloc.append(h);
  }
  bloc.append(bouton('retour', rendre));
  if (c.id && moi.utilisateur.role === 'gerante') bloc.append(' ', bouton('effacer', function () {
    if (confirm(t('effacer_confirme'))) appeler('cliente_effacer', { id: c.id }).then(rendre).catch(ignorer);
  }));
  vue.replaceChildren(bloc);
}

PAGES.prestations = function () {
  appeler('catalogue').then(function (cat) {
    return appeler('salon_lire').then(function (salon) {
      var bloc = el('div', null, el('h1', null, t('prestations')));
      var gerante = moi.utilisateur.role === 'gerante';
      var liste1 = el('div', { class: 'carte' });
      if (!cat.prestations.length) liste1.append(el('p', null, t('aucune_prestation')));
      cat.prestations.forEach(function (p) {
        var detail = t('cat_' + p.categorie) + ' · ' + p.duree + ' ' + t('min') + (Number(p.pose) ? ' · ' + t('pose_court') + ' ' + p.pose : '') + (p.prix !== null ? ' · ' + p.prix + ' ' + t('da') : '');
        liste1.append(el('div', { class: 'ligne' }, el('div', null, el('strong', null, p.nom), el('div', { class: 'doux' }, detail)),
          gerante ? bouton('retirer', function () { appeler('prestation_retirer', { id: p.id }).then(rendre).catch(ignorer); }) : null));
      });
      bloc.append(liste1);
      if (gerante) {
        bloc.append(formulaire('ajouter', function (d) { appeler('prestation_enregistrer', d).then(function () { rendre(); message('enregistre'); }).catch(ignorer); },
          champ('nom', 'nom'), choix('categorie', 'categorie', ['coiffure', 'esthetique', 'onglerie', 'maquillage'], 'cat_'),
          champ('duree', 'duree', { type: 'number', min: '5', step: '5', value: '30' }),
          champ('pose_debut', 'pose_debut', { type: 'number', min: '0', step: '5' }),
          champ('pose', 'pose_duree', { type: 'number', min: '0', step: '5' }),
          champ('prix', 'prix', { type: 'number', min: '0' })));
        var postes = el('div', { class: 'carte' }, el('h2', null, t('postes')));
        cat.postes.forEach(function (p) {
          postes.append(el('div', { class: 'ligne' }, el('div', null, p.nom + (p.espace_nom ? ' · ' + p.espace_nom : '')),
            bouton('retirer', function () { appeler('poste_retirer', { id: p.id }).then(rendre).catch(ignorer); })));
        });
        bloc.append(postes, formulaire('ajouter', function (d) { appeler('poste_ajouter', d).then(rendre).catch(ignorer); },
          champ('nom', 'poste'), liste('espace', 'espace', salon.espaces, '—')));
      }
      vue.replaceChildren(bloc);
    });
  }).catch(ignorer);
};

PAGES.accueil = function () {
  appeler('agenda', { jour: aujourdhui() }).then(function (r) {
    var n = r.rendezvous.filter(function (x) { return x.statut === 'prevu' || x.statut === 'confirme'; }).length;
    vue.replaceChildren(el('h1', null, t('bonjour') + ' ' + moi.utilisateur.nom),
      el('a', { class: 'carte', href: '#agenda' }, el('span', { class: 'doux' }, t('rdv_du_jour')), el('strong', { class: 'chiffre' }, String(n))));
  }).catch(ignorer);
};
