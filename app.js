/* Mon Élevage Avicole — logique de l'application */
(function () {
  'use strict';
  var P = window.AvicoleParser;
  var KEY = 'avicole.v1', HKEY = 'avicole.hist';
  var $ = function (id) { return document.getElementById(id); };

  var LABEL = { poules: 'Poules', coqs: 'Coqs', poulets: 'Poulets de chair', poussins: 'Poussins', pintadeaux: 'Pintadeaux', dindes: 'Dindes' };
  var FEEDS = { demarrage: 'Démarrage', croissance: 'Croissance', finition: 'Finition' };
  var HEALTH = { vaccines: 'Vaccinés', nonvaccines: 'Non vaccinés', traitement: 'En traitement' };

  /* ---------- Données ---------- */
  function fresh() {
    var c = {}; P.CATS.forEach(function (k) { c[k] = 0; });
    return { counts: c, dead: Object.assign({}, c), feed: { demarrage: 0, croissance: 0, finition: 0 }, sante: { vaccines: 0, nonvaccines: 0, traitement: 0 }, tx: [], log: [] };
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.counts) { var f = fresh(); return Object.assign(f, s, { counts: Object.assign(f.counts, s.counts), dead: Object.assign(f.dead, s.dead || {}), feed: Object.assign(f.feed, s.feed || {}), sante: Object.assign(f.sante, s.sante || {}) }); }
    } catch (e) {}
    return fresh();
  }
  var S = load();
  var hist = [];
  try { hist = JSON.parse(localStorage.getItem(HKEY)) || []; } catch (e) { hist = []; }

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); localStorage.setItem(HKEY, JSON.stringify(hist)); } catch (e) {}
  }
  function act(label, fn) {
    hist.push({ label: label, snap: JSON.stringify(S) });
    if (hist.length > 10) hist.shift();
    fn();
    S.log.unshift({ d: new Date().toISOString(), t: label });
    S.log = S.log.slice(0, 50);
    persist(); render();
  }

  /* ---------- Outils ---------- */
  function nf(n) { return Number(n).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' '); }
  function money(n) { return nf(n) + ' F'; }
  function nm(cat, q) { return q === 1 ? P.SING[cat] : cat; }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function today() { return new Date().toLocaleDateString('fr-FR'); }
  function totalBirds() { return P.CATS.reduce(function (a, k) { return a + S.counts[k]; }, 0); }
  function sums() {
    var v = 0, d = 0;
    S.tx.forEach(function (t) { if (t.type === 'vente') v += t.amount; else d += t.amount; });
    return { v: v, d: d, b: v - d };
  }
  function need(cat, qty) {
    if (S.counts[cat] < qty) {
      throw new Error(S.counts[cat] === 0 ? "Vous n'avez aucun enregistrement de " + cat + '.' : "Vous n'avez que " + S.counts[cat] + ' ' + nm(cat, S.counts[cat]) + '.');
    }
  }
  function addTx(type, label, amount) {
    S.tx.unshift({ id: Date.now() + Math.random(), date: today(), type: type, label: label, amount: amount });
  }

  /* ---------- Exécution des commandes ---------- */
  function summaryAll() {
    var parts = P.CATS.filter(function (k) { return S.counts[k] > 0; }).map(function (k) { return S.counts[k] + ' ' + nm(k, S.counts[k]); });
    if (!parts.length) return "Le cheptel est vide pour l'instant.";
    return 'Cheptel : ' + parts.join(', ') + '. Total : ' + totalBirds() + ' oiseaux.';
  }
  function execute(a) {
    var r;
    switch (a.type) {
      case 'add':
        act('Ajout de ' + a.qty + ' ' + nm(a.cat, a.qty), function () { S.counts[a.cat] += a.qty; });
        return 'Ajout : ' + a.qty + ' ' + nm(a.cat, a.qty) + '. Total ' + a.cat + ' : ' + S.counts[a.cat] + '.';
      case 'remove':
        need(a.cat, a.qty);
        act('Retrait de ' + a.qty + ' ' + nm(a.cat, a.qty), function () { S.counts[a.cat] -= a.qty; });
        return 'Retrait : ' + a.qty + ' ' + nm(a.cat, a.qty) + '. Il reste ' + S.counts[a.cat] + ' ' + nm(a.cat, S.counts[a.cat]) + '.';
      case 'dead':
        need(a.cat, a.qty);
        act('Mortalité : ' + a.qty + ' ' + nm(a.cat, a.qty), function () { S.counts[a.cat] -= a.qty; S.dead[a.cat] += a.qty; });
        return 'Mortalité enregistrée : ' + a.qty + ' ' + nm(a.cat, a.qty) + '. Il reste ' + S.counts[a.cat] + ' ' + nm(a.cat, S.counts[a.cat]) + '.';
      case 'sale':
        need(a.cat, a.qty);
        act('Vente de ' + a.qty + ' ' + nm(a.cat, a.qty), function () { S.counts[a.cat] -= a.qty; addTx('vente', a.qty + ' ' + nm(a.cat, a.qty), a.total); });
        return 'Vente enregistrée : ' + a.qty + ' ' + nm(a.cat, a.qty) + ' pour ' + money(a.total) + '. Il reste ' + S.counts[a.cat] + '.';
      case 'purchase':
        act('Achat de ' + a.qty + ' ' + nm(a.cat, a.qty), function () { S.counts[a.cat] += a.qty; if (a.cost > 0) addTx('depense', 'Achat de ' + a.qty + ' ' + nm(a.cat, a.qty), a.cost); });
        return 'Achat enregistré : ' + a.qty + ' ' + nm(a.cat, a.qty) + (a.cost > 0 ? ' pour ' + money(a.cost) : '') + '. Total ' + a.cat + ' : ' + S.counts[a.cat] + '.';
      case 'expense':
        act('Dépense de ' + money(a.amount), function () { addTx('depense', a.label, a.amount); });
        return 'Dépense enregistrée : ' + money(a.amount) + ' (' + a.label.toLowerCase() + ').';
      case 'feed':
        if (a.sign < 0 && S.feed[a.kind] < a.kg) throw new Error("Il ne reste que " + nf(S.feed[a.kind]) + ' kilos d\'aliment ' + FEEDS[a.kind].toLowerCase() + '.');
        act((a.sign > 0 ? 'Ajout de ' : 'Sortie de ') + nf(a.kg) + ' kg d\'aliment ' + FEEDS[a.kind].toLowerCase(), function () { S.feed[a.kind] += a.sign * a.kg; });
        return (a.sign > 0 ? 'Ajout : ' : 'Sortie : ') + nf(a.kg) + ' kilos d\'aliment ' + FEEDS[a.kind].toLowerCase() + '. Stock : ' + nf(S.feed[a.kind]) + ' kilos.';
      case 'query':
        if (a.what === 'cat') return 'Vous avez ' + S.counts[a.cat] + ' ' + nm(a.cat, S.counts[a.cat]) + '.';
        if (a.what === 'finance') { r = sums(); return 'Ventes : ' + money(r.v) + '. Dépenses : ' + money(r.d) + '. Bénéfice : ' + money(r.b) + '.'; }
        if (a.what === 'feed') return "Stock d'aliment : " + Object.keys(FEEDS).map(function (k) { return FEEDS[k].toLowerCase() + ' ' + nf(S.feed[k]) + ' kilos'; }).join(', ') + '.';
        if (a.what === 'report') { showTab('report'); return 'Voici le rapport général.'; }
        return summaryAll();
      case 'help':
        return 'Exemples : ajoute 5 poules, retire 3 coqs, 2 poules mortes, vends 10 poulets à 3000 francs, ajoute 25 kilos d\'aliment démarrage, combien de poules, bilan.';
    }
    throw new Error("Je n'ai pas compris.");
  }
  function undo() {
    var h = hist.pop();
    if (!h) { say('Il n\'y a rien à annuler.', { error: true }); return; }
    S = JSON.parse(h.snap); persist(); render();
    say('Annulé : ' + h.label + '.');
  }

  /* ---------- Réponses et voix ---------- */
  var pending = null, rec = null, listening = false;
  function say(msg, o) {
    o = o || {};
    var r = $('reply'); r.hidden = false; r.textContent = msg; r.classList.toggle('err', !!o.error);
    var tts = 'speechSynthesis' in window && $('voiceOut').checked;
    if (tts) {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(msg); u.lang = 'fr-FR';
      if (o.listen) { u.onend = function () { startListening(); }; u.onerror = function () {}; }
      window.speechSynthesis.speak(u);
    } else if (o.listen) startListening();
  }
  function setPending(a, text) {
    pending = a; $('confirm').hidden = false; $('confirmText').textContent = text;
    say(text + ' Dites oui ou non.', { listen: true });
  }
  function clearPending() { pending = null; $('confirm').hidden = true; }

  function handle(text) {
    $('heard').textContent = '« ' + text + ' »';
    var a = P.parse(text);
    if (a.type === 'yes') {
      if (!pending) { say('Il n\'y a rien à confirmer.', { error: true }); return; }
      var p = pending; clearPending(); run(p); return;
    }
    if (a.type === 'no') {
      if (pending) { clearPending(); say('D\'accord, c\'est annulé.'); }
      else if (a.undo) undo();
      else say('D\'accord.');
      return;
    }
    if (pending) clearPending();
    if (a.type === 'error') { say(a.msg, { error: true }); return; }
    try {
      if (a.type === 'remove') { need(a.cat, a.qty); setPending(a, 'Retirer ' + a.qty + ' ' + nm(a.cat, a.qty) + ' ?'); return; }
      if (a.type === 'sale') { need(a.cat, a.qty); setPending(a, 'Vendre ' + a.qty + ' ' + nm(a.cat, a.qty) + ' à ' + money(a.unit) + ' pièce, soit ' + money(a.total) + ' ?'); return; }
    } catch (e) { say(e.message, { error: true }); return; }
    run(a);
  }
  function run(a) {
    try { say(execute(a)); } catch (e) { say(e.message, { error: true }); }
  }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function setMic(on) { listening = on; $('mic').classList.toggle('on', on); $('micHint').textContent = on ? 'Je vous écoute… parlez' : 'Touchez le micro et parlez'; }
  function startListening() {
    if (!SR) { say("La voix n'est pas disponible sur ce navigateur. Ouvrez l'application avec Chrome, ou écrivez la commande.", { error: true }); return; }
    if (listening && rec) { rec.stop(); return; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    rec = new SR(); rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var got = false;
    rec.onstart = function () { setMic(true); $('heard').textContent = ''; };
    rec.onresult = function (e) {
      var txt = '', fin = false;
      for (var i = e.resultIndex; i < e.results.length; i++) { txt += e.results[i][0].transcript; if (e.results[i].isFinal) fin = true; }
      $('heard').textContent = '« ' + txt + ' »';
      if (fin) { got = true; handle(txt); }
    };
    rec.onerror = function (e) {
      var m = { 'not-allowed': 'Le micro est bloqué. Autorisez-le dans les réglages de Chrome pour ce site.', 'service-not-allowed': 'Le micro est bloqué. Autorisez-le dans les réglages de Chrome pour ce site.', 'no-speech': "Je n'ai rien entendu. Touchez le micro et reparlez.", 'network': 'Pas de connexion internet : la voix en a besoin. Vous pouvez écrire la commande.', 'audio-capture': 'Aucun micro détecté.' }[e.error];
      if (m) say(m, { error: true });
    };
    rec.onend = function () { setMic(false); if (!got && pending) { /* la confirmation reste affichée */ } };
    try { rec.start(); } catch (e) { setMic(false); }
  }

  /* ---------- Affichage ---------- */
  function render() {
    $('totalBirds').textContent = totalBirds() + ' en tout';
    $('herd').innerHTML = P.CATS.map(function (k) {
      return '<div class="hcard"><div class="nm">' + LABEL[k] + '</div><div class="n">' + S.counts[k] + '</div>' +
        '<div class="pm"><button type="button" data-act="dec" data-k="' + k + '" aria-label="Retirer un ' + P.SING[k] + '">−</button>' +
        '<button type="button" data-act="inc" data-k="' + k + '" aria-label="Ajouter un ' + P.SING[k] + '">+</button></div></div>';
    }).join('');

    $('feedList').innerHTML = Object.keys(FEEDS).map(function (k) {
      return '<div class="line"><div class="t"><span>' + FEEDS[k] + '</span><span class="v">' + nf(S.feed[k]) + ' kg</span></div>' +
        '<div class="acts"><input type="number" inputmode="decimal" min="0" step="any" id="fi-' + k + '" placeholder="kg">' +
        '<button class="btn" type="button" data-act="feed+" data-k="' + k + '">Ajouter</button>' +
        '<button class="btn ghost" type="button" data-act="feed-" data-k="' + k + '">Utiliser</button></div></div>';
    }).join('');

    $('healthList').innerHTML = Object.keys(HEALTH).map(function (k) {
      return '<div class="line"><div class="t"><span>' + HEALTH[k] + '</span><span class="v">' + S.sante[k] + '</span></div>' +
        '<div class="acts"><button class="mini" type="button" data-act="h-" data-k="' + k + '" aria-label="Moins">−</button>' +
        '<button class="mini" type="button" data-act="h+" data-k="' + k + '" aria-label="Plus">+</button></div></div>';
    }).join('');

    var t = sums();
    $('moneyTotals').innerHTML = '<div><b>' + money(t.v) + '</b><span>Ventes</span></div><div><b>' + money(t.d) + '</b><span>Dépenses</span></div><div class="' + (t.b >= 0 ? 'pos' : 'neg') + '"><b>' + money(t.b) + '</b><span>Bénéfice</span></div>';
    $('txList').innerHTML = S.tx.length ? S.tx.slice(0, 30).map(function (x) {
      return '<div class="tx"><div>' + esc(x.label) + '<small>' + esc(x.date) + '</small></div><div class="a ' + (x.type === 'vente' ? 'v' : 'd') + '">' + (x.type === 'vente' ? '+' : '−') + ' ' + money(x.amount) + '</div></div>';
    }).join('') : '<p class="note">Aucune opération pour l\'instant. Dites « j\'ai dépensé 5000 francs pour des vaccins ».</p>';

    $('reportText').textContent = buildReport();
  }
  function buildReport() {
    var m = sums(), L = [];
    L.push('RAPPORT GÉNÉRAL — ' + today(), '');
    L.push('CHEPTEL (' + totalBirds() + ' oiseaux)');
    P.CATS.forEach(function (k) { L.push('• ' + LABEL[k] + ' : ' + S.counts[k]); });
    var dead = P.CATS.reduce(function (a, k) { return a + S.dead[k]; }, 0);
    L.push('', 'MORTALITÉ CUMULÉE : ' + dead);
    P.CATS.forEach(function (k) { if (S.dead[k]) L.push('• ' + LABEL[k] + ' : ' + S.dead[k]); });
    L.push('', "STOCK D'ALIMENT");
    Object.keys(FEEDS).forEach(function (k) { L.push('• ' + FEEDS[k] + ' : ' + nf(S.feed[k]) + ' kg'); });
    L.push('', 'SANTÉ');
    Object.keys(HEALTH).forEach(function (k) { L.push('• ' + HEALTH[k] + ' : ' + S.sante[k]); });
    L.push('', 'FINANCE', '• Ventes : ' + money(m.v), '• Dépenses : ' + money(m.d), '• Bénéfice : ' + money(m.b));
    return L.join('\n');
  }
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(function (s) { s.classList.toggle('active', s.id === 'tab-' + name); });
    document.querySelectorAll('.nav button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    window.scrollTo(0, 0);
  }

  /* ---------- Événements ---------- */
  document.addEventListener('click', function (e) {
    var nav = e.target.closest('.nav button'); if (nav) { showTab(nav.dataset.tab); return; }
    var b = e.target.closest('[data-act]'); if (!b) return;
    var k = b.dataset.k, a = b.dataset.act;
    try {
      if (a === 'inc') execute({ type: 'add', cat: k, qty: 1 });
      else if (a === 'dec') { if (S.counts[k] > 0) execute({ type: 'remove', cat: k, qty: 1 }); }
      else if (a === 'feed+' || a === 'feed-') {
        var v = parseFloat($('fi-' + k).value);
        if (!(v > 0)) { $('fi-' + k).focus(); return; }
        execute({ type: 'feed', kind: k, kg: v, sign: a === 'feed+' ? 1 : -1 });
      } else if (a === 'h+' || a === 'h-') {
        var d = a === 'h+' ? 1 : -1;
        if (S.sante[k] + d >= 0) act('Santé : ' + HEALTH[k], function () { S.sante[k] += d; });
      }
    } catch (err) { say(err.message, { error: true }); showTab('home'); }
  });
  $('mic').addEventListener('click', startListening);
  $('yes').addEventListener('click', function () { handle('oui'); });
  $('no').addEventListener('click', function () { handle('non'); });
  $('undo').addEventListener('click', undo);
  $('typed').addEventListener('submit', function (e) {
    e.preventDefault(); var v = $('typedInput').value.trim(); if (!v) return; $('typedInput').value = ''; handle(v);
  });
  $('txForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var amount = Math.round(Number($('txAmount').value)), label = $('txLabel').value.trim(), type = $('txType').value;
    if (!(amount > 0) || !label) return;
    act((type === 'vente' ? 'Vente : ' : 'Dépense : ') + label, function () { addTx(type, label, amount); });
    $('txLabel').value = ''; $('txAmount').value = '';
  });
  $('shareReport').addEventListener('click', function () {
    var text = buildReport();
    if (navigator.share) navigator.share({ title: 'Rapport général', text: text }).catch(function () {});
    else copyText(text);
  });
  function copyText(text) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { say('Rapport copié.'); }, function () { say('Copie impossible.', { error: true }); });
  }
  $('copyReport').addEventListener('click', function () { copyText(buildReport()); });
  $('exportData').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'avicole-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });
  $('importData').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || !d.counts) throw new Error('bad');
        var base = fresh();
        act('Restauration d\'une sauvegarde', function () { S = Object.assign(base, d, { counts: Object.assign(base.counts, d.counts) }); });
        showTab('home'); say('Sauvegarde restaurée.');
      } catch (err) { say('Ce fichier n\'est pas une sauvegarde valide.', { error: true }); showTab('home'); }
    };
    r.readAsText(f); e.target.value = '';
  });

  render();
  if (!SR) $('micHint').textContent = 'Voix indisponible ici — utilisez Chrome ou écrivez';
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
