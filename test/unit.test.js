// Run: node test/unit.test.js — pure logic tests (no browser).
const path = require('path');
const vm = require('vm');
const fs = require('fs');
const ctx = { console };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['normalize.js', 'defaults.js', 'rules.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/shared', f), 'utf8'), ctx, { filename: f });
}
const AF = ctx.AF;
const P = AF.defaults.profile();
const C = { jobTitle: 'Senior Data Scientist', companyTokens: AF.norm.tokens('fractal'), hasPhoneCode: true };
let pass = 0, fail = 0;
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; } else { fail++; console.log('FAIL', name, '\n   got ', g, '\n   want', w); }
}
const ev = (q, kind = 'text', section = null) => {
  const r = AF.rules.evaluate({ question: q, kind, section }, P, C);
  return r ? [r.rule.id, r.value] : null;
};

// Screenshot questions
eq('18', ev('Are you at least 18 years of age?', 'listbox'), ['age18', 'Yes']);
eq('type edu', ev('Type of Education', 'listbox')[0], 'edu.type');
eq('roll', ev('Enter the Roll number/ Seat Number / Registration Number of your Highest Education Qualification', 'textarea'), ['edu.rollNumber', null]);
eq('inst state', ev('The Institution where you completed your highest education qualification is located in which State?', 'listbox'), ['edu.instState', 'Tamil Nadu']);
eq('inst country', ev('The Institution where you completed your highest education qualification is located in which Country?', 'listbox'), ['edu.instCountry', 'India']);
eq('role', ev('Please select the role you are applying for', 'listbox'), ['applyingRole', ['Senior Data Scientist']]);
eq('office', ev('Are you comfortable working from office or at client location?', 'listbox'), ['workFromOffice', null]);
eq('prior eval', ev('Have you undergone any prior evaluation at Fractal or any of its entities in the form of test / interview (online or offline) in the last 6 months ?', 'listbox'), null);

// Workday My Information
eq('first', ev('First Name')[1], 'Vignesh');
eq('last', ev('Last Name')[1], 'R');
eq('email', ev('Email Address')[1], 'vckiyer@gmail.com');
eq('phone code', ev('Country Phone Code', 'multiselect')[1][0], 'India (+91)');
eq('phone type', ev('Phone Device Type', 'listbox')[1][0], 'Mobile');
eq('phone', ev('Phone Number')[1][0], '8608577937');
eq('city', ev('City')[1], 'Bengaluru');
eq('state', ev('State', 'listbox')[1], 'Karnataka');
eq('country', ev('Country', 'listbox')[1], 'India');
eq('postal', ev('Postal Code'), ['postalCode', null]);
eq('heard', ev('How Did You Hear About Us?', 'multiselect'), ['heardFrom', null]);
eq('linkedin', ev('LinkedIn Profile URL')[1], 'https://www.linkedin.com/in/vcky');
eq('years', ev('Total years of experience')[0], 'yearsExp');
eq('years python', ev('How many years of experience do you have with Python?'), null);
eq('notice', ev('What is your notice period?', 'listbox')[0], 'noticePeriod');
eq('exp ctc', ev('Expected CTC (in LPA)')[0], 'expectedCtc');
eq('reason state', ev('Please state your reason for leaving your last job and what you learned', 'textarea'), null);

// Sections
const ex1 = { type: 'experience', index: 1 };
eq('exp title', ev('Job Title', 'text', ex1)[1], 'Senior Data Scientist');
eq('exp company', ev('Company', 'text', ex1)[1], 'Infra.Market');
eq('exp from', ev('From', 'date', ex1)[1], { date: { year: '2023', month: '06' } });
eq('exp to', ev('To', 'date', ex1)[1], { date: { year: '2025', month: '08' } });
eq('exp current0', ev('I currently work here', 'checkbox', { type: 'experience', index: 0 })[1], 'Yes');
eq('exp to current', ev('To', 'date', { type: 'experience', index: 0 })[1], null);
eq('exp desc', ev('Role Description', 'textarea', ex1)[0], 'exp.description');
const ed = { type: 'education', index: 0 };
eq('edu school', ev('School or University', 'text', ed)[1], 'Sri Shakthi Institute of Engineering & Technology');
eq('edu degree', ev('Degree', 'listbox', ed)[1][0], 'Bachelor of Engineering');
eq('edu field', ev('Field of Study', 'multiselect', ed)[1][0], 'Computer Science Engineering');
eq('edu gpa', ev('Overall Result (GPA)', 'text', ed)[1], '7.3');
eq('edu to', ev('To (Actual or Expected)', 'date', ed)[1], { date: { year: '2019', month: '' } });
eq('lang level', ev('Speaking', 'listbox', { type: 'language', index: 2 })[1][1], 'Beginner');

