/* Analyse des commandes vocales en français — Mon Élevage Avicole */
(function (root) {
  'use strict';

  var CATS = ['poules', 'coqs', 'poulets', 'poussins', 'pintadeaux', 'dindes'];
  var SING = { poules: 'poule', coqs: 'coq', poulets: 'poulet', poussins: 'poussin', pintadeaux: 'pintadeau', dindes: 'dinde' };
  var SYN = {
    poules: ['poule', 'poules', 'poulette', 'poulettes'],
    coqs: ['coq', 'coqs'],
    poulets: ['poulet', 'poulets'],
    poussins: ['poussin', 'poussins'],
    pintadeaux: ['pintade', 'pintades', 'pintadeau', 'pintadeaux'],
    dindes: ['dinde', 'dindes', 'dindon', 'dindons']
  };
  var WORD2CAT = new Map();
  CATS.forEach(function (c) { SYN[c].forEach(function (w) { WORD2CAT.set(w, c); }); });

  var NUMS = new Map(Object.entries({
    zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
    dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
    vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
    cent: 100, cents: 100, mille: 1000
  }));

  function evalRun(ws) {
    var total = 0, cur = 0, prev = '';
    ws.forEach(function (w) {
      if (w === 'cent' || w === 'cents') cur = (cur || 1) * 100;
      else if (w === 'mille') { total += (cur || 1) * 1000; cur = 0; }
      else if ((w === 'vingt' || w === 'vingts') && prev === 'quatre') cur += 76; // quatre-vingt = 80
      else cur += NUMS.get(w);
      prev = w;
    });
    return total + cur;
  }

  function wordsToDigits(s) {
    var t = s.split(' ').filter(Boolean), out = [], i = 0;
    while (i < t.length) {
      if (NUMS.has(t[i])) {
        var run = [t[i]], j = i + 1;
        while (j < t.length) {
          if (NUMS.has(t[j])) { run.push(t[j]); j++; }
          else if (t[j] === 'et' && j + 1 < t.length && NUMS.has(t[j + 1])) { j++; }
          else break;
        }
        out.push(String(evalRun(run)));
        i = j;
      } else { out.push(t[i]); i++; }
    }
    return out.join(' ');
  }

  function normalize(raw) {
    var s = String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/[’']/g, ' ').replace(/[\u00a0\u202f]/g, ' ');
    s = s.replace(/(\d)\s+(?=\d{3}\b)/g, '$1');            // « 3 000 » -> 3000
    s = s.replace(/(\d),(\d)/g, '$1.$2');                   // décimales
    s = s.replace(/[^a-z0-9\s.-]/g, ' ').replace(/-/g, ' ');
    s = s.replace(/(?<!\d)\./g, ' ').replace(/\.(?!\d)/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = wordsToDigits(s);
    s = s.replace(/(\d+)\s+mille\b/g, function (m, n) { return String(Number(n) * 1000); });
    return s;
  }

  var MONEY = /(\d+(?:\.\d+)?)\s*(?:fcfa|f\s*cfa|cfa|francs?|f)\b/;
  var KG = /(\d+(?:\.\d+)?)\s*(?:kilos?|kilogrammes?|kg)\b/;

  function isNumTok(t) { return /^\d+(\.\d+)?$/.test(t); }

  function findQty(tokens, catIdx) {
    for (var i = catIdx - 1; i >= Math.max(0, catIdx - 3); i--) if (isNumTok(tokens[i])) return Math.round(Number(tokens[i]));
    for (var j = catIdx + 1; j <= Math.min(tokens.length - 1, catIdx + 2); j++) if (isNumTok(tokens[j])) return Math.round(Number(tokens[j]));
    return null;
  }

  function parse(raw) {
    var s = normalize(raw);
    if (!s) return { type: 'error', msg: "Je n'ai rien compris. Essayez : « ajoute 5 poules »." };
    var has = function (re) { return re.test(s); };

    // Confirmation / annulation
    if (/^(oui|ok|okay|d accord|confirme\w*|valide\w*|vas y|yes|c est bon|exactement)\b/.test(s)) return { type: 'yes' };
    if (/^annul\w*/.test(s) || /^(defaire|undo)\b/.test(s)) return { type: 'no', undo: true };
    if (/^(non|nan|stop|laisse tomber|pas maintenant)\b/.test(s)) return { type: 'no' };
    if (has(/\b(aide|que puis je dire|liste des commandes)\b/)) return { type: 'help' };

    // Argent
    var money = null, restNoMoney = s, isTotal = false;
    var mm = MONEY.exec(s);
    if (mm) {
      var before = s.slice(0, mm.index);
      isTotal = /\b(pour|total|tout)\b[^0-9]*$/.test(before);
      money = Number(mm[1]);
      restNoMoney = (s.slice(0, mm.index) + ' ' + s.slice(mm.index + mm[0].length)).replace(/\s+/g, ' ').trim();
    }
    // Kilos
    var kg = null, km = KG.exec(restNoMoney);
    if (km) kg = Number(km[1]);

    // Catégorie + quantité
    var toks = restNoMoney.split(' '), cat = null, qty = null;
    for (var i = 0; i < toks.length; i++) {
      if (WORD2CAT.has(toks[i])) { cat = WORD2CAT.get(toks[i]); qty = findQty(toks, i); break; }
    }

    // Questions
    if (has(/\b(combien|bilan|resume|rapport|situation|etat|il me reste|il reste|quel est|quelle est)\b/)) {
      if (has(/\b(benefice|vente|ventes|depense|depenses|argent|finance|bilan)\b/)) return { type: 'query', what: 'finance' };
      if (has(/\b(aliment\w*|provende|kilos?|kg|demarrage|croissance|finition)\b/)) return { type: 'query', what: 'feed' };
      if (cat) return { type: 'query', what: 'cat', cat: cat };
      if (has(/\brapport\b/)) return { type: 'query', what: 'report' };
      return { type: 'query', what: 'all' };
    }

    // Aliment
    if (kg !== null && has(/\b(aliment\w*|provende|nourriture|demarrage|croissance|finition)\b/)) {
      var kind = has(/\bdemarrage\b/) ? 'demarrage' : has(/\bcroissance\b/) ? 'croissance' : has(/\bfinition\b/) ? 'finition' : null;
      if (!kind) return { type: 'error', msg: 'Quel aliment : démarrage, croissance ou finition ?' };
      var minus = has(/\b(donne\w*|consomm\w*|utilis\w*|retir\w*|enlev\w*|sorti\w*|distribu\w*|mange\w*)\b/);
      return { type: 'feed', kind: kind, kg: kg, sign: minus ? -1 : 1 };
    }

    var noQty = { type: 'error', msg: 'Précisez le nombre, par exemple : « ajoute 5 poules ».' };

    // Vente
    if (has(/\b(vend\w*|vente|ventes)\b/) && cat) {
      if (!qty) return noQty;
      if (money === null) return { type: 'error', msg: 'Précisez le prix, par exemple : « vends 10 poulets à 3000 francs ».' };
      var total = isTotal ? money : money * qty;
      return { type: 'sale', cat: cat, qty: qty, unit: Math.round(total / qty), total: Math.round(total) };
    }

    // Achat / dépense
    if (has(/\b(achet\w*|achat\w*|paye\w*|depens\w*|cout\w*)\b/)) {
      if (cat && has(/\b(achet\w*|achat\w*)\b/)) {
        if (!qty) return noQty;
        var cost = money === null ? 0 : Math.round(isTotal ? money : money * qty);
        return { type: 'purchase', cat: cat, qty: qty, cost: cost };
      }
      if (money !== null) {
        var label = 'Dépense';
        var lm = /\bpour\s+(.+)$/i.exec(String(raw).toLowerCase().replace(/\d[\d\s.,]*\s*(fcfa|f\s*cfa|cfa|francs?|f)\b/gi, ' '));
        if (lm && lm[1].trim()) label = lm[1].trim().replace(/^./, function (c) { return c.toUpperCase(); });
        return { type: 'expense', amount: Math.round(money), label: label };
      }
    }

    // Mortalité
    if (has(/\b(mort\w*|decede\w*|perdu\w*|perte\w*|creve\w*|disparu\w*)\b/) && cat) {
      if (!qty) return noQty;
      return { type: 'dead', cat: cat, qty: qty };
    }
    // Retrait
    if (has(/\b(retir\w*|enlev\w*|supprim\w*|diminu\w*|soustr\w*|sort\w*)\b/) && cat) {
      if (!qty) return noQty;
      return { type: 'remove', cat: cat, qty: qty };
    }
    // Ajout
    if (has(/\b(ajout\w*|rajout\w*|mets?|mettre|rentre\w*|enregistre\w*|nouveau\w*|nouvelle\w*|recu\w*|recois|naissance\w*|eclos\w*|eclo\w*|achet\w*)\b/) && cat) {
      if (!qty) return noQty;
      return { type: 'add', cat: cat, qty: qty };
    }

    if (cat) return { type: 'error', msg: 'Que faire avec les ' + cat + ' ? Dites par exemple : « ajoute 5 ' + cat + ' ».' };
    return { type: 'error', msg: "Je n'ai pas compris. Dites « aide » pour voir des exemples." };
  }

  var api = { parse: parse, normalize: normalize, CATS: CATS, SING: SING };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AvicoleParser = api;
})(typeof window !== 'undefined' ? window : this);
