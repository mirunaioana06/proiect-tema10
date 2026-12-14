// Demonstrație M2 prin API, fără interfață: parcurge fluxul complet și afișează cronologia AUD.
// Cerințe: serverul pornit (npm run dev) și baza populată (npm run seed).
// Rulare: npm run demo   (opțional: $env:API_URL="http://localhost:3000")
const BASE = process.env.API_URL || 'http://localhost:3000';
const PASSWORD = process.env.SEED_PASSWORD || 'Demo-Local-2026!';

// Un „browser” minimal: păstrează cookie-ul de sesiune între cereri.
function client(label) {
  let cookie = '';
  async function call(method, path, body) {
    const headers = cookie ? { cookie } : {};
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(`${BASE}/api${path}`, { method, headers, body: payload });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const data = res.status === 204 ? null : await res.json();
    return { status: res.status, data };
  }
  return {
    label,
    call,
    login: (email) => call('POST', '/auth/login', { email, password: PASSWORD }),
  };
}

function show(step, { status, data }, extra = '') {
  const summary = data?.error ? `${data.error.code}: ${data.error.message}` : (data?.status ?? '');
  console.log(`${String(step).padEnd(58)} → HTTP ${status} ${summary} ${extra}`);
}

const applicant = client('solicitant1');
const intruder = client('solicitant2');
const admin = client('admin');
const reviewer1 = client('evaluator1');
const reviewer2 = client('evaluator2');

for (const [c, email] of [[applicant, 'solicitant1'], [intruder, 'solicitant2'], [admin, 'admin'],
  [reviewer1, 'evaluator1'], [reviewer2, 'evaluator2']]) {
  const res = await c.login(`${email}@exemplu.test`);
  if (res.status !== 200) {
    console.error(`Autentificarea ${email} a eșuat (${res.status}). Ați rulat „npm run seed”? Serverul e pornit?`);
    process.exit(1);
  }
}

const reviewers = (await admin.call('GET', '/users?role=REVIEWER')).data.items;
const idOf = (name) => reviewers.find((r) => r.displayName === name).id;

let res = await applicant.call('POST', '/requests', {
  title: 'Adeverință pentru bursă – demonstrație M2', purpose: 'BURSA',
  details: 'Cerere creată de scriptul de demonstrație. Date sintetice.',
});
const id = res.data.id;
show(`1. solicitant1 creează cererea #${id}`, res);

const form = new FormData();
form.append('file', new Blob([Buffer.from('%PDF-1.4\n% demo\n%%EOF\n')], { type: 'application/pdf' }), 'carnet.pdf');
show('2. solicitant1 atașează carnet.pdf', await applicant.call('POST', `/requests/${id}/attachments`, form));
show('3. solicitant1 depune cererea', await applicant.call('POST', `/requests/${id}/submission`, {}));
show('4. solicitant2 încearcă să citească cererea (IDOR)', await intruder.call('GET', `/requests/${id}`));
show('5. admin încearcă să decidă (rolul nu dă drept)', await admin.call('POST', `/requests/${id}/decisions`, { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: 'Administratorul nu are voie.' }));
show('6. admin repartizează Evaluator Unu pe DOCUMENTE', await admin.call('POST', `/requests/${id}/assignments`, { stage: 'DOCUMENTE', reviewerId: idOf('Evaluator Unu') }));
res = await reviewer1.call('POST', `/requests/${id}/clarifications`, { stage: 'DOCUMENTE', question: 'Atașați carnetul vizat.' });
show('7. evaluator1 cere clarificări', res);
const clarificationId = res.data.clarifications.at(-1).id;
show('8. solicitant1 răspunde', await applicant.call('PUT', `/requests/${id}/clarifications/${clarificationId}`, { answer: 'Carnetul este vizat.' }));
show('9. evaluator1 aprobă etapa DOCUMENTE', await reviewer1.call('POST', `/requests/${id}/decisions`, { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: 'Documentele sunt complete.' }));
show('10. evaluator1 retrimite aceeași aprobare (dublare)', await reviewer1.call('POST', `/requests/${id}/decisions`, { stage: 'DOCUMENTE', outcome: 'APROBAT', reason: 'Documentele sunt complete.' }));
show('11. admin repartizează Evaluator Doi pe DECIZIE_FINALA', await admin.call('POST', `/requests/${id}/assignments`, { stage: 'DECIZIE_FINALA', reviewerId: idOf('Evaluator Doi') }));
show('12. evaluator1 (vechea repartizare) încearcă decizia finală', await reviewer1.call('POST', `/requests/${id}/decisions`, { stage: 'DECIZIE_FINALA', outcome: 'APROBAT', reason: 'Nu sunt desemnat aici.' }));
show('13. evaluator2 aprobă decizia finală', await reviewer2.call('POST', `/requests/${id}/decisions`, { stage: 'DECIZIE_FINALA', outcome: 'APROBAT', reason: 'Se aprobă eliberarea adeverinței.' }));

res = await applicant.call('GET', `/requests/${id}`);
show('14. solicitant1 vede rezultatul', res, `(decizii: ${res.data.decisions.map((d) => `${d.stage}=${d.outcome} „${d.reason}”`).join('; ')})`);
show('15. solicitant1 încearcă să citească jurnalul', await applicant.call('GET', `/requests/${id}/audit`));

res = await admin.call('GET', `/requests/${id}/audit`);
console.log(`\nCronologia AUD a cererii #${id} (văzută de admin):`);
console.table(res.data.events.map((e) => ({
  id: e.id, actor: e.actor?.displayName, actiune: e.action, etapa: e.stage,
  inainte: e.fromStatus, dupa: e.toStatus, rezultat: e.outcome,
})));