// Option matching
const pick = (c, o) => AF.norm.pickOption(c, o);
eq('yes', pick('Yes', ['Select One', 'Yes', 'No']), 1);
eq('yes prefix', pick('Yes', ['No, I am not', 'Yes, I am authorized']), 1);
eq('india code', pick(['India (+91)', '+91', 'India'], ['Indonesia (+62)', 'India (+91)', 'Iran (+98)']), 1);
eq('state', pick('Tamil Nadu', ['Karnataka', 'Kerala', 'Tamil Nadu', 'Telangana']), 2);
eq('bangalore', pick('Bengaluru', ['Mumbai', 'Bangalore', 'Pune']), 1);
eq('degree', pick(['Bachelor of Engineering', 'B.E'], ['High School', 'B.E/B.Tech', 'M.E/M.Tech', 'MBA']), 1);
eq('range', pick(['7.6', '7'], ['0-2 years', '2-5 years', '5-8 years', '8+ years']), 2);
eq('full time', pick(['Full Time'], ['Regular', 'Part Time', 'Distance']), 0);
eq('none vs no', pick('No', ['None of the above', 'No']), 1);
eq('no placeholder', pick('Select One', ['Select One', 'Yes']), -1);

// Signatures & similarity
const s1 = AF.norm.signature('Have you undergone any prior evaluation at Fractal or any of its entities in the last 6 months?', AF.norm.tokens('fractal'));
const s2 = AF.norm.signature('Have you undergone any prior evaluation at Acme Corp or any of its entities in the last 6 months?', AF.norm.tokens('acme'));
eq('company token', s1.includes('COMPANY'), true);
console.log('  sig:', s1);
console.log('  sim fractal/acme:', AF.norm.similarity(s1.split(' '), s2.split(' ')));
console.log('  sim 6 vs 12 months:', AF.norm.similarity('prior evaluation in the last 6 months', 'prior evaluation in the last 12 months'));
eq('years calc', AF.profileUtil.years(P, new Date(2026, 11, 10)), { decimal: '7.6', int: '7' });

// ── past-employer rule ──
const W = (q, company) => { const r = AF.rules.evaluate({ question: q, kind: 'radio', section: null }, P, { companyTokens: AF.norm.tokens(company) }); return r ? r.value : undefined; };
eq('worked: new company', W('Have you previously worked for Fractal?', 'fractal'), 'No');
eq('worked: past employer', W('Have you previously worked for LinkedIn?', 'linkedin'), 'Yes');
eq('worked: names past employer', W('Have you ever been employed by Verizon or its subsidiaries?', 'acme'), 'Yes');
eq('worked: former employee', W('Are you a former employee of Citigroup?', 'citi'), 'Yes');
eq('worked: here', W('Have you worked here before?', 'deloitte'), 'No');
eq('worked: two-word employer', W('Have you worked at Infra.Market before?', 'infra'), 'Yes');
eq('worked: skill question untouched', W('Have you ever worked with Python before?', 'acme'), undefined);
eq('worked: relatives untouched', W('Do any of your relatives work at Deloitte, now or previously?', 'deloitte'), undefined);

// ── engine resolution order (DOM-free parts) ──
for (const f of ['store.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/shared', f), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/content/engine.js'), 'utf8'), ctx);
const S = AF.store, E = AF.engine;
S.profile = AF.defaults.profile(); S.settings = AF.defaults.settings();
S.answers = {
  'previously worked COMPANY': { q: 'Have you previously worked for Fractal?', a: 'No', hits: 1, updated: 1 },
  'undergone prior evaluation COMPANY entity form test interview online offline last 6 month': { q: '…', a: 'No', hits: 1, updated: 1 },
  'willing travel': { q: 'Are you willing to travel?', a: 'Yes', hits: 2, updated: 2 },
  'first name': { q: 'First Name', a: 'Vicky', hits: 0, updated: 3 },
};
const res = (q, company, kind = 'listbox') => { E.ctx = { companyTokens: AF.norm.tokens(company || '').filter(t => t.length >= 3), jobTitle: 'X' }; const r = E.resolve({ question: q, kind, section: null }); return [r.source, r.value]; };
eq('memory beats profile', res('First Name', '', 'text'), ['memory', 'Vicky']);
eq('exact memory', res('Are you willing to travel?'), ['memory', 'Yes']);
eq('company wildcard (host slug differs)', res('Have you undergone any prior evaluation at Wells Fargo or any of its entities in the form of test / interview (online or offline) in the last 6 months?', 'wf'), ['fuzzy', 'No']);
eq('number guard', res('Have you undergone any prior evaluation at Acme or any of its entities in the form of test / interview (online or offline) in the last 12 months?', 'acme')[0], null);
eq('computed rule outranks memory', res('Have you previously worked for LinkedIn?', 'linkedin', 'radio'), ['profile', 'Yes']);
eq('rephrased travel', res('Are you willing to travel for work?')[0], 'fuzzy');
eq('unrelated stays unknown', res('Do you have a valid driving licence?'), [null, null]);
eq('sectioned memory isolated', E.keyFor({ question: 'Job Title', section: { type: 'experience', index: 1 } }), '§experience1 job title');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
