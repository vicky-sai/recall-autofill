/*
 * Recall Autofill — deterministic question → profile rules.
 *
 * Rules are tried top to bottom; the first one whose pattern matches the cleaned
 * question wins. Patterns run against the visible question first, then against the
 * field's attributes (name / id / data-automation-id), then the HTML autocomplete hint.
 *
 * A rule may return:
 *   string                  → the answer
 *   [a, b, c]               → candidates in preference order (dropdowns pick the first that exists);
 *                             for rules marked multi:true it means "select all of these"
 *   { date: {year, month} } → a date
 *   null                    → rule matched but the profile has no value yet
 *
 * `learn: 'path.in.profile'` means: if the profile is empty here and you answer the
 * question on a form, your answer is written back into the profile.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});
  const N = () => AF.norm;
  const U = () => AF.profileUtil;

  const TEXT = ['text', 'textarea', 'combobox'];

  const at = (list, f) => (list || [])[f && f.section ? f.section.index : 0] || null;
  const exp = (p, f) => at(p.experience, f);
  const edu = (p, f) => at(p.education, f);
  const edu0 = p => (p.education || [])[0] || null;
  const lang = (p, f) => at(p.languages, f);
  const ym = s => {
    const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(s || '');
    return m ? { year: m[1], month: m[2] ? m[2].padStart(2, '0') : '' } : null;
  };
  const yearValue = (s, f) => {
    const d = ym(s);
    if (!d) return null;
    return f && (f.kind === 'date' || f.kind === 'text') ? { date: { year: d.year, month: '' } } : d.year;
  };
  const uniq = arr => arr.filter((v, i) => v && arr.indexOf(v) === i);

  const LEVELS = {
    native: ['Native', 'Native or Bilingual', 'Native or Bilingual Proficiency', 'Bilingual', 'Fluent', 'Expert'],
    fluent: ['Fluent', 'Native or Bilingual', 'Full Professional', 'Full Professional Proficiency', 'Advanced',
      'Expert', 'Proficient', 'Excellent', 'Professional'],
    advanced: ['Advanced', 'Full Professional', 'Professional Working', 'Fluent', 'Proficient'],
    intermediate: ['Intermediate', 'Professional Working', 'Professional Working Proficiency', 'Conversational',
      'Good', 'Limited Working'],
    basic: ['Basic', 'Beginner', 'Elementary', 'Elementary Proficiency', 'Limited Working',
      'Limited Working Proficiency', 'Novice', 'Fair'],
  };
  function levelCands(level) {
    const k = N().clean(level);
    for (const key of Object.keys(LEVELS)) if (k.includes(key)) return uniq([level, ...LEVELS[key]]);
    return [level];
  }

  function rule(id, re, get, opt) { return Object.assign({ id, re, get }, opt || {}); }

  const RULES = [
    // ───────────── inside a "Work Experience N" block ─────────────
    rule('exp.current', /\b(currently work|current(ly)? (employed|working)|i work here|still work|current (job|role|position|employer))\b/,
      (p, c, f) => { const e = exp(p, f); return e ? (e.current ? 'Yes' : 'No') : null; },
      { section: 'experience', kinds: ['checkbox', 'radio', 'select', 'listbox'] }),
    rule('exp.description', /\b(description|responsibilit\w*|duties|summary|achievements?|accomplishments?)\b/,
      (p, c, f) => exp(p, f) && exp(p, f).description, { section: 'experience', kinds: ['textarea', 'text'] }),
    rule('exp.location', /\b(location|city|place)\b/, (p, c, f) => exp(p, f) && exp(p, f).location, { section: 'experience' }),
    rule('exp.title', /\b(job title|title|position|designation|role)\b/, (p, c, f) => exp(p, f) && exp(p, f).title,
      { section: 'experience', kinds: TEXT }),
    rule('exp.company', /\b(company|employer|organi[sz]ation|firm)\b/, (p, c, f) => exp(p, f) && exp(p, f).company,
      { section: 'experience' }),
    rule('exp.from', /\b(from|start|joining|since)\b/,
      (p, c, f) => { const e = exp(p, f); const d = e && ym(e.start); return d ? { date: d } : null; },
      { section: 'experience', kinds: ['date', 'text'] }),
    rule('exp.to', /\b(to|end|until|till)\b/,
      (p, c, f) => { const e = exp(p, f); if (!e || e.current) return null; const d = ym(e.end); return d ? { date: d } : null; },
      { section: 'experience', kinds: ['date', 'text'] }),

    // ───────────── inside an "Education N" block ─────────────
    rule('edu.school', /\b(school|universit\w*|college|institut\w*)\b/, (p, c, f) => edu(p, f) && edu(p, f).school,
      { section: 'education' }),
    rule('edu.field', /\b(field of study|major|speciali[sz]ation|discipline|stream|branch)\b/,
      (p, c, f) => { const e = edu(p, f); return e ? uniq([e.field, ...(e.fieldAliases || [])]) : null; },
      { section: 'education' }),
    rule('edu.degree', /\b(degree|qualification)\b/,
      (p, c, f) => { const e = edu(p, f); return e ? uniq([e.degree, ...(e.degreeAliases || [])]) : null; },
      { section: 'education' }),
    rule('edu.gpa', /\b(c?gpa|grade|overall result|percentage|score|marks|result)\b/, (p, c, f) => edu(p, f) && edu(p, f).gpa,
      { section: 'education' }),
    rule('edu.from', /\b(from|start)\b/, (p, c, f) => edu(p, f) && yearValue(edu(p, f).start, f), { section: 'education' }),
    rule('edu.to', /\b(to|end|graduat\w*|completion|passing|expected)\b/, (p, c, f) => edu(p, f) && yearValue(edu(p, f).end, f),
      { section: 'education' }),

    // ───────────── inside a "Languages N" block ─────────────
    rule('lang.fluent', /\bfluent\b/,
      (p, c, f) => { const l = lang(p, f); return l ? (/fluent|native|bilingual/i.test(l.proficiency) ? 'Yes' : 'No') : null; },
      { section: 'language', kinds: ['checkbox'] }),
    rule('lang.level', /\b(proficiency|reading|writing|speaking|comprehension|overall|level|listening|fluency)\b/,
      (p, c, f) => { const l = lang(p, f); return l ? levelCands(l.proficiency) : null; }, { section: 'language' }),
    rule('lang.name', /\blanguage\b/, (p, c, f) => lang(p, f) && lang(p, f).name, { section: 'language' }),

    // ───────────── inside a "Websites N" block ─────────────
    rule('web.url', /\b(url|website|link|web address)\b/, (p, c, f) => U().websites(p)[f.section.index] || null,
      { section: 'website' }),

    // ───────────── everything else ─────────────
    rule('age18', /\b(18|eighteen)\b/, () => 'Yes', { and: /\b(age|old|older|adult|years?)\b/ }),
    // "Have you worked for <this company> before?" — Yes only if it's one of your past employers.
    // Computed from the work history, so it outranks a remembered answer from another company.
    rule('workedHereBefore',
      /\b(previously|ever|formerly|in the past)\b.*\b(work\w*|employ\w*|intern\w*|contract\w*)\b|\b(work\w*|employ\w*)\b.*\b(before|previously|in the past)\b|\b(former|ex|previous|past) (employee|intern|contractor|worker)\b/,
      (p, c, f) => {
        const qs = ' ' + N().tokens(f.question).join(' ') + ' ';
        const employers = (p.experience || []).map(e => N().tokens(e.company).filter(t => t.length >= 3)).filter(t => t.length);
        if (employers.some(t => t.every(w => qs.includes(' ' + w + ' ')))) return 'Yes';
        const ct = (c && c.companyTokens) || [];
        const aboutThisCompany = ct.some(w => qs.includes(' ' + w + ' ')) ||
          /\b(us|here|our|this (company|organi[sz]ation)|the company|its (subsidiaries|entities|affiliates|group companies))\b/.test(N().clean(f.question));
        if (!aboutThisCompany) return null;
        return ct.length && employers.some(t => t.some(w => ct.includes(w))) ? 'Yes' : 'No';
      },
      { overMemory: true, noMemory: true, notKinds: ['textarea'],
        not: /\b(relatives?|family|friends?|spouse|referr\w*|know anyone|python|java|sql|tools?|software|technolog\w*|with)\b/ }),
    rule('applyingRole', /\b(applying|applied) (for|to)\b|\b(role|position|job|post|opening|requisition) (you are|youre|you re|being) appl/,
      (p, c) => (c && c.jobTitle ? [c.jobTitle] : null)),

    // Education questions asked outside an education block (Indian ATS screening pages).
    rule('edu.rollNumber', /\b(roll|seat|registration|enrol?l?ment|register|hall ticket|usn|prn)\s*(number|no|num|id)\b/,
      p => edu0(p) && edu0(p).rollNumber, { learn: 'education.0.rollNumber' }),
    rule('edu.type', /\b(type|mode|nature) of (education|study|course|degree|program|programme)\b|\b(education|course|study|degree) (type|mode)\b/,
      p => edu0(p) && edu0(p).educationType ? uniq([edu0(p).educationType, 'Full Time', 'Regular']) : null,
      { learn: 'education.0.educationType' }),
    rule('edu.instState', /\b(institut\w*|college|universit\w*|school)\b.*\bstate\b|\bstate\b.*\b(institut\w*|college|universit\w*)\b/,
      p => edu0(p) && edu0(p).state, { learn: 'education.0.state' }),
    rule('edu.instCountry', /\b(institut\w*|college|universit\w*|school)\b.*\bcountry\b|\bcountry\b.*\b(institut\w*|college|universit\w*)\b/,
      p => edu0(p) && edu0(p).country, { learn: 'education.0.country' }),
    rule('edu.instCity', /\b(institut\w*|college|universit\w*|school)\b.*\b(city|location)\b|\b(city|location)\b.*\b(institut\w*|college|universit\w*)\b/,
      p => edu0(p) && edu0(p).city, { learn: 'education.0.city' }),
    rule('edu.gradYear', /\b(year of (graduation|passing|completion)|graduation (year|date)|passing year|passed out|pass out year|year of pass)\b/,
      (p, c, f) => edu0(p) && yearValue(edu0(p).end, f)),
    rule('edu.gpaAny', /\b(c?gpa|cgpa|grade point average|aggregate|overall result|percentage in graduation|academic score|marks obtained)\b/,
      p => edu0(p) && edu0(p).gpa),
    rule('edu.fieldAny', /\b(field of study|major|speciali[sz]ation|discipline|stream|branch of study)\b/,
      p => edu0(p) ? uniq([edu0(p).field, ...(edu0(p).fieldAliases || [])]) : null),
    rule('edu.schoolAny', /\b(school|universit\w*|college|institut\w*)\b/, p => edu0(p) && edu0(p).school,
      { not: /\b(high school|year|state|country|city|roll|seat|registration|number|type|mode|percentage|grade)\b/ }),
    rule('edu.degreeAny', /\bhighest (level of )?(education|qualification|degree)\b|\beducation(al)? (level|qualification|background)\b|\bqualification\b|^degree$|\bdegree (name|obtained|earned)\b/,
      p => edu0(p) ? uniq([edu0(p).degree, ...(edu0(p).degreeAliases || [])]) : null,
      { not: /\b(state|country|city|year|roll|seat|registration|number|type|mode|percentage|gpa)\b/ }),

    // Name / contact
    rule('firstName', /\b(first|given|fore) ?name\b/, p => p.personal.firstName, { kinds: TEXT }),
    rule('middleName', /\bmiddle ?name\b/, p => p.personal.middleName, { kinds: TEXT, skipIfBlank: true }),
    rule('lastName', /\b(last|family|sur) ?name\b|\bsurname\b/, p => p.personal.lastName, { kinds: TEXT }),
    rule('preferredName', /\b(preferred|nick|known as) ?name\b|\bnickname\b/, p => p.personal.preferredName || p.personal.firstName,
      { kinds: TEXT }),
    rule('fullName', /^(your |full |legal |candidate |applicant |complete )*name$|\bfull (legal )?name\b|\b(legal|candidate|applicant)s? name\b|\bname as per\b/,
      p => U().fullName(p), { kinds: TEXT }),
    rule('email', /\be ?mail\b/, p => p.personal.email,
      { not: /\b(alternate|alternative|secondary|referr\w*|manager|supervisor|reference|recruiter)\b/ }),
    rule('phoneCode', /\b(country|phone|dial(l)?ing|calling|mobile) (phone )?code\b|\bcountry code\b|\bisd( code)?\b/,
      p => uniq([`${p.personal.phoneCountry} (${p.personal.phoneCountryCode})`, p.personal.phoneCountryCode,
        p.personal.phoneCountry, String(p.personal.phoneCountryCode || '').replace('+', '')])),
    rule('phoneType', /\b(phone|device|number|contact) type\b|\bphone device\b|\btype of phone\b/,
      p => uniq([p.personal.phoneType, 'Mobile', 'Mobile Phone', 'Cell', 'Cell Phone', 'Personal Mobile'])),
    rule('phoneExt', /\b(phone )?extension\b|^ext$/, () => null, { skip: true }),
    rule('phone', /\b(phone|mobile|cell|telephone|whatsapp)\b|\bcontact (number|no)\b/,
      (p, c) => (c && c.hasPhoneCode ? [U().phoneNational(p), U().phoneIntl(p)] : [U().phoneIntl(p), U().phoneNational(p)]),
      { not: /\b(code|type|extension|emergency|reference|alternate|alternative|landline|home|office|fax)\b/ }),

    // Address
    rule('address1', /\baddress ?(line)? ?(1|one)\b|\bstreet( address)?\b|^(current |permanent |residential |home |mailing |postal )?address$/,
      p => p.address.line1, { learn: 'address.line1' }),
    rule('address2', /\baddress ?(line)? ?(2|two)\b|\bapartment\b|\bsuite\b/, p => p.address.line2, { skipIfBlank: true }),
    rule('postalCode', /\b(postal|zip|pin) ?code\b|\bpincode\b|\bzip\b|\bpost ?code\b/, p => p.address.postalCode,
      { learn: 'address.postalCode' }),
    rule('city', /\b(city|town)\b/, p => p.address.city,
      { not: /\b(birth|institut\w*|college|universit\w*|school|preferred|job|office)\b/ }),
    rule('state', /\b(state|province|region)\b/, p => p.address.state,
      { not: /\b(birth|institut\w*|college|universit\w*|school|statement|united states)\b/, maxWords: 6 }),
    rule('country', /\bcountry\b/, p => p.address.country,
      { not: /\b(code|phone|dial\w*|institut\w*|college|universit\w*|school|birth|citizen\w*)\b/, maxWords: 6 }),
    rule('location', /\b(current|present|your) (location|residence)\b|\bwhere are you (currently )?(located|based|living)\b|^location$|\bcity of residence\b|\bcurrently (located|based|residing)\b/,
      p => uniq([U().location(p), `${p.address.city}, ${p.address.country}`, p.address.city])),

    // Links
    rule('linkedin', /\blinked ?in\b/, p => p.links.linkedin),
    rule('github', /\bgit ?hub\b/, p => p.links.github, { learn: 'links.github' }),
    rule('twitter', /\btwitter\b/, p => p.links.twitter, { skipIfBlank: true }),
    rule('website', /\b(website|portfolio|personal (site|url|page|link)|blog|homepage|web site)\b/,
      p => p.links.website || p.links.portfolio),

    // Experience summary
    rule('yearsExp', /\bexperience\b/, p => { const y = U().years(p); return uniq([y.decimal, y.int]); },
      { and: /\b(years?|yrs?|total|overall|how (many|much)|duration)\b/, not: /\b(with|using|describe|tell|explain|summar\w*)\b/,
        notKinds: ['textarea', 'checkbox'] }),
    rule('currentCompany', /\b(current|present|most recent|latest|last) (company|employer|organi[sz]ation)\b|\bcurrently (employed|working) (with|at|for)\b/,
      p => U().currentJob(p) && U().currentJob(p).company),
    rule('currentTitle', /\b(current|present|most recent|latest|last) (job title|title|designation|position|role)\b/,
      p => U().currentJob(p) && U().currentJob(p).title),

    // Screening answers (learned into the profile the first time you answer them)
    rule('noticePeriod', /\bnotice period\b|\bhow soon (can|could) you (join|start)\b|\bwhen can you (join|start)\b|\bjoining (time|period)\b|\bavailability to (join|start)\b/,
      p => p.preferences.noticePeriod, { learn: 'preferences.noticePeriod' }),
    rule('currentCtc', /\bcurrent (annual |fixed |total )?(ctc|salary|compensation|package|pay|remuneration)\b|\bpresent (ctc|salary|package)\b/,
      p => p.preferences.currentCtc, { learn: 'preferences.currentCtc' }),
    rule('expectedCtc', /\bexpected (annual |fixed |total )?(ctc|salary|compensation|package|pay|remuneration)\b|\b(desired|target) (annual )?(salary|compensation|pay|ctc)\b|\b(salary|compensation|ctc) expectations?\b/,
      p => p.preferences.expectedCtc, { learn: 'preferences.expectedCtc' }),
    rule('relocate', /\brelocat\w*\b/, p => p.preferences.willingToRelocate, { learn: 'preferences.willingToRelocate' }),
    rule('workFromOffice', /\b(work|working|report|commute)\b.*\b(office|on ?site|client location|hybrid|in person)\b|\b(office|onsite|on site|hybrid) (work|model|setup)\b/,
      p => p.preferences.workFromOffice, { learn: 'preferences.workFromOffice' }),
    rule('sponsorship', /\bsponsor\w*\b|\bvisa\b.*\b(require|need)\w*\b|\b(require|need)\w*\b.*\bvisa\b/,
      p => p.preferences.requiresSponsorship, { learn: 'preferences.requiresSponsorship' }),
    rule('workAuth', /\b(authori[sz]ed|eligible|permitted|legally able|right) to work\b|\bwork (authori[sz]ation|permit|eligibility)\b|\blegally (authori[sz]ed|eligible)\b/,
      p => p.preferences.authorizedToWork, { learn: 'preferences.authorizedToWork' }),
    rule('heardFrom', /\bhow did you (hear|learn|find|come)\b|\bwhere did you (hear|find|see|learn|come)\b|\bhear about\b|\b(job|application|referral|candidate) source\b|^source$/,
      p => p.preferences.howDidYouHear, { learn: 'preferences.howDidYouHear' }),

    // Voluntary disclosures — only filled if you set them
    rule('gender', /\bgender\b|^sex$/, p => p.eeo.gender, { not: /\borientation\b/, learn: 'eeo.gender' }),
    rule('ethnicity', /\b(ethnicity|ethnic|race|racial)\b/, p => p.eeo.ethnicity, { learn: 'eeo.ethnicity' }),
    rule('veteran', /\bveteran\b|\bmilitary\b|\barmed forces\b/, p => p.eeo.veteran, { learn: 'eeo.veteran' }),
    rule('disability', /\bdisabilit\w*|\bhandicap\w*|\bdifferently abled\b|\bpwd\b/, p => p.eeo.disability, { learn: 'eeo.disability' }),
    rule('dob', /\b(date of birth|birth ?date|dob|birthday)\b/,
      p => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.personal.dateOfBirth || ''); return m ? { date: { year: m[1], month: m[2], day: m[3] } } : null; },
      { learn: 'personal.dateOfBirth' }),
    rule('nationality', /\bnationality\b|\bcitizenship\b|\bcitizen of\b/, p => p.personal.nationality, { learn: 'personal.nationality' }),

    // Lists
    rule('languages', /^languages?( known| spoken)?$|\blanguages? (known|spoken|you (speak|know))\b|\bwhich languages\b/,
      p => (p.languages || []).map(l => l.name), { multi: true }),
    rule('skills', /\bskills?\b|\btechnologies\b|\btech stack\b/, p => p.skills || [],
      { multi: true, not: /\b(rate|level|years?|describe|how)\b/, kinds: ['multiselect', 'text', 'textarea', 'combobox'] }),
    rule('summary', /\b(professional |career |profile )?summary\b|\babout (yourself|you)\b|\btell us about yourself\b|\bintroduce yourself\b|\bbio\b/,
      p => p.summary.about, { kinds: ['textarea', 'text'] }),
    rule('headline', /\bheadline\b|\bprofessional title\b/, p => p.summary.headline, { kinds: TEXT }),
  ];

  const BY_ID = Object.fromEntries(RULES.map(r => [r.id, r]));

  const AUTOCOMPLETE = {
    'given-name': 'firstName', 'family-name': 'lastName', 'additional-name': 'middleName', name: 'fullName',
    nickname: 'preferredName', email: 'email', tel: 'phone', 'tel-national': 'phone', 'tel-country-code': 'phoneCode',
    'street-address': 'address1', 'address-line1': 'address1', 'address-line2': 'address2',
    'address-level2': 'city', 'address-level1': 'state', 'postal-code': 'postalCode', country: 'country',
    'country-name': 'country', organization: 'currentCompany', 'organization-title': 'currentTitle', bday: 'dob', url: 'website',
  };

  const isBlank = v => v == null || v === '' || (Array.isArray(v) && !v.some(x => x != null && x !== ''));

  function attrHints(f) {
    const el = f && f.el;
    if (!el || !el.getAttribute) return '';
    return N().cleanAttr([el.getAttribute('name'), el.id, el.getAttribute('data-automation-id'),
      el.getAttribute('data-qa'), el.getAttribute('data-testid')].filter(Boolean).join(' '));
  }

  function applicable(r, f, sec, text) {
    if (r.section ? r.section !== sec : !!sec) return false;
    if (r.kinds && !r.kinds.includes(f.kind)) return false;
    if (r.notKinds && r.notKinds.includes(f.kind)) return false;
    if (!r.re.test(text)) return false;
    if (r.and && !r.and.test(text)) return false;
    if (r.not && r.not.test(text)) return false;
    if (r.maxWords && text.split(' ').length > r.maxWords) return false;
    return true;
  }

  function run(r, p, ctx, f) {
    let v;
    try { v = r.get(p, ctx || {}, f); } catch (e) { v = null; }
    return { rule: r, value: isBlank(v) ? null : v };
  }

  const REPEATING = new Set(['experience', 'education', 'language', 'website', 'certification']);

  /** → { rule, value } | null. `value` is null when the rule matched but the profile is empty. */
  function evaluate(f, profile, ctx) {
    const sec = f.section && REPEATING.has(f.section.type) ? f.section.type : null;
    const q = N().stripFiller(N().clean(f.question));
    for (const text of [q, attrHints(f)]) {
      if (!text) continue;
      for (const r of RULES) if (applicable(r, f, sec, text)) return run(r, profile, ctx, f);
    }
    const ac = f.el && f.el.getAttribute && (f.el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
    if (!sec && ac && AUTOCOMPLETE[ac]) {
      const r = BY_ID[AUTOCOMPLETE[ac]];
      if (r && (!r.kinds || r.kinds.includes(f.kind))) return run(r, profile, ctx, f);
    }
    return null;
  }

  function isPhoneCodeQuestion(question) {
    return BY_ID.phoneCode.re.test(N().clean(question));
  }

  AF.rules = { RULES, BY_ID, evaluate, isPhoneCodeQuestion, isBlank, REPEATING, levelCands };
})(typeof globalThis !== 'undefined' ? globalThis : self);
