// Caisse, stock, commissions, demandes et attente, statistiques, réglages.
'use strict';
function moisCourant() { return aujourdhui().slice(0, 7); }
var choisi = { jour: aujourdhui(), mois: moisCourant() };
function da(n) { return n + ' ' + t('da'); }
function faire(action, d, apres) { appeler(action, d).then(function () { (apres || rendre)(); message('enregistre'); }).catch(ignorer); }
function selecteur(type, cle) {
  var i = el('input', { type: type, value: choisi[cle], 'aria-label': t(cle), onchange: function () { if (i.value) { choisi[cle] = i.value; rendre(); } } });
  return i;
}
function carte() { return el.apply(null, ['div', { class: 'carte' }].concat([].slice.call(arguments))); }
function rangee(titre, detail, action) {
  return el('div', { class: 'ligne' }, el('div', null, el('strong', null, titre), detail ? el('div', { class: 'doux' }, detail) : null), action || null);
}
function ajout(action, apres) {
  var champs = [].slice.call(arguments, 2);
  return formulaire.apply(null, ['ajouter', function (d) { faire(action, d, apres); }].concat(champs));
}
function nombre(nom, libelle, valeur) { return champ(nom, libelle, { type: 'number', min: '0', value: valeur }); }

// ---------- caisse ----------
PAGES.caisse = function () {
  appeler('caisse_jour', { jour: choisi.jour }).then(function (r) {
    var totaux = carte(el('h2', null, t('cloture')));
    var modes = Object.keys(r.totaux);
    if (!modes.length) totaux.append(el('div', null, da(0)));
    modes.forEach(function (m) { totaux.append(rangee(t('mode_' + m), null, el('strong', null, da(r.totaux[m])))); });
    var liste = carte();
    if (!r.recus.length) liste.append(el('p', null, t('aucun_recu')));
    r.recus.forEach(function (x) {
      liste.append(rangee('N° ' + x.numero + ' · ' + da(x.total), x.quand.slice(11, 16) + ' · ' + t('mode_' + x.mode) + (Number(x.annule) ? ' · ' + t('annule') : ''),
        bouton('voir', function () { recu(x.id); })));
    });
    vue.replaceChildren(el('h1', null, t('caisse')), selecteur('date', 'jour'), ' ', bouton('encaisser', function () { encaisser(); }, 'primaire'), totaux, liste);
  }).catch(ignorer);
};

function recu(id) {
  appeler('recu_lire', { id: id }).then(function (r) {
    var x = r.recu;
    var z = el('div', { class: 'carte recu' }, el('h2', null, moi.salon.nom), el('div', { class: 'doux' }, [r.adresse, r.telephone].filter(Boolean).join(' · ')),
      el('div', null, t('recu') + ' N° ' + x.numero + ' · ' + x.quand.slice(0, 16)), x.cliente_nom ? el('div', null, x.cliente_nom) : null);
    r.lignes.forEach(function (l) { z.append(rangee(l.libelle + (l.qte > 1 ? ' × ' + l.qte : ''), null, el('span', null, da(l.prix * l.qte)))); });
    if (x.remise) z.append(rangee(t('remise'), null, el('span', null, '− ' + da(x.remise))));
    z.append(rangee(t('total'), null, el('strong', null, da(x.total))));
    if (x.acompte) z.append(rangee(t('acompte'), null, el('span', null, '− ' + da(x.acompte))), rangee(t('reste'), null, el('strong', null, da(x.total - x.acompte))));
    z.append(el('div', { class: 'doux' }, t('mode_' + x.mode)));
    if (Number(x.annule)) z.append(el('div', { class: 'erreur' }, t('annule') + ' : ' + x.motif));
    var bloc = el('div', null, z, bouton('imprimer', function () { window.print(); }, 'primaire'), ' ', bouton('retour', rendre));
    if (!Number(x.annule) && moi.utilisateur.role === 'gerante') {
      bloc.append(formulaire('annuler_recu', function (d) { d.id = id; faire('recu_annuler', d, function () { recu(id); }); }, champ('motif', 'motif')));
    }
    vue.replaceChildren(bloc);
  }).catch(ignorer);
}

