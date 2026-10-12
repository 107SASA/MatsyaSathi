// Integration test for DELETE /farmers/me (in-app account deletion required by
// Google Play). Needs DATABASE_URL reachable with migrations applied; skipped
// (not faked) when it is not.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';

process.env.WHATSAPP_MODE = 'mock';

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { issueTokenPair, ROLES } = await import('../src/modules/auth/tokens.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);

let server;
let baseUrl;
let dbReason = null;

const digits = `9198${crypto.randomInt(10_000_000, 99_999_999)}`;
const phone = `+${digits}`;
const otherDigits = `9197${crypto.randomInt(10_000_000, 99_999_999)}`;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await asService(() => prisma.farmer.count({ where: { phone } }));
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

after(async () => {
  if (!dbReason) {
    await asService(async () => {
      await prisma.farmer.deleteMany({ where: { phone: { in: [phone, `+${otherDigits}`] } } });
      await prisma.farmerContact.deleteMany({ where: { phone: { in: [phone, `+${otherDigits}`] } } });
      await prisma.conversation.deleteMany({ where: { waContactId: { in: [phone, `+${otherDigits}`] } } });
    });
  }
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

const farmerData = (p) => ({
  name: 'Deletion Test',
  gender: 'OTHER',
  phone: p,
  state: 'Andhra Pradesh',
  district: 'Nellore',
  village: 'Kavali',
  species: 'Shrimp',
  pondSize: 1,
  stockingDensity: 1,
});

const del = (token) =>
  fetch(`${baseUrl}/farmers/me`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });

test('DELETE /farmers/me removes the account and linked personal data, nobody else\'s', async (t) => {
  if (dbReason) return t.skip(dbReason);

  const [farmer, other] = await asService(async () => {
    const f = await prisma.farmer.create({ data: farmerData(phone) });
    const o = await prisma.farmer.create({ data: farmerData(`+${otherDigits}`) });
    await prisma.farmerContact.create({ data: { name: 'Roster', phone, convertedFarmerId: f.id, convertedAt: new Date() } });
    await prisma.conversation.create({
      data: {
        waContactId: phone,
        farmerId: f.id,
        messages: { create: [{ direction: 'INBOUND', author: 'FARMER', body: 'hello', status: 'DELIVERED' }] },
      },
    });
    await prisma.conversation.create({ data: { waContactId: `+${otherDigits}`, farmerId: o.id } });
    await prisma.otpCode.create({ data: { phone, expiresAt: new Date(Date.now() + 60_000) } });
    return [f, o];
  });

  const { accessToken } = issueTokenPair({ sub: farmer.id, role: ROLES.FARMER, phone, farmerId: farmer.id });
  const res = await del(accessToken);
  assert.equal(res.status, 204);

  const left = await asService(async () => ({
    farmer: await prisma.farmer.findUnique({ where: { id: farmer.id } }),
    contact: await prisma.farmerContact.count({ where: { phone } }),
    conversation: await prisma.conversation.count({ where: { waContactId: phone } }),
    otp: await prisma.otpCode.count({ where: { phone } }),
    other: await prisma.farmer.findUnique({ where: { id: other.id } }),
    otherConversation: await prisma.conversation.count({ where: { waContactId: `+${otherDigits}` } }),
  }));
  assert.equal(left.farmer, null);
  assert.equal(left.contact, 0);
  assert.equal(left.conversation, 0);
  assert.equal(left.otp, 0);
  assert.ok(left.other, 'another farmer is untouched');
  assert.equal(left.otherConversation, 1);

  // Me endpoint now reports no profile (the app then signs out).
  const me = await fetch(`${baseUrl}/farmers/me`, { headers: { authorization: `Bearer ${accessToken}` } });
  assert.equal(me.status, 404);
});

test('DELETE /farmers/me needs a farmer login', async (t) => {
  // authGuard looks admins up in the database.
  if (dbReason) return t.skip(dbReason);
  const anon = await fetch(`${baseUrl}/farmers/me`, { method: 'DELETE' });
  assert.equal(anon.status, 401);
  const admin = await asService(() => prisma.adminUser.findFirst({ select: { id: true, role: true } }));
  if (!admin) return t.skip('no admin user seeded');
  const { accessToken } = issueTokenPair({ sub: admin.id, role: admin.role });
  assert.equal((await del(accessToken)).status, 403);
});
