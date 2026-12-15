// A small imitation of Workday's application DOM (automation ids, button dropdowns,
// search prompts with pills, split date inputs, "Add" sections, multi-step SPA).
(function () {
  const COMPANY = new URLSearchParams(location.search).get('company') || 'Fractal';
  let uid = 0;
  const id = () => 'w' + (++uid);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const STATES = ['Andhra Pradesh', 'Delhi', 'Gujarat', 'Karnataka', 'Kerala', 'Maharashtra', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal'];
  const COUNTRIES = ['Australia', 'Canada', 'Germany', 'India', 'Singapore', 'United Kingdom', 'United States of America'];
  const SKILLS = ['Python', 'Python (Programming Language)', 'Machine Learning', 'Generative AI', 'LangChain', 'SQL', 'Structured Query Language (SQL)', 'PyTorch', 'TensorFlow', 'Tableau', 'Power BI', 'Docker', 'Git', 'Java', 'AWS', 'Amazon Web Services (AWS)', 'Google Cloud Platform (GCP)', 'Natural Language Processing (NLP)', 'Large Language Models (LLM)', 'NumPy', 'Pandas', 'Data Modeling'];
  const PHONE_CODES = ['Indonesia (+62)', 'India (+91)', 'Iran (+98)', 'United States of America (+1)'];

  // ── widgets ──
  function closeLists() { document.querySelectorAll('[data-automation-id="activeListContainer"]').forEach(n => n.remove()); }
  function openList(anchor, options, onPick) {
    closeLists();
    const r = anchor.getBoundingClientRect();
    const box = h('<div data-automation-id="activeListContainer"><ul role="listbox"></ul></div>');
    box.style.left = (r.left + scrollX) + 'px'; box.style.top = (r.bottom + scrollY) + 'px';
    const ul = box.firstElementChild;
    if (!options.length) ul.append(h('<div data-automation-id="noItems">No Items.</div>'));
    options.forEach(o => {
      const li = h(`<li role="option" aria-selected="false"><div data-automation-id="promptOption">${o}</div></li>`);
      li.addEventListener('click', e => { e.stopPropagation(); onPick(o); closeLists(); });
      ul.append(li);
    });
    document.body.append(box);
  }
  document.addEventListener('mousedown', e => { if (!e.target.closest('[data-automation-id="activeListContainer"], [aria-haspopup], [data-automation-id="searchBox"]')) closeLists(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLists(); });

  function text(label, opts = {}) {
    const i = id();
    return h(`<div data-automation-id="formField-${i}"><label for="${i}">${label}${opts.req ? '<abbr title="required">*</abbr>' : ''}</label>
      <div>${opts.area ? `<textarea id="${i}"></textarea>` : `<input type="text" id="${i}" ${opts.req ? 'aria-required="true"' : ''}>`}</div></div>`);
  }
  function listbox(label, options, opts = {}) {
    const i = id();
    const el = h(`<div data-automation-id="formField-${i}"><label for="${i}">${label}${opts.req ? '<abbr title="required">*</abbr>' : ''}</label>
      <div><button type="button" id="${i}" aria-haspopup="listbox" aria-label="${label} Select One ${opts.req ? 'Required' : ''}" value="">Select One</button></div></div>`);
    const btn = el.querySelector('button');
    btn.addEventListener('click', () => openList(btn, options, o => { btn.textContent = o; btn.value = o; }));
    return el;
  }
  function multiselect(label, options, opts = {}) {
    const i = id();
    const el = h(`<div data-automation-id="formField-${i}"><label for="${i}">${label}${opts.req ? '<abbr title="required">*</abbr>' : ''}</label>
      <div data-automation-id="multiSelectContainer"><div data-automation-id="selectedItemList"></div>
      <input type="text" data-automation-id="searchBox" id="${i}" placeholder="Search"></div></div>`);
    const input = el.querySelector('input'), pills = el.querySelector('[data-automation-id="selectedItemList"]');
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const t = input.value.trim().toLowerCase();
      const hits = options.filter(o => o.toLowerCase().includes(t) || o.toLowerCase().split(/[^a-z0-9+]+/).some(w => w && w.startsWith(t)));
      setTimeout(() => openList(input, hits, o => {
        if (opts.single) pills.innerHTML = '';
        pills.append(h(`<div data-automation-id="selectedItem" title="${o}">${o} <span data-automation-id="DELETE_charm">×</span></div>`));
        input.value = '';
      }), 120); // results arrive a moment later, like the real thing
    });
    pills.addEventListener('click', e => { if (e.target.matches('[data-automation-id="DELETE_charm"]')) e.target.parentElement.remove(); });
    return el;
  }
  function date(label, yearOnly, opts = {}) {
    const i = id();
    return h(`<div data-automation-id="formField-${i}"><label id="${i}">${label}${opts.req ? '<abbr title="required">*</abbr>' : ''}</label>
      <div data-automation-id="dateInputWrapper">
        ${yearOnly ? '' : '<input data-automation-id="dateSectionMonth-input" aria-label="Month" placeholder="MM" maxlength="2">'}
        <input data-automation-id="dateSectionYear-input" aria-label="Year" placeholder="YYYY" maxlength="4"></div></div>`);
  }
  function checkbox(label) {
    const i = id();
    return h(`<div data-automation-id="formField-${i}"><input type="checkbox" id="${i}"><label for="${i}" style="display:inline">${label}</label></div>`);
  }
  function radios(label, options) {
    const i = id();
    const el = h(`<fieldset data-automation-id="formField-${i}" style="border:0;padding:0;margin:16px 0"><legend><label>${label}<abbr>*</abbr></label></legend></fieldset>`);
    options.forEach((o, k) => el.append(h(`<div><input type="radio" name="${i}" id="${i}_${k}" value="${o}"><label for="${i}_${k}" style="display:inline">${o}</label></div>`)));
    return el;
  }
  function section(title, groupTitle, makeFields) {
    const sid = id();
    const el = h(`<div role="group" aria-labelledby="${sid}" style="margin:24px 0"><h3 id="${sid}">${title}</h3><div class="groups"></div><button type="button" data-automation-id="add-button">Add</button></div>`);
    const groups = el.querySelector('.groups'), add = el.querySelector('button');
    add.addEventListener('click', () => {
      const n = groups.children.length + 1, gid = id();
      const g = h(`<div class="group" role="group" aria-labelledby="${gid}"><h4 id="${gid}">${groupTitle} ${n}</h4></div>`);
      makeFields(g);
      setTimeout(() => { groups.append(g); add.textContent = 'Add Another'; }, 150);
    });
    return el;
  }

  // ── steps ──
  const STEPS = [
    ['My Information', root => {
      root.append(multiselect('How Did You Hear About Us?', ['LinkedIn', 'Naukri', 'Company Website', 'Employee Referral', 'Indeed'], { req: true, single: true }));
      root.append(radios(`Have you previously worked for ${COMPANY}?`, ['Yes', 'No']));
      root.append(listbox('Country', COUNTRIES, { req: true }));
      root.append(h('<h3>Legal Name</h3>'));
      root.append(text('First Name', { req: true }), text('Last Name', { req: true }));
      root.append(h('<h3>Address</h3>'));
      root.append(text('Address Line 1', { req: true }), text('City', { req: true }), listbox('State', STATES, { req: true }), text('Postal Code', { req: true }));
      root.append(h('<h3>Email Address</h3>'), text('Email Address', { req: true }));
      root.append(h('<h3>Phone</h3>'), listbox('Phone Device Type', ['Landline', 'Mobile', 'Telephone'], { req: true }),
        multiselect('Country Phone Code', PHONE_CODES, { req: true, single: true }), text('Phone Number', { req: true }), text('Phone Extension'));
    }],
    ['My Experience', root => {
      root.append(section('Work Experience', 'Work Experience', g => {
        g.append(text('Job Title', { req: true }), text('Company', { req: true }), text('Location'));
        const cb = checkbox('I currently work here');
        const to = date('To', false, { req: true });
        cb.querySelector('input').addEventListener('change', e => { to.style.display = e.target.checked ? 'none' : ''; });
        g.append(cb, date('From', false, { req: true }), to, text('Role Description', { area: true }));
      }));
      root.append(section('Education', 'Education', g => {
        g.append(text('School or University', { req: true }),
          listbox('Degree', ['High School', "Associate's Degree", 'Bachelor of Engineering (B.E.)', 'B.Tech', "Master's Degree", 'MBA', 'PhD'], { req: true }),
          multiselect('Field of Study', ['Computer Science', 'Computer Science and Engineering', 'Data Science', 'Electrical Engineering', 'Mechanical Engineering']),
          text('Overall Result (GPA)'), date('From', true), date('To (Actual or Expected)', true));
      }));
      root.append(section('Languages', 'Languages', g => {
        g.append(listbox('Language', ['English', 'French', 'Hindi', 'Japanese', 'Tamil'], { req: true }), checkbox('I am fluent in this language'),
          listbox('Reading', ['Beginner', 'Intermediate', 'Advanced', 'Native']), listbox('Speaking', ['Beginner', 'Intermediate', 'Advanced', 'Native']));
      }));
      root.append(h('<h3>Skills</h3>'), multiselect('Type to Add Skills', SKILLS));
      root.append(h('<h3>Resume/CV</h3>'));
      root.append(h('<div class="drop" data-automation-id="file-upload-drop-zone">Upload a file or drag and drop here<input type="file" data-automation-id="file-upload-input-ref" style="display:none"></div>'));
      root.append(section('Websites', 'Websites', g => g.append(text('URL', { req: true }))));
      root.append(text('LinkedIn Profile'));
    }],
    ['Application Questions', root => {
      root.append(h('<h2>Application Questions</h2>'));
      root.append(listbox('Are you at least 18 years of age?', ['Yes', 'No'], { req: true }));
      root.append(listbox('Type of Education', ['Full Time', 'Part Time', 'Distance / Correspondence'], { req: true }));
      root.append(text('Enter the Roll number/ Seat Number / Registration Number of your Highest Education Qualification', { req: true, area: true }));
      root.append(listbox('The Institution where you completed your highest education qualification is located in which <b>State</b>?', STATES, { req: true }));
      root.append(listbox('The Institution where you completed your highest education qualification is located in which <b>Country</b>?', COUNTRIES, { req: true }));
      root.append(listbox('Please select the role you are applying for', ['Data Scientist', 'Senior Data Scientist', 'Lead Data Scientist', 'Data Engineer'], { req: true }));
      root.append(listbox('Are you comfortable working from office or at client location?', ['Yes', 'No'], { req: true }));
      root.append(listbox(`<b>Have you undergone any prior evaluation at ${COMPANY} or any of its entities  in the form of test / interview (online or offline) in the last 6 months ?</b>`, ['Yes', 'No'], { req: true }));
      root.append(listbox('What is your notice period?', ['Immediate', '15 Days', '30 Days', '60 Days', '90 Days'], { req: true }));
      root.append(text('Expected CTC (in LPA)', { req: true }));
      root.append(listbox('Total years of experience', ['0-2 Years', '2-5 Years', '5-8 Years', '8+ Years'], { req: true }));
    }],
    ['Voluntary Disclosures', root => {
      root.append(listbox('Gender', ['Male', 'Female', 'Prefer not to say'], { req: true }));
      root.append(checkbox('I have read and consent to the terms and conditions'));
    }],
  ];
  let step = Number(new URLSearchParams(location.search).get('step') || 0);
  function render() {
    closeLists();
    document.getElementById('steps').innerHTML = STEPS.map((s, i) => `<span class="${i === step ? 'on' : ''}">${s[0]}</span>`).join('');
    const app = document.getElementById('app');
    app.innerHTML = '';
    STEPS[step][1](app);
  }
  window.mockGo = n => { step = n; render(); };
  document.getElementById('next').addEventListener('click', () => { if (step < STEPS.length - 1) { step++; setTimeout(render, 300); } });
  document.getElementById('back').addEventListener('click', () => { if (step > 0) { step--; render(); } });
  render();
})();