function encaisser(rdv) {
  appeler('caisse_preparer', rdv ? { rdv: rdv } : {}).then(function (r) {
    var lignes = [], zone = el('div', null), total = el('strong', null, da(0));
    var cliente = liste('cliente', 'cliente', r.clientes, '—'), remise = nombre('remise', 'remise', '');
    var mode = choix('mode', 'mode', ['especes', 'carte', 'virement'], 'mode_');
    var sel = cliente.querySelector('select'), seances = [];
    function calculer() {
      var s = lignes.reduce(function (a, l) { return a + (l.type === 'seance' ? 0 : (Number(l.prix.value) || 0) * (Number(l.qte.value) || 1)); }, 0);
      total.textContent = da(Math.max(0, s - (Number(remise.querySelector('input').value) || 0)));
    }
    function chargerForfaits() {
      seances = [];
      if (!sel.value) return catalogueLignes();
      appeler('forfaits_cliente', { cliente: sel.value }).then(function (f) { seances = f.forfaits; catalogueLignes(); }).catch(ignorer);
    }
    var ajoutZone = el('div', null);
    function catalogueLignes() {
      var s = el('select', { 'aria-label': t('ajouter_ligne') }, el('option', { value: '' }, t('ajouter_ligne')));
      var options = [];
      function groupe(type, titre, elements) {
        if (!elements.length) return;
        var g = el('optgroup', { label: t(titre) });
        elements.forEach(function (x) { g.append(el('option', { value: options.length }, x.nom)); options.push({ type: type, x: x }); });
        s.append(g);
      }
      groupe('prestation', 'prestations', r.prestations);
      groupe('produit', 'produits', r.produits);
      groupe('forfait', 'forfaits', r.forfaits);
      groupe('seance', 'seances_forfait', seances);
      s.addEventListener('change', function () { if (s.value !== '') { var o = options[s.value]; ajouterLigne(o.type, o.x); s.value = ''; } });
      ajoutZone.replaceChildren(s);
    }
    function ajouterLigne(type, x, employee, prix) {
      var l = { type: type, ref: x.id };
      l.prix = el('input', { type: 'number', min: '0', value: prix != null ? prix : (x.prix != null ? x.prix : ''), 'aria-label': t('prix'), placeholder: t('prix'), oninput: calculer });
      l.qte = el('input', { type: 'number', min: '1', value: '1', 'aria-label': t('quantite'), oninput: calculer });
      l.employee = el('select', { 'aria-label': t('employee') }, el('option', { value: '' }, '—'));
      r.employees.forEach(function (e) { l.employee.append(el('option', { value: e.id, selected: e.id === employee ? '' : false }, e.nom)); });
      var bloc = el('div', { class: 'carte' }, rangee(x.nom, type === 'seance' ? t('seance') : null, bouton('retirer', function () {
        lignes.splice(lignes.indexOf(l), 1); bloc.remove(); calculer();
      })));
      if (type !== 'seance') bloc.append(el('div', { class: 'champs' }, l.prix, type === 'produit' ? l.qte : null));
      if (type === 'prestation' || type === 'seance') bloc.append(l.employee);
      lignes.push(l); zone.append(bloc); calculer();
    }
    if (r.rdv) {
      sel.value = r.rdv.cliente;
      r.rdv.lignes.forEach(function (l) {
        var p = r.prestations.find(function (y) { return y.id === l.prestation; });
        if (p) ajouterLigne('prestation', p, r.rdv.employee, l.prix);
      });
    }
    sel.addEventListener('change', chargerForfaits);
    remise.querySelector('input').addEventListener('input', calculer);
    chargerForfaits();
    var f = formulaire('encaisser', function (d) {
      d.rdv = r.rdv ? r.rdv.id : 0;
      d.lignes = lignes.map(function (l) { return { type: l.type, ref: l.ref, qte: l.qte.value, prix: l.prix.value, employee: l.employee.value }; });
      appeler('recu_creer', d).then(function (x) { recu(x.id); }).catch(ignorer);
    }, cliente, ajoutZone, zone, remise, mode,
      r.rdv && r.rdv.acompte ? el('div', null, t('acompte') + ' : ' + da(r.rdv.acompte)) : null,
      el('div', { class: 'ligne' }, el('span', null, t('total')), total));
    vue.replaceChildren(el('h1', null, t('encaisser')), f, bouton('retour', rendre));
  }).catch(ignorer);
}

