import { existsSync, readdirSync } from 'node:fs';
import { config } from '../../src/config.js';
import { sequelize } from '../../src/db.js';
import { Attachment } from '../../src/models/index.js';
import { PDF, attachPdf, createDraft, setupWorld, submitted } from '../../test-support/world.js';

let world;
let id;
beforeAll(async () => {
  world = await setupWorld();
  id = await createDraft(world);
});
afterAll(() => sequelize.close());

const upload = (buffer, filename, contentType, who = 'applicantA', requestId = id) => world.agents[who]
  .post(`/api/requests/${requestId}/attachments`).attach('file', buffer, { filename, contentType });

describe('încărcare', () => {
  test('PDF valid: 201, nume intern generat, fișier salvat pe disc', async () => {
    const res = await upload(PDF, '../../carnet.pdf', 'application/pdf').expect(201);
    const listed = res.body.attachments[0];
    expect(listed).toMatchObject({ originalName: 'carnet.pdf', mimeType: 'application/pdf', sizeBytes: PDF.length });
    expect(listed.storedName).toBeUndefined();
    const stored = await Attachment.findByPk(listed.id);
    expect(stored.storedName).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(existsSync(`${config.uploadDir}/${stored.storedName}`)).toBe(true);
  });

  test('PNG și JPEG valide sunt acceptate', async () => {
    await upload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), 'poza.png', 'image/png').expect(201);
    await upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]), 'scan.jpg', 'image/jpeg').expect(201);
  });

  test.each([
    ['executabil', Buffer.from('MZ\x90\x00'), 'virus.exe', 'application/octet-stream'],
    ['text deghizat în PDF (semnătură greșită)', Buffer.from('nu sunt pdf'), 'fals.pdf', 'application/pdf'],
    ['extensie nepotrivită', PDF, 'document.png', 'application/pdf'],
    ['HTML', Buffer.from('<script>alert(1)</script>'), 'x.html', 'text/html'],
  ])('%s → 415', async (_name, buffer, filename, type) => {
    const res = await upload(buffer, filename, type).expect(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');
  });

  test('fișier peste 2 MB → 413, nimic salvat', async () => {
    const before = await Attachment.count();
    const big = Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024)]);
    const res = await upload(big, 'mare.pdf', 'application/pdf').expect(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    expect(await Attachment.count()).toBe(before);
  });

  test('fără fișier → 422; câmp greșit → 422', async () => {
    await world.agents.applicantA.post(`/api/requests/${id}/attachments`).expect(422);
    await world.agents.applicantA.post(`/api/requests/${id}/attachments`)
      .attach('alt', PDF, { filename: 'a.pdf', contentType: 'application/pdf' }).expect(422);
  });

  test('al șaselea fișier → 422 și nu rămâne fișier orfan pe disc', async () => {
    await upload(PDF, 'patru.pdf', 'application/pdf').expect(201);
    await upload(PDF, 'cinci.pdf', 'application/pdf').expect(201);
    const filesBefore = readdirSync(config.uploadDir).length;
    const res = await upload(PDF, 'sase.pdf', 'application/pdf').expect(422);
    expect(res.body.error.code).toBe('TOO_MANY_FILES');
    expect(readdirSync(config.uploadDir).length).toBe(filesBefore);
  });

  test('după depunere nu se mai pot atașa fișiere (409)', async () => {
    const other = await submitted(world);
    const res = await attachPdf(world, other).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATE');
  });
});

describe('descărcare', () => {
  test('proprietarul descarcă exact octeții încărcați', async () => {
    const res = await upload(PDF, 'descarc.pdf', 'application/pdf', 'applicantB', await createDraft(world, 'applicantB')).expect(201);
    const requestId = res.body.id;
    const attId = res.body.attachments[0].id;
    const file = await world.agents.applicantB.get(`/api/requests/${requestId}/attachments/${attId}`)
      .buffer(true).parse((r, cb) => { const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); })
      .expect(200);
    expect(Buffer.compare(file.body, PDF)).toBe(0);
    // Administratorul poate descărca (vede toate cererile); atașament inexistent → 404.
    await world.agents.admin.get(`/api/requests/${requestId}/attachments/${attId}`).expect(200);
    await world.agents.applicantB.get(`/api/requests/${requestId}/attachments/999999`).expect(404);
  });
});
