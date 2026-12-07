import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readEmail, matchCar, manualLead } from '../public/parse.js';
import handler from '../api/inbound.js';

const cars = [
  { id: 'bmw', year: 2020, make: 'BMW', model: '320d', aliases: ['3 series'], status: 'available' },
  { id: 'corsa', year: 2019, make: 'Vauxhall', model: 'Corsa', aliases: [], status: 'available' },
  { id: 'a3', year: 2018, make: 'Audi', model: 'A3', aliases: [], status: 'available' },
];
const mail = (n) => JSON.parse(readFileSync(new URL(`./emails/${n}.json`, import.meta.url)));

for (const [file, source, car, status] of [
  ['autotrader', 'AutoTrader', 'bmw', 'new'],
  ['gumtree', 'Gumtree', 'a3', 'needs_checking'],
  ['ebay', 'eBay', 'corsa', 'new'],
  ['website', 'Direct email', 'a3', 'new'],
  ['unknown-car', 'Direct email', null, 'needs_checking'],
]) test(file, () => {
  const lead = readEmail(mail(file), cars);
  assert.deepEqual([lead.source, lead.car_id, lead.status], [source, car, status], lead.check_reasons.join());
});

test('does not guess between two cars, or a wrong year', () => {
  assert.equal(matchCar('the corsa', [...cars, { ...cars[1], id: 'corsa2', year: 2017 }]).car_id, null);
  assert.equal(matchCar('your 2015 Audi A3', cars).car_id, null);
});

test('a manual forward does not treat the dealer as the buyer', () => {
  const lead = readEmail({ FromFull: { Email: 'dealer@example.com', Name: 'The Dealer' }, Subject: 'Fwd: A3', TextBody: 'is it available' }, cars);
  assert.equal(lead.buyer_name, null);
  assert.equal(lead.status, 'needs_checking');
});

test('call with no number needs checking', () => {
  assert.equal(manualLead({ kind: 'call', source: 'Phone', name: 'Mo', car_id: 'a3' }, cars).status, 'needs_checking');
});

test('webhook: rejects strangers, saves for the right dealer only', async () => {
  Object.assign(process.env, { INBOUND_SECRET: 's', SUPABASE_URL: 'http://db', SUPABASE_SECRET_KEY: 'sb_secret_x' });
  const calls = [];
  globalThis.fetch = async (url, o) => {
    calls.push([url, o]);
    const data = url.includes('/dealerships?') ? [{ id: 'dealer-1' }] : url.includes('/cars?') ? cars : null;
    return new Response(data ? JSON.stringify(data) : '', { status: 200 });
  };
  const send = async (authorization) => {
    const out = {};
    const res = { status(c) { out.code = c; return this; }, json() {}, end() {} };
    await handler({ method: 'POST', headers: { authorization }, body: mail('autotrader') }, res);
    return out.code;
  };
  assert.equal(await send('Basic nope'), 401);
  assert.equal(calls.length, 0);
  assert.equal(await send('Basic ' + Buffer.from('postmark:s').toString('base64')), 200);
  assert.ok(calls[1][0].includes('dealership_id=eq.dealer-1'));
  const saved = JSON.parse(calls[2][1].body);
  assert.equal(saved.dealership_id, 'dealer-1');
  assert.ok(saved.original.TextBody);
});
