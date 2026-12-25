'use strict';
// Parcours navigateur (Playwright) sur une base de TEST neuve : FR / EN / AR, clair / sombre, 390 px.
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');
const PORT = 8766, BASE = `http://127.0.0.1:${PORT}/`;
const MDP = 'mdp-de-test-1', NEUF = 'mdp-de-test-2', PHOTOS = process.env.PHOTOS || '';

async function controle(page, ou) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    const pb = await page.evaluate(() => {
      const fixes = [...document.querySelectorAll('body *')].filter(e => {
        const s = getComputedStyle(e), r = e.getBoundingClientRect();
        return ['fixed', 'sticky'].includes(s.position) && s.pointerEvents !== 'none' && s.visibility !== 'hidden' && r.width && r.height;
      });
      const chev = [];
      fixes.forEach((a, i) => fixes.slice(i + 1).forEach(b => {
        if (a.contains(b) || b.contains(a)) return;
        const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        if (x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) chev.push(a.className + ' / ' + b.className);
      }));
      // En bas de page, le bouton de Naïm ne cache aucun lien ni bouton.
      window.scrollTo(0, document.documentElement.scrollHeight);
      const n = document.querySelector('.naim-bouton');
      if (n) {
        const x = n.getBoundingClientRect();
        document.querySelectorAll('a, #vue button, input, select').forEach(e => {
          if (e.closest('.naim-racine')) return;
          const y = e.getBoundingClientRect();
          if (y.width && x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) chev.push('naim cache ' + (e.textContent || e.name));
        });
      }
      return { large: document.documentElement.scrollWidth > innerWidth, chev };
    });
    assert(!pb.large, ou + ' : défilement horizontal');
    assert.deepStrictEqual(pb.chev, [], ou + ' : éléments flottants superposés');
  }
}

