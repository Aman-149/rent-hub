import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ADMIN, TestServer } from './helpers';

const server = new TestServer();
before(() => server.start());
after(() => server.stop());

test("a suspended landlord's listings disappear, then return on reactivation", async () => {
  const landlord = await server.register('landlord');
  const renter = await server.register('renter');
  const admin = await server.adminToken();
  const neighborhood = `Area ${landlord.id}`;
  const id = await server.createListing(landlord.token, { neighborhood });
  const other = await server.createListing((await server.register('landlord')).token, { neighborhood });
  await server.call('POST', `/api/favorites/${id}`, { token: renter.token });

  const view = async () => ({
    detail: (await server.call('GET', `/api/properties/${id}`)).status,
    browse: (await server.call('GET', `/api/properties?neighborhood=${encodeURIComponent(neighborhood)}`)).body.pagination.total,
    byLandlord: (await server.call('GET', `/api/properties?landlordId=${landlord.id}`)).body.pagination.total,
    reviews: (await server.call('GET', `/api/properties/${id}/reviews`)).status,
    area: (await server.call('GET', '/api/properties/locations')).body.locations.find((l: any) => l.name === neighborhood).count,
    similar: (await server.call('GET', `/api/properties/${other}`)).body.similarProperties.some((p: any) => p.id === id),
    favorites: (await server.call('GET', '/api/favorites', { token: renter.token })).body.favorites.length
  });
  const visible = { detail: 200, browse: 2, byLandlord: 1, reviews: 200, area: 2, similar: true, favorites: 1 };
  assert.deepEqual(await view(), visible);

  const setStatus = (status: string) => server.call('PATCH', `/api/admin/users/${landlord.id}/status`, { token: admin, body: { status } });
  assert.equal((await setStatus('suspended')).status, 200);
  assert.deepEqual(await view(), { detail: 404, browse: 1, byLandlord: 0, reviews: 404, area: 1, similar: false, favorites: 0 });
  assert.equal((await server.call('GET', `/api/properties/${id}`, { token: admin })).status, 200);
  assert.equal((await server.call('POST', '/api/inquiries', { token: renter.token, body: { propertyId: id, message: 'Hi' } })).status, 404);

  await setStatus('active');
  assert.deepEqual(await view(), visible);
});

test('messages can only be started about a real listing or inquiry', async () => {
  const landlord = await server.register('landlord');
  const renter = await server.register('renter');
  const stranger = await server.register('renter');
  const propertyId = await server.createListing(landlord.token);
  const start = (token: string, body: object) => server.call('POST', '/api/conversations/start', { token, body: { initialMessage: 'Hi', ...body } });

  assert.equal((await start(renter.token, { landlordId: stranger.id })).status, 403);
  assert.equal((await start(renter.token, { landlordId: stranger.id, propertyId })).status, 403);
  assert.equal((await start(renter.token, { landlordId: landlord.id })).status, 403);
  assert.equal((await start(landlord.token, { landlordId: landlord.id, renterId: renter.id })).status, 403);

  const ok = await start(renter.token, { landlordId: landlord.id, propertyId });
  assert.equal(ok.status, 200);
  const thread = `/api/conversations/${ok.body.conversation.id}/messages`;
  assert.equal((await server.call('POST', thread, { token: landlord.token, body: { content: 'Hello' } })).status, 201);
  assert.equal((await server.call('GET', thread, { token: renter.token })).body.messages.length, 2);
  assert.equal((await server.call('GET', thread, { token: stranger.token })).status, 403);

  await server.call('POST', '/api/inquiries', { token: stranger.token, body: { propertyId, message: 'Interested' } });
  assert.equal((await start(landlord.token, { landlordId: landlord.id, renterId: stranger.id, propertyId })).status, 200);
});

test('password guessing is stopped without affecting other accounts', async () => {
  const target = await server.register('renter');
  const other = await server.register('renter');
  const login = (email: string, password: string) => server.call('POST', '/api/auth/login', { body: { email, password } });

  // Signing in correctly many times is never limited.
  for (let i = 0; i < 12; i++) assert.equal((await login(other.email, 'secret12')).status, 200);

  const guesses = await Promise.all(Array.from({ length: 15 }, () => login(target.email, 'wrong')));
  assert.equal(guesses.filter(r => r.status === 401).length, 10);
  assert.equal(guesses.filter(r => r.status === 429).length, 5);
  assert.equal((await login(` ${target.email.toUpperCase()} `, 'secret12')).status, 429);
  assert.equal((await login(other.email, 'secret12')).status, 200);
});

test('roles and ownership are enforced', async () => {
  const landlord = await server.register('landlord');
  const rival = await server.register('landlord');
  const renter = await server.register('renter');
  const id = await server.createListing(landlord.token);

  assert.equal((await server.call('POST', '/api/properties', { token: renter.token, body: {} })).status, 403);
  assert.equal((await server.call('PUT', `/api/properties/${id}`, { token: rival.token, body: { title: 'x' } })).status, 403);
  assert.equal((await server.call('DELETE', `/api/properties/${id}`, { token: rival.token })).status, 403);
  for (const route of ['stats', 'users', 'properties', 'database/export']) {
    assert.equal((await server.call('GET', `/api/admin/${route}`, { token: landlord.token })).status, 403);
    assert.equal((await server.call('GET', `/api/admin/${route}`)).status, 401);
  }
  const asAdmin = { name: 'x', email: 'sneaky@example.test', password: ADMIN.password, role: 'admin' };
  assert.equal((await server.call('POST', '/api/auth/register', { body: asAdmin })).status, 400);
});

test('reviews need a real viewing, and a takedown cannot be undone by the landlord', async () => {
  const landlord = await server.register('landlord');
  const renter = await server.register('renter');
  const admin = await server.adminToken();
  const id = await server.createListing(landlord.token);
  const review = () => server.call('POST', `/api/properties/${id}/reviews`, { token: renter.token, body: { rating: 5, comment: 'Good' } });

  assert.equal((await review()).status, 403);
  const inquiry = (await server.call('POST', '/api/inquiries', { token: renter.token, body: { propertyId: id, message: 'Hi' } })).body.inquiry;
  assert.equal((await server.call('PUT', `/api/inquiries/${inquiry.id}`, { token: landlord.token, body: { status: 'viewing_scheduled' } })).status, 200);
  assert.equal((await review()).status, 201);
  assert.equal((await review()).status, 409);

  const report = (await server.call('POST', '/api/reports', { token: renter.token, body: { propertyId: id, reason: 'Fake' } })).body.report;
  assert.equal((await server.call('PUT', `/api/reports/admin/${report.id}`, { token: admin, body: { status: 'action_taken' } })).status, 200);
  assert.equal((await server.call('GET', `/api/properties/${id}`)).status, 404);
  assert.equal((await server.call('PATCH', `/api/properties/${id}/status`, { token: landlord.token, body: { status: 'active' } })).status, 403);
});
