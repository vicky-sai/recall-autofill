/*
 * Recall Autofill — deterministic text utilities.
 * Same input always gives the same output: no randomness, no network, no model calls.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});

  // Words that carry no meaning for "is this the same question?".
  // Negations (no/not/never…) and numbers are deliberately NOT here: they flip meaning.
  const STOP = new Set((
    'a an the of to in on for and or is are am was were be been being ' +
    'your you yours yourself do does did please kindly what which who whom whose ' +
    'enter select choose provide specify mention indicate this that these those ' +
    'with at by as if any have has had will would shall should can could may might ' +
    'we us our my me i its it from into than then about also such each per via let know'
  ).split(/\s+/).filter(Boolean));

  const NEG = new Set(['no', 'not', 'never', 'none', 'without', 'non', 'dont', 'cannot', 'cant',
    'wont', 'isnt', 'arent', 'didnt', 'doesnt', 'havent', 'hasnt', 'neither', 'nor']);

  const FILLER = /\b(select one|choose one|please select|please choose|select an option|choose an option|required|optional|mandatory)\b/g;

  /** Lowercase, strip accents/punctuation, keep decimals ("7.3") intact. */
  function clean(s) {
    if (s == null) return '';
    return String(s)
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[‘’ʼ'`]/g, '')
      .replace(/&/g, ' and ')
      .replace(/(\d),(?=\d)/g, '$1')
      .replace(/[^a-z0-9.]+/g, ' ')
      .replace(/(?<![0-9])\.|\.(?![0-9])/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** For attribute values: splits camelCase / snake_case / kebab-case first. */
  function cleanAttr(s) {
    if (!s) return '';
    return clean(String(s)
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([a-zA-Z])(\d)/g, '$1 $2')
      .replace(/[_\-]+/g, ' '));
  }

  function stripFiller(t) {
    return t.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  }

  /** Tiny deterministic stemmer: plural folding only. */
  function stem(w) {
    if (w.length <= 3 || /\d/.test(w)) return w;
    if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
    if (w.endsWith('sses')) return w.slice(0, -2);
    if (w.endsWith('ss') || w.endsWith('us') || w.endsWith('is')) return w;
    if (w.endsWith('s')) return w.slice(0, -1);
    return w;
  }

  function tokens(s) {
    const t = stripFiller(clean(s));
    if (!t) return [];
    return t.split(' ').filter(w => w && !STOP.has(w)).map(stem);
  }

  /**
   * Stable key for a question. The employer's own name is replaced by COMPANY so
   * "Have you interviewed at Fractal before?" and "...at Acme before?" share one memory.
   */
  function signature(question, companyTokens) {
    const ct = new Set((companyTokens || []).filter(t => t && t.length >= 3));
    const out = [];
    for (const t of tokens(question)) {
      const r = ct.has(t) ? 'COMPANY' : t;
      if (r === 'COMPANY' && out[out.length - 1] === 'COMPANY') continue;
      out.push(r);
    }
    return out.join(' ');
  }

  function dice(a, b) {
    const A = new Set(a), B = new Set(b);
    if (!A.size && !B.size) return 1;
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const x of A) if (B.has(x)) inter++;
    return (2 * inter) / (A.size + B.size);
  }

  function grams(s) {
    const t = ` ${s} `;
    const out = [];
    for (let i = 0; i < t.length - 2; i++) out.push(t.slice(i, i + 3));
    return out;
  }

  const isNum = t => /^\d+(\.\d+)?$/.test(t);

  /**
   * 0..1 similarity between two questions (token arrays or raw strings).
   * 70% word overlap + 30% character-trigram overlap, then penalties when the
   * numbers differ ("last 6 months" vs "last 12 months") or only one side is negated.
   */
  function similarity(a, b) {
    if (typeof a === 'string') a = tokens(a);
    if (typeof b === 'string') b = tokens(b);
    if (!a.length || !b.length) return 0;
    let s = 0.7 * dice(a, b) + 0.3 * dice(grams(a.join(' ')), grams(b.join(' ')));
    const na = a.filter(isNum).sort().join(','), nb = b.filter(isNum).sort().join(',');
    if (na !== nb) s *= 0.75;
    if (a.some(t => NEG.has(t)) !== b.some(t => NEG.has(t))) s *= 0.7;
    return Math.round(s * 1000) / 1000;
  }

  // Equivalent answers. Compared on whole cleaned strings only.
  const CANON_GROUPS = {
    yes: ['yes', 'y', 'true', 'yeah', 'yep', 'sure', 'ok', 'okay', 'i do', 'i am', 'i have', 'i will', 'i agree',
      'agree', 'i accept', 'accept', 'i can', 'affirmative', 'definitely'],
    no: ['no', 'n', 'false', 'nope', 'i do not', 'i dont', 'i am not', 'i have not', 'i havent', 'i will not',
      'i wont', 'i cannot', 'not', 'negative', 'never'],
    decline: ['prefer not to say', 'prefer not to answer', 'prefer not to disclose', 'i prefer not to say',
      'i prefer not to answer', 'decline', 'decline to answer', 'decline to state', 'decline to self identify',
      'i decline to self identify', 'i do not wish to answer', 'i dont wish to answer', 'i do not wish to disclose',
      'do not wish to disclose', 'choose not to disclose', 'i choose not to disclose', 'rather not say',
      'not disclosed', 'undisclosed'],
    male: ['male', 'man', 'm', 'cis male', 'cisgender male'],
    female: ['female', 'woman', 'f', 'cis female', 'cisgender female'],
    india: ['india', 'in', 'ind', 'bharat', 'republic of india'],
    usa: ['united states', 'united states of america', 'usa', 'us', 'u s', 'u s a', 'america'],
    uk: ['united kingdom', 'uk', 'u k', 'great britain', 'britain'],
    uae: ['united arab emirates', 'uae'],
    bengaluru: ['bengaluru', 'bangalore', 'bengaluru urban', 'bangalore urban', 'blr'],
    mumbai: ['mumbai', 'bombay'],
    chennai: ['chennai', 'madras'],
    gurugram: ['gurugram', 'gurgaon'],
    kolkata: ['kolkata', 'calcutta'],
    be: ['be', 'b e', 'b eng', 'beng', 'bachelor of engineering', 'bachelors of engineering', 'bachelor in engineering'],
    btech: ['btech', 'b tech', 'bachelor of technology', 'bachelors of technology'],
    bachelors: ['bachelors', 'bachelor', 'bachelors degree', 'bachelor degree', 'undergraduate degree', 'undergraduate', 'ug'],
    masters: ['masters', 'master', 'masters degree', 'master degree', 'postgraduate degree', 'postgraduate', 'pg'],
    mtech: ['mtech', 'm tech', 'master of technology'],
    mba: ['mba', 'master of business administration'],
    phd: ['phd', 'ph d', 'doctorate', 'doctor of philosophy'],
    fulltime: ['full time', 'fulltime', 'regular', 'full time regular', 'regular full time', 'regular course'],
    parttime: ['part time', 'parttime'],
    distance: ['distance', 'distance learning', 'distance education', 'correspondence', 'open learning'],
    cse: ['computer science', 'computer science engineering', 'computer science and engineering', 'cse', 'cs',
      'computer engineering', 'computer science engg'],
    mobile: ['mobile', 'cell', 'cellular', 'mobile phone', 'cell phone', 'personal mobile'],
    immediate: ['immediate', 'immediately', 'immediate joiner', 'immediate joining', '0 days'],
    linkedin: ['linkedin', 'linked in', 'linkedin com'],
  };
  const CANON = new Map();
  for (const [k, list] of Object.entries(CANON_GROUPS)) for (const v of list) CANON.set(v, k);

  function canon(s) {
    const c = stripFiller(clean(s));
    return CANON.get(c) || c;
  }

  const PLACEHOLDER = /^(select( one)?|choose( one)?|please (select|choose)( one)?|select an option|choose an option|none selected|no selection|select\s.*)$/;
  function isPlaceholder(text) {
    const c = clean(text);
    return c === '' || PLACEHOLDER.test(c);
  }

  function parseNumber(s) {
    const m = String(s == null ? '' : s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  /** "5-8 years" → [5,8], "8+" → [8,∞], "less than 2" → [-∞,2], "3 years" → [3,3]. */
  function parseRange(raw) {
    const t = String(raw).toLowerCase().replace(/,/g, '');
    let m;
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/))) return [+m[1], +m[2]];
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*\+/)) ||
        (m = t.match(/(?:more than|over|above|greater than|at least|minimum of|min|>=?)\s*(\d+(?:\.\d+)?)/))) return [+m[1], Infinity];
    if ((m = t.match(/(?:less than|under|below|up to|upto|fewer than|max(?:imum)?|<=?)\s*(\d+(?:\.\d+)?)/))) return [-Infinity, +m[1]];
    if ((m = t.match(/^\D*?(\d+(?:\.\d+)?)\D*$/))) return [+m[1], +m[1]];
    return null;
  }

  function bucket(n, items) {
    const parsed = items.map(o => ({ i: o.i, r: parseRange(o.raw) })).filter(x => x.r);
    if (parsed.length < 2) return -1;
    let best = -1, bestD = Infinity;
    for (const { i, r } of parsed) {
      const d = n >= r[0] && n <= r[1] ? 0 : Math.min(Math.abs(n - r[0]), Math.abs(n - r[1]));
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function shortest(list) {
    let b = list[0];
    for (const x of list) if (x.c.length < b.c.length) b = x;
    return b;
  }

  /**
   * Pick the option that best matches any of the candidate answers.
   * Candidates are tried in order at each level, so the first candidate wins ties:
   *   1 exact → 2 synonym → 3 prefix → 4 whole-word contains → 5 numeric range → 6 fuzzy.
   * Returns an index into optionTexts, or -1.
   */
  function pickOption(candidates, optionTexts, opts) {
    const o = Object.assign({ fuzzy: 0.72, numeric: true, loose: true }, opts || {});
    const cands = (Array.isArray(candidates) ? candidates : [candidates])
      .filter(c => c != null && typeof c !== 'object' && String(c).trim() !== '').map(String);
    const O = optionTexts.map((raw, i) => {
      const c = stripFiller(clean(raw));
      return { i, raw: String(raw), c, k: CANON.get(c) || c };
    }).filter(x => x.c && !isPlaceholder(x.raw));
    if (!cands.length || !O.length) return -1;
    const C = cands.map(t => {
      const c = stripFiller(clean(t));
      return { c, k: CANON.get(c) || c, n: c.split(' ').length };
    }).filter(x => x.c);

    for (const x of C) for (const y of O) if (y.c === x.c) return y.i;
    for (const x of C) for (const y of O) if (y.k === x.k) return y.i;
    if (!o.loose) return -1;

    for (const x of C) {
      const m = O.filter(y =>
        y.c.startsWith(x.c + ' ') ||
        (y.c.length >= 3 && x.c.startsWith(y.c + ' ')) ||
        (CANON.get(y.c.split(' ').slice(0, x.n).join(' ')) || '\u0000') === x.k);
      if (m.length) return shortest(m).i;
    }
    for (const x of C) {
      if (x.c.length < 2) continue;
      const m = O.filter(y =>
        (' ' + y.c + ' ').includes(' ' + x.c + ' ') ||
        (y.c.length >= 4 && (' ' + x.c + ' ').includes(' ' + y.c + ' ')));
      if (m.length) return shortest(m).i;
    }
    if (o.numeric) {
      for (const x of C) {
        const n = parseNumber(x.c);
        if (n == null || !/^\s*-?\d/.test(x.c)) continue;
        const b = bucket(n, O);
        if (b >= 0) return b;
      }
    }
    if (o.fuzzy) {
      let best = -1, bestS = 0;
      for (const x of C) for (const y of O) {
        const s = similarity(x.c, y.c);
        if (s > bestS + 1e-9) { bestS = s; best = y.i; }
      }
      if (bestS >= o.fuzzy) return best;
    }
    return -1;
  }

  function isYes(v) {
    if (v === true) return true;
    const c = clean(v);
    return canon(v) === 'yes' || c === '1' || c === 'checked' || c === 'on' || /^yes\b/.test(c);
  }
  function isNo(v) {
    if (v === false) return true;
    const c = clean(v);
    return canon(v) === 'no' || c === '0' || c === 'unchecked' || c === 'off' || /^no\b/.test(c);
  }

  AF.norm = { clean, cleanAttr, tokens, signature, similarity, canon, pickOption, parseNumber, parseRange,
    isPlaceholder, isYes, isNo, stripFiller };
})(typeof globalThis !== 'undefined' ? globalThis : self);
