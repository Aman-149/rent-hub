import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PNG, TestServer } from './helpers';

const server = new TestServer();
before(() => server.start());
after(() => server.stop());

const upload = async (token: string) => {
  const r = await server.call('POST', '/api/media/upload', { token, body: { imageBase64: PNG } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.url as string;
};
const status = async (url: string) => (await server.call('GET', url)).status;

test('uploads are served as images, and only real images are accepted', async () => {
  const { token } = await server.register('landlord');
  const r = await server.call('GET', await upload(token));
  assert.equal(r.status, 200);
  assert.equal(r.type, 'image/png');
  for (const imageBase64 of ['data:text/html;base64,PGI+', 'data:image/svg+xml;base64,PGI+', 'hello', 5]) {
    assert.equal((await server.call('POST', '/api/media/upload', { token, body: { imageBase64 } })).status, 400);
  }
  assert.equal((await server.call('POST', '/api/media/upload', { body: { imageBase64: PNG } })).status, 401);
  assert.equal(await status('/uploads/..%2Fdb.json'), 404);
});

test('photos are deleted with their listing, but not while another listing shows them', async () => {
  const { token } = await server.register('landlord');
  const [shared, removed, kept] = [await upload(token), await upload(token), await upload(token)];
  const first = await server.createListing(token, { images: [shared, removed, kept] });
  const second = await server.createListing(token, { images: [shared] });

  await server.call('PUT', `/api/properties/${first}`, { token, body: { images: [shared, kept] } });
  assert.deepEqual([await status(shared), await status(removed), await status(kept)], [200, 404, 200]);

  await server.call('DELETE', `/api/properties/${first}`, { token });
  assert.deepEqual([await status(shared), await status(kept)], [200, 404]);

  await server.call('DELETE', `/api/properties/${second}`, { token });
  assert.equal(await status(shared), 404);
});

test('a backup can be exported and restored without losing photos', async () => {
  const { token } = await server.register('landlord');
  const url = await upload(token);
  const id = await server.createListing(token, { images: [url] });
  const admin = await server.adminToken();
  const data = (await server.call('GET', '/api/admin/database/export', { token: admin })).body;
  const restored = await server.call('POST', '/api/admin/database/import', { token: admin, body: { data } });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(await status(`/api/properties/${id}`), 200);
  assert.equal(await status(url), 200);
});

test('listings and photos survive a redeploy on PostgreSQL', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const { token } = await server.register('landlord');
  const url = await upload(token);
  const id = await server.createListing(token, { images: [url] });
  await server.redeploy();
  assert.equal(await status(`/api/properties/${id}`), 200);
  assert.equal(await status(url), 200);
});
