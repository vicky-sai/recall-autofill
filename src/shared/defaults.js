/*
 * Recall Autofill — profile seeded from the resume, default settings, profile helpers.
 * Edit everything later in the extension's Settings page; this is only the first-run seed.
 */
(function (g) {
  'use strict';
  const AF = (g.AF = g.AF || {});

  const PROFILE = {
    version: 1,
    personal: {
      firstName: 'Vignesh',
      middleName: '',
      lastName: 'R',
      preferredName: '',
      email: 'vckiyer@gmail.com',
      phoneCountryCode: '+91',
      phoneCountry: 'India',
      phoneNumber: '8608577937',
      phoneType: 'Mobile',
      dateOfBirth: '',
      nationality: '',
      pronouns: '',
    },
    address: {
      line1: '',
      line2: '',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '',
      country: 'India',
    },
    links: {
      linkedin: 'https://www.linkedin.com/in/vcky',
      website: 'https://ur.link/viki',
      github: '',
      portfolio: '',
      twitter: '',
    },
    summary: {
      headline: 'Data Science / AI Engineer — Gen AI, LLM, ML',
      about: 'Versatile Data Wizard with rich tech experience, fuelled by deep passion for Data Technologies. ' +
        'Exploring opportunities in realms of Gen AI, Data Science & Data Analytics.',
      yearsOfExperience: '', // blank = calculated from work history
    },
    experience: [
      {
        company: 'Nextiva', title: 'AI Software Engineer', location: '', start: '2025-09', end: '', current: true,
        description: 'Working as a Conversational AI Engineer building bots for phone calls, SMS and live chat. ' +
          'Experienced in ASR, LLM and TTS models.',
      },
      {
        company: 'Infra.Market', title: 'Senior Data Scientist', location: '', start: '2023-06', end: '2025-08', current: false,
        description: 'Data Science: Built an end-to-end analytics app with Gen AI capabilities such as conversational AI and automated insight generation from uploaded Excel data using LLMs; built a RAG and LangChain based application for internal knowledge.\n' +
          'Data Analytics: Crafted end-to-end Looker Studio dashboards to distill complex datasets into actionable insights, helping make decisions faster.\n' +
          'Data Modelling: Architected and worked on data modelling — star and snowflake schema (developed facts and dimensions cube).',
      },
      {
        company: 'LinkedIn', title: 'Data Science & Analytics Engineer', location: '', start: '2022-03', end: '2023-06', current: false,
        description: 'NLP based sentiment analytics: brand analytics and influencer analytics using natural language processing.\n' +
          'Cheque validation using YOLO: used imaging models to verify the validity and correctness of cheques uploaded by ad agencies.\n' +
          'Driving scale for platform insights and analytics: intelligent automation of manual analytics (saved 500 hours of human effort).\n' +
          'Tableau dashboard analytics: built end-to-end Tableau dashboards visualising insights for various business verticals.',
      },
      {
        company: 'Citigroup', title: 'Specialist – Data Analytics', location: '', start: '2021-03', end: '2022-03', current: false,
        description: 'Digital analytics: managed paperless enrollments for marketing campaigns for retail banking and credit card customers, alongside BAU deliverables.\n' +
          'Credit cards loyalty assessment: identified customer spending behaviour to qualify them for earn & burn campaigns.\n' +
          'Routine analytics and impact assessment: executed BAU deliverables to identify outliers and pitfalls in existing campaigns.\n' +
          'Platform migration: converted legacy SAS code to the PySpark enterprise analytics platform, automating most manual effort.',
      },
      {
        company: 'Verizon', title: 'Data Scientist', location: '', start: '2019-04', end: '2021-03', current: false,
        description: 'Machine learning post-order accessory model: predicted the propensity of a customer to purchase an accessory after placing an order (increased secondary sales by 7.2%).\n' +
          'Sales retrospective analytics: measured the effectiveness of every Sales and Marketing campaign and provided recommendations.',
      },
    ],
    education: [
      {
        school: 'Sri Shakthi Institute of Engineering & Technology',
        degree: 'Bachelor of Engineering',
        degreeAliases: ['B.E', 'B.E.', 'BE', "Bachelor's Degree", 'Bachelors', 'Bachelor of Engineering (B.E.)', 'Undergraduate'],
        field: 'Computer Science Engineering',
        fieldAliases: ['Computer Science and Engineering', 'Computer Science', 'Computer Engineering', 'CSE'],
        start: '2015',
        end: '2019',
        gpa: '7.3',
        gpaScale: '10',
        educationType: 'Full Time',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        country: 'India',
        rollNumber: '',
      },
    ],
    skills: [
      'Python', 'Large Language Models', 'Machine Learning', 'Generative AI', 'LangChain', 'LangGraph', 'Agentic AI',
      'MCP', 'n8n', 'CrewAI', 'Pipecat', 'LiveKit', 'Voice AI', 'ASR', 'TTS', 'Java', 'GCP', 'AWS', 'SQL', 'NumPy',
      'Pandas', 'TensorFlow', 'PyTorch', 'Natural Language Processing', 'MLOps', 'Tableau', 'Power BI', 'Looker',
      'Data Modeling', 'Big Data Analytics', 'Git', 'Docker', 'Data Structures and Algorithms',
    ],
    languages: [
      { name: 'English', proficiency: 'Fluent' },
      { name: 'Tamil', proficiency: 'Fluent' },
      { name: 'Japanese', proficiency: 'Basic' },
    ],
    preferences: {
      noticePeriod: '',
      currentCtc: '',
      expectedCtc: '',
      willingToRelocate: '',
      workFromOffice: '',
      authorizedToWork: '',
      requiresSponsorship: '',
      howDidYouHear: '',
    },
    eeo: { gender: '', ethnicity: '', veteran: '', disability: '' },
  };

  const SETTINGS = {
    autoFill: 'ats',          // 'ats' = known job sites only, 'all', 'off'
    showPanel: true,
    highlight: true,
    learn: true,
    overwrite: false,         // never replace values already on the page
    expandSections: true,     // click "Add" on Workday so every job / degree gets a slot
    attachResume: true,
    fuzzyThreshold: 0.8,
    maxSkills: 15,
    disabledHosts: [],
  };

  const clone = o => JSON.parse(JSON.stringify(o));

  function monthIndex(ym) {
    const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(ym || '');
    return m ? Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : 0) : null;
  }

  const U = {
    fullName: p => [p.personal.firstName, p.personal.middleName, p.personal.lastName].filter(Boolean).join(' '),
    phoneNational: p => String(p.personal.phoneNumber || '').replace(/[^\d]/g, ''),
    phoneIntl: p => [p.personal.phoneCountryCode, String(p.personal.phoneNumber || '').replace(/[^\d]/g, '')].filter(Boolean).join(' '),
    currentJob: p => (p.experience || []).find(e => e.current) || (p.experience || [])[0] || null,
    location: p => [p.address.city, p.address.state, p.address.country].filter(Boolean).join(', '),
    websites: p => [p.links.website, p.links.portfolio, p.links.github].filter(Boolean),

    /** Total months worked, overlapping jobs counted once. */
    monthsOfExperience(p, now) {
      const d = now || new Date();
      const nowIdx = d.getFullYear() * 12 + d.getMonth();
      const iv = (p.experience || []).map(e => {
        const s = monthIndex(e.start);
        const en = e.current || !e.end ? nowIdx : monthIndex(e.end);
        return s == null || en == null || en < s ? null : [s, en];
      }).filter(Boolean).sort((a, b) => a[0] - b[0]);
      let total = 0, cs = null, ce = null;
      for (const [s, e] of iv) {
        if (cs == null) { cs = s; ce = e; continue; }
        if (s <= ce) ce = Math.max(ce, e); else { total += ce - cs; cs = s; ce = e; }
      }
      if (cs != null) total += ce - cs;
      return total;
    },

    years(p, now) {
      const override = String((p.summary && p.summary.yearsOfExperience) || '').trim();
      const n = override ? Number(override) : Math.round(U.monthsOfExperience(p, now) / 12 * 10) / 10;
      if (!isFinite(n)) return { decimal: override, int: override };
      return { decimal: String(n), int: String(Math.floor(n)) };
    },

    getPath(o, path) {
      return path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
    },
    setPath(o, path, v) {
      const ks = path.split('.');
      let a = o;
      for (let i = 0; i < ks.length - 1; i++) {
        if (a[ks[i]] == null) a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {};
        a = a[ks[i]];
      }
      a[ks[ks.length - 1]] = v;
    },
  };

  AF.defaults = { profile: () => clone(PROFILE), settings: () => clone(SETTINGS) };
  AF.profileUtil = U;
})(typeof globalThis !== 'undefined' ? globalThis : self);
