import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { formatAmount } from '../src/utils/format';
import { listing, TestServer } from './helpers';

const server = new TestServer();
let landlord: Awaited<ReturnType<TestServer['register']>>;
before(async () => { await server.start(); landlord = await server.register('landlord'); });
after(() => server.stop());

const invalid: Record<string, object> = {
  'text price': { price: 'abc' },
  'negative price': { price: -5 },
  'zero price': { price: 0 },
  'null price': { price: null },
  'huge price': { price: 1e15 },
  'negative bedrooms': { bedrooms: -1 },
  'missing bedrooms': { bedrooms: undefined },
  'unknown property type': { propertyType: 'Castle' },
  'non-text title': { title: 42 },
  'blank title': { title: '   ' },
  'bad date': { availableFrom: 'soon' },
  'no photos': { images: [] },
  'unsafe photo link': { images: ['javascript:alert(1)'] },
  'null photo': { images: [null] },
  'bad amenities': { amenities: [1] }
};

for (const [name, fields] of Object.entries(invalid)) {
  test(`creating a listing rejects ${name}`, async () => {
    const r = await server.call('POST', '/api/properties', { token: landlord.token, body: listing(fields) });
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.ok(r.body.error);
  });
}

test('editing applies the same rules and leaves the listing unchanged on failure', async () => {
  const id = await server.createListing(landlord.token);
  for (const body of [{ price: 'abc' }, { price: null }, { status: 'banana' }, { title: '' }, { images: [] }]) {
    const r = await server.call('PUT', `/api/properties/${id}`, { token: landlord.token, body });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  const { property } = (await server.call('GET', `/api/properties/${id}`)).body;
  assert.equal(property.price, 15000);
  assert.equal(property.status, 'active');

  const ok = await server.call('PUT', `/api/properties/${id}`, { token: landlord.token, body: { price: '16000', status: 'rented' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.property.price, 16000);
  assert.equal(ok.body.property.status, 'rented');
  assert.equal(ok.body.property.title, 'Test flat');
});

test('a studio keeps 0 bedrooms', async () => {
  const id = await server.createListing(landlord.token, { propertyType: 'Studio', bedrooms: 0 });
  assert.equal((await server.call('GET', `/api/properties/${id}`)).body.property.bedrooms, 0);
});

test('sign-up rejects invalid emails and non-text values', async () => {
  const base = { name: 'A', email: 'a@example.test', password: 'secret12', role: 'renter' };
  for (const bad of [{ email: 'notanemail' }, { email: 'a@b' }, { email: ['a@example.test'] }, { password: [1, 2, 3, 4, 5, 6] }, { name: '  ' }]) {
    assert.equal((await server.call('POST', '/api/auth/register', { body: { ...base, ...bad } })).status, 400, JSON.stringify(bad));
  }
});

test('bad requests and unknown addresses get a JSON error', async () => {
  const malformed = await server.call('POST', '/api/auth/login', { raw: '{bad' });
  assert.equal(malformed.status, 400);
  for (const route of ['/api/nope', '/uploads/nope.png']) {
    const r = await server.call('GET', route);
    assert.equal(r.status, 404);
    assert.match(r.type, /json/);
  }
});

test('a missing price is shown as a dash instead of crashing the page', () => {
  assert.equal(formatAmount(null), '—');
  assert.equal(formatAmount(NaN), '—');
  assert.equal(formatAmount(1500), (1500).toLocaleString());
});