// ---------- stock et forfaits ----------
PAGES.stock = function () {
  appeler('produits').then(function (r) {
    var gerante = moi.utilisateur.role === 'gerante';
    var liste1 = carte();
    if (!r.produits.length) liste1.append(el('p', null, t('aucun_produit')));
    r.produits.forEach(function (p) {
      var bas = p.quantite <= p.seuil;
      liste1.append(rangee((bas ? '⚠ ' : '') + p.nom, p.quantite + ' ' + p.unite + (p.prix !== null ? ' · ' + da(p.prix) : '') + (bas ? ' · ' + t('stock_bas') : ''),
        gerante ? bouton('retirer', function () { faire('produit_retirer', { id: p.id }); }) : null));
    });
    var bloc = el('div', null, el('h1', null, t('stock')), liste1);
    if (peutGerer() && r.produits.length) bloc.append(formulaire('enregistrer', function (d) { faire('stock_mouvement', d); },
      el('h2', null, t('mouvement')), liste('produit', 'produit', r.produits), choix('type', 'type', ['entree', 'sortie', 'inventaire'], 'mvt_'),
      nombre('quantite', 'quantite', '1'), champ('motif', 'motif')));
    if (gerante) bloc.append(ajout('produit_enregistrer', null, el('h2', null, t('nouveau_produit')), champ('nom', 'nom'), champ('unite', 'unite'),
      nombre('seuil', 'seuil', '1'), nombre('prix', 'prix_vente', '')));
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};

PAGES.forfaits = function () {
  Promise.all([appeler('forfaits'), appeler('catalogue')]).then(function (r) {
    var gerante = moi.utilisateur.role === 'gerante';
    var liste1 = carte();
    if (!r[0].forfaits.length) liste1.append(el('p', null, t('aucun_forfait')));
    r[0].forfaits.forEach(function (f) {
      liste1.append(rangee(f.nom, f.seances + ' × ' + f.prestation_nom + ' · ' + da(f.prix), gerante ? bouton('retirer', function () { faire('forfait_retirer', { id: f.id }); }) : null));
    });
    var bloc = el('div', null, el('h1', null, t('forfaits')), liste1);
    if (gerante && r[1].prestations.length) bloc.append(ajout('forfait_enregistrer', null, champ('nom', 'nom'),
      liste('prestation', 'prestation', r[1].prestations), nombre('seances', 'nombre_seances', '5'), nombre('prix', 'prix', '')));
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};

// ---------- commissions ----------
PAGES.commissions = function () {
  var gerante = moi.utilisateur.role === 'gerante';
  Promise.all([appeler('commissions', { mois: choisi.mois }), gerante ? appeler('commission_reglages') : null]).then(function (r) {
    var tableau = carte();
    if (!r[0].commissions.length) tableau.append(el('p', null, t('aucune_commission')));
    r[0].commissions.forEach(function (c) { tableau.append(rangee(c.nom, t('net') + ' ' + da(c.net), el('strong', null, da(c.commission)))); });
    var bloc = el('div', null, el('h1', null, t('commissions')), selecteur('month', 'mois'), tableau);
    var x = r[1];
    if (x && !moi.salon.demo) {
      var taux = carte(el('h2', null, t('taux_defaut')));
      x.employees.forEach(function (e) {
        var i = el('input', { type: 'number', min: '0', max: '100', value: e.taux, 'aria-label': e.nom + ' %', onchange: function () { faire('commission_taux', { employee: e.id, taux: i.value }); } });
        taux.append(el('div', { class: 'ligne' }, el('span', null, e.nom + ' (%)'), i));
      });
      var regles = carte(el('h2', null, t('exceptions')));
      x.regles.forEach(function (g) {
        regles.append(rangee(g.prestation_nom + ' · ' + (g.employee_nom || t('toutes')), g.type === 'pct' ? g.valeur + ' %' : da(g.valeur),
          bouton('retirer', function () { faire('commission_regle', { employee: g.employee, prestation: g.prestation, valeur: '' }); })));
      });
      bloc.append(taux, regles);
      if (x.prestations.length) bloc.append(ajout('commission_regle', null, liste('prestation', 'prestation', x.prestations),
        liste('employee', 'employee', x.employees, t('toutes')), choix('type', 'type', ['pct', 'fixe'], 'com_'), nombre('valeur', 'valeur', '')));
    }
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};

// ---------- demandes en ligne et liste d'attente ----------
PAGES.demandes = function () {
  Promise.all([appeler('demandes'), appeler('attente'), appeler('catalogue'), appeler('clientes_liste')]).then(function (r) {
    var cat = r[2], dem = el('div', null);
    if (!r[0].demandes.length) dem.append(el('p', { class: 'carte' }, t('aucune_demande')));
    r[0].demandes.forEach(function (d) {
      var emp = liste('employee', 'employee', cat.employees), poste = liste('poste', 'poste', cat.postes, '—');
      dem.append(carte(rangee(d.nom + ' · ' + d.telephone, d.jour + ' ' + d.heure.slice(0, 5) + ' · ' + d.prestation), emp, poste,
        el('div', { class: 'actions' },
          bouton('action_confirme', function () { faire('demande_accepter', { id: d.id, employee: emp.querySelector('select').value, poste: poste.querySelector('select').value }); }, 'primaire'),
          bouton('refuser', function () { faire('demande_refuser', { id: d.id }); }))));
    });
    var att = carte();
    if (!r[1].attente.length) att.append(el('p', null, t('personne_attente')));
    r[1].attente.forEach(function (a) {
      var actions = el('div', { class: 'actions' });
      if (a.telephone) actions.append(el('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer', href: 'https://wa.me/' + numeroWa(a.telephone) }, 'WhatsApp'));
      actions.append(bouton('retirer', function () { faire('attente_retirer', { id: a.id }); }));
      att.append(rangee(a.cliente, [a.jour, a.prestation, a.note].filter(Boolean).join(' · '), actions));
    });
    var bloc = el('div', null, el('h1', null, t('demandes')), dem, el('h2', null, t('liste_attente')), att);
    if (r[3].clientes.length) bloc.append(ajout('attente_ajouter', null, liste('cliente', 'cliente', r[3].clientes),
      liste('prestation', 'prestation', cat.prestations, '—'), champ('jour', 'jour', { type: 'date' }), champ('note', 'note')));
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};

// ---------- statistiques ----------
PAGES.statistiques = function () {
  appeler('statistiques', { mois: choisi.mois }).then(function (s) {
    function chiffre(cle, v) { return carte(el('span', { class: 'doux' }, t(cle)), el('strong', { class: 'chiffre' }, v)); }
    var top = carte(el('h2', null, t('prestations_demandees')));
    s.prestations.forEach(function (p) { top.append(rangee(p.nom, null, el('span', null, String(p.n)))); });
    vue.replaceChildren(el('h1', null, t('statistiques')), selecteur('month', 'mois'),
      chiffre('encaisse', da(s.encaisse)), chiffre('nb_recus', String(s.recus)), chiffre('nb_rdv', String(s.rdv)), chiffre('nb_absences', String(s.absences)), top);
  }).catch(ignorer);
};

// ---------- réglages : horaires, fermetures, réservation, rappels, SMS ----------
var JOURS = [['0', 'dimanche'], ['1', 'lundi'], ['2', 'mardi'], ['3', 'mercredi'], ['4', 'jeudi'], ['5', 'vendredi'], ['6', 'samedi']];
function qrSvg(texte) {
  var q = qrcode(0, 'M'); q.addData(texte); q.make();
  var n = q.getModuleCount(), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), d = '';
  for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
  svg.setAttribute('viewBox', '0 0 ' + (n + 8) + ' ' + (n + 8)); svg.setAttribute('class', 'qr'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR');
  var fond = document.createElementNS(ns, 'rect'); fond.setAttribute('width', '100%'); fond.setAttribute('height', '100%'); fond.setAttribute('fill', '#fff');
  var p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#000');
  svg.append(fond, p);
  return svg;
}
PAGES.reglages = function () {
  appeler('reglages').then(function (r) {
    var h = carte(el('h2', null, t('horaires')), el('div', { class: 'doux' }, t('horaires_aide')));
    JOURS.forEach(function (j) {
      var v = r.horaires[j[0]] || ['', ''];
      h.append(el('div', { class: 'champs jour' }, el('span', null, t(j[1])),
        el('input', { type: 'time', name: 'o' + j[0], value: v[0], 'aria-label': t(j[1]) + ' ' + t('ouverture') }),
        el('input', { type: 'time', name: 'f' + j[0], value: v[1], 'aria-label': t(j[1]) + ' ' + t('fermeture') })));
    });
    var f = formulaire('enregistrer', function (d) { faire('reglages_enregistrer', d); }, h,
      coche('reservation', t('reservation_ouverte'), r.reservation),
      coche('rappels_auto', t('rappels_auto'), r.rappels_auto),
      zoneTexte('acompte_regle', 'acompte_regle', r.acompte_regle),
      el('h2', null, 'SMS'), el('div', { class: 'doux' }, t('sms_aide')),
      coche('sms_actif', t('sms_actif'), r.sms_actif),
      champ('sms_url', 'sms_url', { type: 'url', value: r.sms_url }),
      champ('sms_jeton', 'sms_jeton', { type: 'password', autocomplete: 'off', placeholder: r.sms_jeton_defini ? '••••••' : '' }));
    var ferm = carte(el('h2', null, t('fermetures')));
    r.fermetures.forEach(function (x) {
      ferm.append(rangee(x.debut + (x.fin !== x.debut ? ' → ' + x.fin : ''), x.motif, bouton('retirer', function () { faire('fermeture_retirer', { id: x.id }); })));
    });
    var bloc = el('div', null, el('h1', null, t('reglages')), f, ferm,
      ajout('fermeture_ajouter', null, champ('debut', 'debut', { type: 'date' }), champ('fin', 'fin', { type: 'date' }), champ('motif', 'motif')));
    if (r.reservation) {
      var url = new URL('reserver.html?salon=' + moi.salon.code, location.href).href;
      bloc.append(carte(el('h2', null, t('lien_reservation')), el('a', { href: url, class: 'url' }, url), qrSvg(url), bouton('imprimer', function () { window.print(); })));
    }
    vue.replaceChildren(bloc);
  }).catch(ignorer);
};