(async () => {
  execFileSync('php', ['web/installer.php', 'editeur'], { env: { ...process.env, LAMSA_EDITEUR_MDP: MDP } });
  const serveur = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', 'web'], { stdio: 'ignore' });
  const nav = await chromium.launch();
  try {
    await new Promise(r => setTimeout(r, 700));
    const page = await nav.newPage({ viewport: { width: 390, height: 780 } });
    const erreurs = [];
    await page.route('https://naim.jawladev.com/**', r => r.abort()); // aucun appel extérieur pendant les tests
    page.on('pageerror', e => erreurs.push(e.message));
    // themedynamique.json est facultatif (interrupteur posé par le propriétaire) : son absence est normale.
    page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/themedynamique.json')) erreurs.push(r.status() + ' ' + r.url()); });
    const photo = async n => { if (PHOTOS) await page.screenshot({ path: `${PHOTOS}/${n}.png` }); };

    await page.goto(BASE + 'admin.html');
    await page.fill('[name=identifiant]', 'editeur'); await page.fill('[name=mdp]', MDP);
    await page.click('form button');
    const creer = page.locator('form').last();
    await creer.locator('[name=nom]').fill('Salon de test'); await creer.locator('[name=code]').fill('gamma');
    await creer.locator('[name=identifiant]').fill('gerante'); await creer.locator('[name=mdp]').fill(MDP);
    await creer.locator('button').click();
    await page.getByText('Salon de test (gamma)').waitFor();
    await controle(page, 'console éditeur');

    await page.goto(BASE);
    await page.locator('[name=salon]').waitFor();
    assert(await page.getByRole('link', { name: /Essayer gratuitement/ }).count(), 'lien d’essai absent');
    await controle(page, 'connexion'); await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await photo('connexion');
    await page.fill('[name=salon]', 'gamma'); await page.fill('[name=identifiant]', 'gerante'); await page.fill('[name=mdp]', MDP);
    await page.click('#vue form button');
    await page.locator('[name=ancien]').waitFor(); await controle(page, 'changement imposé');
    await page.fill('[name=ancien]', MDP); await page.fill('[name=nouveau]', NEUF);
    await page.click('#vue form button');
    await page.locator('#nav a[href="#equipe"]').waitFor();

    for (const l of ['fr', 'en', 'ar']) {
      await page.locator(`select:has(option[value="ar"])`).last().selectOption(l);
      for (const p of ['accueil', 'agenda', 'demandes', 'caisse', 'clientes', 'prestations', 'forfaits', 'stock', 'commissions', 'statistiques', 'reglages', 'equipe', 'salon', 'sauvegardes', 'compte', 'aide', 'nouveautes']) {
        await page.evaluate(p => { location.hash = p; }, p);
        await page.waitForTimeout(350);
        assert(await page.locator('#vue > *').count(), p + ' vide');
        await controle(page, l + ' ' + p);
      }
      assert.strictEqual(await page.getAttribute('html', 'dir'), l === 'ar' ? 'rtl' : 'ltr');
      const pied = { fr: 'nouveautés', en: 'what’s new', ar: 'الجديد' }[l];
      assert((await page.locator('body').innerText()).includes(pied), l + ' : pied de page non traduit');
    }
    assert(await page.locator('.naim-bouton').count(), 'Naïm absent');
    // parcours métier à l'écran, en français
    await page.locator(`select:has(option[value="ar"])`).last().selectOption('fr');
    const aller = async p => { await page.evaluate(p => { location.hash = p; }, p); await page.locator('#vue h1').waitFor(); await page.waitForTimeout(300); };
    await aller('prestations');
    const presta = page.locator('#vue form').first();
    await presta.locator('[name=nom]').fill('Coupe'); await presta.locator('button').click();
    await page.locator('#vue strong', { hasText: 'Coupe' }).waitFor();
    await aller('clientes');
    await page.getByRole('button', { name: 'Nouvelle cliente' }).click();
    await page.fill('#vue [name=nom]', 'Cliente exemple'); await page.fill('#vue [name=telephone]', '0500000000');
    await page.check('#vue [name=rappels]'); await page.click('#vue form button');
    await page.locator('#vue h1', { hasText: 'Cliente exemple' }).waitFor();
    await controle(page, 'fiche cliente');
    await aller('agenda');
    await page.getByRole('button', { name: 'Nouveau rendez-vous' }).click();
    await page.check('#vue [name=prestation]'); await controle(page, 'nouveau rendez-vous');
    await page.click('#vue form button');
    await page.locator('.rdv').waitFor();
    assert((await page.getAttribute('a.btn', 'href')).startsWith('https://wa.me/213500000000'), 'lien WhatsApp');
    await controle(page, 'agenda avec un rendez-vous');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; window.scrollTo(0, 0); });
    await photo('agenda');
    // encaissement du rendez-vous, puis réservation en ligne
    await page.getByRole('button', { name: 'Encaisser' }).click();
    await page.locator('#vue input[placeholder]').first().fill('1000');
    await controle(page, 'encaissement');
    await page.locator('#vue form button[type=submit]').click();
    await page.locator('.recu').waitFor(); await controle(page, 'reçu'); await photo('recu');
    await aller('reglages');
    for (let j = 0; j < 7; j++) { await page.fill(`[name=o${j}]`, '09:00'); await page.fill(`[name=f${j}]`, '18:00'); }
    await page.check('[name=reservation]'); await page.locator('#vue form').first().locator('button[type=submit]').click();
    await page.locator('.qr').waitFor(); await controle(page, 'réglages avec QR');
    const lien = await page.locator('a.url').getAttribute('href');
    const publique = await nav.newPage({ viewport: { width: 390, height: 780 } });
    publique.on('pageerror', e => erreurs.push(e.message));
    await publique.goto(lien);
    await publique.locator('[name=jour]').waitFor();
    const demain = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' });
    await publique.fill('[name=jour]', demain);
    await publique.locator('[name=heure] option').first().waitFor({ state: 'attached' });
    await publique.fill('[name=nom]', 'Visiteuse'); await publique.fill('[name=telephone]', '0500000001');
    for (const l of ['fr', 'en', 'ar']) { await publique.locator(`select:has(option[value="ar"])`).last().selectOption(l); await controle(publique, 'réservation ' + l); }
    if (PHOTOS) await publique.screenshot({ path: `${PHOTOS}/reserver.png` });
    await publique.fill('[name=jour]', demain); await publique.locator('[name=heure] option').first().waitFor({ state: 'attached' });
    await publique.fill('[name=nom]', 'Visiteuse'); await publique.fill('[name=telephone]', '0500000001');
    await publique.locator('#vue form button').click();
    await publique.locator('p.carte').waitFor(); await publique.close();
    await aller('demandes');
    await page.getByRole('button', { name: 'Confirmer' }).waitFor(); await controle(page, 'demandes');
    await page.locator(`select:has(option[value="ar"])`).last().selectOption('ar');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; location.hash = 'sauvegardes'; });
    await page.waitForTimeout(350);
    await page.locator('#vue .primaire').click();
    await page.locator('.actions').first().waitFor();
    await controle(page, 'sauvegardes avec une ligne');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await photo('sauvegardes-ar');
    // réception et employée (démo) : chaque écran de leur menu, dans les trois langues
    for (const compte of ['demo-reception', 'demo-employee']) {
      const p = await nav.newPage({ viewport: { width: 390, height: 780 } });
      await p.route('https://naim.jawladev.com/**', r => r.abort());
      p.on('pageerror', e => erreurs.push(e.message));
      p.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/themedynamique.json')) erreurs.push(compte + ' ' + r.status() + ' ' + r.url()); });
      await p.goto(BASE);
      await p.fill('[name=salon]', 'demo'); await p.fill('[name=identifiant]', compte); await p.fill('[name=mdp]', 'demo');
      await p.click('#vue form button');
      await p.locator('#nav a[href="#agenda"]').waitFor();
      const menu = await p.locator('#nav a').evaluateAll(a => a.map(x => x.getAttribute('href').slice(1)));
      for (const interdit of ['equipe', 'reglages', 'statistiques', 'sauvegardes']) assert(!menu.includes(interdit), compte + ' voit ' + interdit);
      for (const l of ['fr', 'en', 'ar']) {
        await p.locator(`select:has(option[value="ar"])`).last().selectOption(l);
        for (const e of menu) {
          await p.evaluate(e => { location.hash = e; }, e);
          await p.waitForTimeout(350);
          assert(await p.locator('#vue > *').count(), compte + ' ' + e + ' vide');
          await controle(p, compte + ' ' + l + ' ' + e);
        }
      }
      await p.close();
    }
    assert.deepStrictEqual(erreurs, []);
    console.log('Écrans : tout passe.');
  } finally {
    await nav.close(); serveur.kill();
  }
})().catch(e => { console.error(e.message); process.exit(1); });
