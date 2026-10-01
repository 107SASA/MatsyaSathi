// Public vs admin doctor payloads. Skipped (not faked) without a database.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { issueTokenPair } = await import('../src/modules/auth/tokens.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);
const tag = crypto.randomUUID().slice(0, 8);

let server;
let baseUrl;
let dbReason = null;
let doctor;
let admin;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await asService(async () => {
      doctor = await prisma.doctor.create({
        data: {
          name: `Dr. Test ${tag}`,
          qualification: 'MFSc',
          experienceYears: 5,
          phone: '+919800000001',
          email: `dr-${tag}@example.com`,
          languages: ['Hindi'],
        },
      });
      admin = await prisma.adminUser.create({
        data: { userId: `doctors-admin-${tag}`, passwordHash: 'x', role: 'SUPER_ADMIN' },
      });
    });
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

after(async () => {
  if (!dbReason) {
    await asService(async () => {
      await prisma.doctor.deleteMany({ where: { id: doctor?.id } });
      await prisma.adminUser.deleteMany({ where: { id: admin?.id } });
    });
  }
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

const get = (path, token) =>
  fetch(`${baseUrl}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

test('anonymous GET /doctors/:id and list omit phone and email', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const one = await (await get(`/doctors/${doctor.id}`)).json();
  assert.equal(one.name, doctor.name);
  assert.equal('phone' in one, false);
  assert.equal('email' in one, false);

  const list = await (await get(`/doctors?q=${encodeURIComponent(doctor.name)}`)).json();
  const row = list.items.find((d) => d.id === doctor.id);
  assert.ok(row);
  assert.equal('phone' in row, false);
  assert.equal('email' in row, false);
});

test('anonymous search cannot match on phone number', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const list = await (await get('/doctors?q=9800000001')).json();
  assert.equal(list.items.some((d) => d.id === doctor.id), false);
});

test('admin token keeps full doctor data; bad token is 401, not the public view', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const token = issueTokenPair({ sub: admin.id, role: 'SUPER_ADMIN', userId: admin.userId }).accessToken;
  const one = await (await get(`/doctors/${doctor.id}`, token)).json();
  assert.equal(one.phone, '+919800000001');
  assert.equal(one.email, `dr-${tag}@example.com`);

  const bad = await get(`/doctors/${doctor.id}`, 'not-a-token');
  assert.equal(bad.status, 401);
});
