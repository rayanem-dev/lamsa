'use strict';
// Construit kit/ à partir de la démonstration (données fictives, aucun prix, aucun numéro personnel).
// Prérequis : base de TEST vide (LAMSA_DB_*), Playwright, python3 + python-pptx. Usage : node tools/kit.js
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');
const qrcode = require('../web/vendor/qrcode.js');
const AIDE = require('../web/js/aide.js');
const T = require('./kit-textes.js');
const R = path.join(__dirname, '..'), K = path.join(R, 'kit'), PORT = 8770, BASE = `http://127.0.0.1:${PORT}/`;
const URL_PUB = 'https://lamsa.jawladev.com/', CONTACT = 'lamsa@jawladev.com';
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(R, 'web/icon-512.png')).toString('base64');
const LG = ['fr', 'en', 'ar'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const qr = (() => { const q = qrcode(0, 'M'); q.addData(URL_PUB); q.make(); return q.createDataURL(8, 8); })();
const PAGES = ['accueil', 'agenda', 'clientes', 'caisse', 'stock', 'prestations'];

const page = (l, corps, css) => `<!doctype html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,"Noto Sans Arabic","Noto Sans",system-ui,sans-serif;color:#1f2a3b}
h1{font-size:22pt}h2{font-size:14pt;color:#8a6131;margin:12pt 0 6pt}p,li{font-size:10.5pt;line-height:1.5}ul{padding-inline-start:16pt}
.logo{width:90pt;border-radius:14pt}.or{color:#8a6131}.centre{text-align:center}${css || ''}</style>${corps}</html>`;

async function captures(nav) {
  const images = {};
  for (const l of LG) {
    const p = await nav.newPage({ viewport: { width: 390, height: 720 }, deviceScaleFactor: 2 });
    await p.route('https://naim.jawladev.com/**', r => r.abort());
    await p.addInitScript(l => { localStorage.setItem('lamsa_lang', l); }, l);
    await p.goto(BASE);
    await p.fill('[name=salon]', 'demo'); await p.fill('[name=identifiant]', 'demo'); await p.fill('[name=mdp]', 'demo');
    await p.click('#vue form button');
    await p.locator('#nav a[href="#agenda"]').waitFor();
    await p.locator('select:has(option[value="ar"])').last().selectOption(l);
    images[l] = {};
    for (const v of PAGES) {
      await p.evaluate(v => { location.hash = v; }, v);
      await p.locator('#vue h1').waitFor(); await p.waitForTimeout(500);
      // ni décor saisonnier, ni bandeau, ni boutons flottants sur les captures
      await p.addStyleTag({ content: '[class^=td-],#installer,.naim-racine,#message,.bdp-prefs,footer,[class^=bdp-foot]{display:none!important}' });
      const fichier = path.join(K, 'captures', `${l}-${v}.jpg`);
      await p.screenshot({ path: fichier, type: 'jpeg', quality: 78 });
      images[l][v] = 'data:image/jpeg;base64,' + fs.readFileSync(fichier).toString('base64');
    }
    await p.close();
  }
  return images;
}

async function pdf(nav, html, fichier, options) {
  const p = await nav.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({ path: path.join(K, fichier), printBackground: true, preferCSSPageSize: true, ...options });
  await p.close();
}

function manuel(l, i, img) {
  const t = T[l];
  const bloc = a => `<section><h2>${esc(a.titre[i])}</h2><p>${esc(a.texte[i])}</p></section>`;
  const partie = (nom, aud) => `<h1 class="saut">${nom}</h1>` + AIDE.filter(a => a.audience === aud).map(bloc).join('');
  return page(l, `<div class="centre couv"><img class="logo" src="${logo}"><h1>${t.manuel}</h1><p class="or">${t.accroche}</p></div>
    <h1 class="saut">${t.ecrans}</h1><div class="grille">${PAGES.map(v => `<figure><img src="${img[v]}"><figcaption>${t.pages[v]}</figcaption></figure>`).join('')}</div>
    ${partie(t.pourTous, 'utilisateur')}${partie(t.pourGerante, 'responsable')}<p class="saut centre"><bdi dir="ltr">${URL_PUB}</bdi><br>${CONTACT}</p>`,
    `@page{size:A4;margin:16mm}.couv{padding-top:200pt}.saut{break-before:page}section{break-inside:avoid}
    .grille{display:grid;grid-template-columns:repeat(3,1fr);gap:10pt}.grille img{width:100%;max-height:100mm;object-fit:cover;object-position:top;border:1px solid #ddd;border-radius:6pt}figcaption{font-size:9pt;text-align:center}`);
}

function flyer(l, img) {
  const t = T[l];
  return page(l, `<div class="face centre"><img class="logo" src="${logo}"><h1>${t.titre}</h1><p class="or">${t.accroche}</p>
    <img class="ecran" src="${img.agenda}"></div>
    <div class="face"><h1>${t.pourquoi}</h1><ul>${t.points.map(x => `<li>${x}</li>`).join('')}</ul>
    <div class="centre"><img class="qr" src="${qr}"><p><b>${t.essai}</b><br><bdi dir="ltr">${URL_PUB}</bdi><br>${CONTACT}</p></div></div>`,
    `@page{size:A5;margin:0}.face{width:148mm;height:209.5mm;padding:12mm;overflow:hidden;break-after:page}.face:last-child{break-after:auto}
    .ecran{width:62mm;margin-top:8mm;border:1px solid #ddd;border-radius:8pt}.qr{width:42mm;margin:8mm 0 3mm}li{margin-bottom:5pt}`);
}

function depliant(l, img) {
  const t = T[l];
  const volet = c => `<div class="volet">${c}</div>`;
  const liste = a => `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const capture = v => `<figure class="centre"><img class="ecran" src="${img[v]}"><figcaption>${t.pages[v]}</figcaption></figure>`;
  return page(l, `<div class="face">${volet(`<h2>${t.pourquoi}</h2>${liste(t.points.slice(0, 4))}`)}
    ${volet(`<div class="centre"><img class="qr" src="${qr}"><p><b>${t.essai}</b><br><bdi dir="ltr">${URL_PUB}</bdi><br>${CONTACT}</p></div>`)}
    ${volet(`<div class="centre"><img class="logo" src="${logo}"><h1>${t.titre}</h1><p class="or">${t.accroche}</p></div>`)}</div>
    <div class="face">${volet(`<h2>${t.pages.agenda}</h2>${capture('agenda')}`)}${volet(`<h2>${t.pages.caisse}</h2>${capture('caisse')}`)}
    ${volet(`<h2>${t.plus}</h2>${liste(t.points.slice(4))}`)}</div>`,
    `@page{size:A4 landscape;margin:0}.face{display:flex;width:297mm;height:209.5mm;break-after:page;overflow:hidden}.face:last-child{break-after:auto}
    .volet{width:99mm;padding:11mm}.ecran{width:62mm;border:1px solid #ddd;border-radius:8pt}.qr{width:45mm;margin:40mm 0 4mm}li{margin-bottom:6pt}figcaption{font-size:9pt}`);
}

function courriels(l) {
  const t = T[l];
  for (const [nom, m] of Object.entries(t.courriels)) {
    const corps = `<!doctype html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${esc(m.objet)}</title>
<body style="margin:0;background:#f7f4ef;font-family:Arial,sans-serif;color:#1f2a3b">
<table role="presentation" width="100%" style="max-width:600px;margin:auto;background:#fff;border-collapse:collapse"><tr><td style="padding:24px;border-bottom:3px solid #c89b62;font-size:22px"><b>Lamsa · لمسة</b></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.6"><p>${t.bonjour}</p><p>${m.intro}</p><ul>${t.points.slice(0, 5).map(x => `<li>${x}</li>`).join('')}</ul><p>${m.fin}</p>
<p style="text-align:center"><a href="https://jawladev.com/#lamsa/essai" style="display:inline-block;background:#1f2a3b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none">${t.essai}</a></p>
<p>JawlaDev · <a href="mailto:${CONTACT}">${CONTACT}</a><br><a href="${URL_PUB}">${URL_PUB}</a></p></td></tr></table></body></html>\n`;
    fs.writeFileSync(path.join(K, 'emails', `${nom}-${l}.html`), corps);
  }
  fs.writeFileSync(path.join(K, 'emails', `message-court-${l}.txt`), `${t.court}\n${URL_PUB}\n`);
}

(async () => {
  for (const d of ['captures', 'emails']) fs.mkdirSync(path.join(K, d), { recursive: true });
  const env = { ...process.env, LAMSA_EDITEUR_MDP: 'mdp-de-test-1', LAMSA_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')) };
  execFileSync('php', ['web/installer.php', 'editeur'], { env, cwd: R });
  const serveur = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', 'web'], { env, cwd: R, stdio: 'ignore' });
  const nav = await chromium.launch();
  try {
    await new Promise(r => setTimeout(r, 700));
    const img = await captures(nav);
    for (const [i, l] of LG.entries()) {
      await pdf(nav, manuel(l, i, img[l]), `manuel-${l}.pdf`);
      await pdf(nav, flyer(l, img[l]), `flyer-A5-${l}.pdf`);
      await pdf(nav, depliant(l, img[l]), `depliant-A4-${l}.pdf`);
      courriels(l);
    }
    const donnees = path.join(env.LAMSA_DATA_DIR, 'textes.json');
    fs.writeFileSync(donnees, JSON.stringify({ textes: T, pages: PAGES, url: URL_PUB, contact: CONTACT }));
    execFileSync('python3', [path.join(__dirname, 'kit-pptx.py'), donnees, K, path.join(R, 'web/icon-512.png')]);
    console.log('kit/ construit.');
  } finally { await nav.close(); serveur.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
