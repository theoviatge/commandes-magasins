/* Lecture de la feuille de commandes de la semaine (Excel enregistré en PDF), sans réseau.
   Chaque page du PDF est un tableau : un bandeau « LIEU - JOUR DATE » puis une ligne par client :
   date + nom | canards sans foie | (colonne libre) | foie gras | le reste (produits, consignes, téléphone). */
(function (root) {
  "use strict";
  const DATE = /(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2,4})/;
  const BANNER = /^(.*\S)\s*-\s*(?:LE\s+)?(LUNDI|MARDI|MERCREDI|JEUDI|VENDREDI|SAMEDI|DIMANCHE)\s+(\d{1,2})\s+([A-ZÉÛÈ]+)\s+(\d{4})/i;
  const MONTHS = { JANVIER: 1, FEVRIER: 2, "FÉVRIER": 2, MARS: 3, AVRIL: 4, MAI: 5, JUIN: 6, JUILLET: 7, AOUT: 8, "AOÛT": 8, SEPTEMBRE: 9, OCTOBRE: 10, NOVEMBRE: 11, DECEMBRE: 12, "DÉCEMBRE": 12 };
  const isPhone = l => /^0[\d ,.\/]+$/.test(l) && l.replace(/\D/g, "").length >= 9;
  const pad = n => String(n).padStart(2, "0");
  const iso = (d, m, y) => (y < 100 ? 2000 + y : y) + "-" + pad(m) + "-" + pad(d);
  const clean = s => String(s || "").replace(/\s+/g, " ").trim();

  /* text items of one cell -> visual lines (top to bottom), pieces of a line joined left to right */
  function linesOf(items) {
    const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x), out = [];
    sorted.forEach(it => {
      const l = out.length && Math.abs(out[out.length - 1].y - it.y) < 2.5 ? out[out.length - 1] : null;
      if (l) l.parts.push(it); else out.push({ y: it.y, parts: [it] });
    });
    return out.map(l => clean(l.parts.sort((a, b) => a.x - b.x).map(p => p.str).join(" "))).filter(Boolean);
  }

  /* page = { items: [{x, y, str}], hlines: [y], vlines: [x] } (PDF units, y going up) */
  function parsePages(pages) {
    const orders = [], warnings = [];
    let banner = null;
    pages.forEach((pg, pi) => {
      const items = pg.items.filter(it => clean(it.str) && !/^p\.\s*\d+\s*\/\s*\d+/.test(clean(it.str)));
      /* column edges: the vertical borders of the table, else the usual ones */
      let vx = [...new Set((pg.vlines || []).map(x => Math.round(x)))].sort((a, b) => a - b);
      vx = vx.filter((x, i) => i === 0 || x - vx[i - 1] > 8);
      let inner = vx.length > 2 ? vx.filter(x => x > vx[0] + 10 && x < vx[vx.length - 1] - 10) : [];
      if (inner.length !== 4) inner = [150, 197, 240, 315];
      const colOf = x => { let c = 0; inner.forEach(e => { if (x >= e - 1) c++; }); return c; };
      /* row edges: the horizontal borders */
      let hy = [...new Set((pg.hlines || []).map(y => Math.round(y * 2) / 2))].sort((a, b) => b - a);
      hy = hy.filter((y, i) => i === 0 || hy[i - 1] - y > 3);
      let rows = [];
      if (hy.length >= 2) {
        for (let i = 0; i + 1 < hy.length; i++) rows.push({ top: hy[i], bot: hy[i + 1], items: [] });
        items.forEach(it => { const r = rows.find(r => it.y < r.top && it.y >= r.bot - 1); if (r) r.items.push(it); });
      } else {
        /* no borders found: one row per date in the first column, the rest goes to the nearest row */
        const anchors = items.filter(it => colOf(it.x) === 0 && DATE.test(it.str)).sort((a, b) => b.y - a.y);
        rows = anchors.map(a => ({ top: a.y + 12, bot: a.y - 20, items: [] }));
        items.forEach(it => {
          if (BANNER.test(clean(it.str))) { rows.push({ top: it.y + 1, bot: it.y - 1, items: [it] }); return; }
          let best = null, bd = 1e9; rows.forEach(r => { const d = Math.abs((r.top + r.bot) / 2 - it.y); if (d < bd) { bd = d; best = r; } });
          if (best) best.items.push(it);
        });
        rows.sort((a, b) => b.top - a.top);
      }
      rows.forEach(r => {
        if (!r.items.length) return;
        const all = clean(linesOf(r.items).join(" "));
        const bm = all.match(BANNER);
        if (bm) {
          const mo = MONTHS[bm[4].toUpperCase()] || MONTHS[bm[4].toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
          banner = { lieu: clean(bm[1]).toUpperCase(), jour: bm[2].toUpperCase(), day: mo ? iso(+bm[3], mo, +bm[5]) : "" };
          return;
        }
        const cols = [[], [], [], [], []];
        r.items.forEach(it => cols[Math.min(4, colOf(it.x))].push(it));
        const c = cols.map(linesOf);
        if (!c.some(x => x.length)) return;
        let day = "", nomL = [];
        c[0].forEach(l => { const m = l.match(DATE); if (m && !day) { day = iso(+m[1], +m[2], +m[3]); const rest = clean(l.replace(DATE, "")); if (rest) nomL.push(rest); } else nomL.push(l); });
        const nom = clean(nomL.join(" "));
        if (!nom && !c[1].length && !c[3].length && !c[4].length) return;
        if (!nom) warnings.push("Une commande sans nom (page " + (pi + 1) + ") : " + all);
        const tel = [], divers = [];
        c[4].forEach(l => { if (isPhone(l)) tel.push(l.replace(/\s*\/\s*/g, " / ").replace(/[,.]/g, " ").replace(/\s+/g, " ")); else divers.push(l); });
        orders.push({
          lieu: banner ? banner.lieu : "",
          day: day || (banner ? banner.day : ""),
          jourLivraison: banner ? banner.day : "",
          nom: nom || "Sans nom",
          canards: clean(c[1].join(" ")),
          autre: clean(c[2].join(" ")),
          fg: clean(c[3].join(" ")),
          divers, tel: tel.join(" / "), page: pi + 1
        });
      });
    });
    return { orders, warnings };
  }

  /* browser: read a PDF file with pdf.js (pdf.min.mjs + pdf.worker.min.mjs kept next to the app) */
  async function readPdf(buf, pdfjs) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const pages = [], OPS = pdfjs.OPS;
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n);
      const tc = await p.getTextContent();
      const items = tc.items.filter(i => i.str != null).map(i => ({ x: i.transform[4], y: i.transform[5], str: i.str }));
      const hlines = [], vlines = [];
      try {
        const ol = await p.getOperatorList();
        let last = null;
        ol.fnArray.forEach((f, i) => {
          if (f === OPS.constructPath) { last = ol.argsArray[i]; return; }
          if ((f === OPS.eoFill || f === OPS.fill || f === OPS.stroke || f === OPS.fillStroke || f === OPS.eoFillStroke) && last) {
            const mm = last[2]; if (!mm || mm.length < 4) return;
            const w = mm[2] - mm[0], h = mm[3] - mm[1];
            if (h < 3 && w > 200) hlines.push((mm[1] + mm[3]) / 2);
            else if (w < 3 && h > 5) vlines.push((mm[0] + mm[2]) / 2);
          }
        });
      } catch (e) {}
      pages.push({ items, hlines, vlines });
    }
    return parsePages(pages);
  }

  const api = { parsePages, readPdf };
  if (typeof module === "object" && module.exports) module.exports = api; else root.CommandeParse = api;
})(typeof self !== "undefined" ? self : this);
