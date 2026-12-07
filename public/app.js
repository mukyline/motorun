import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { manualLead } from './parse.js';

const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('token');
let cars = [], dealershipId = null, kind = 'paste';

async function call(path, options = {}) {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SUPABASE_URL + path, { ...options, headers });
  if (res.status === 401) signedOut();
  if (!res.ok) throw new Error(res.status === 401 ? 'Please sign in again.' : 'That did not work. Please try again.');
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
function signedOut() { token = null; sessionStorage.removeItem('token'); $('login').hidden = false; $('app').hidden = true; }
const run = (fn) => async (event) => {
  event?.preventDefault(); $('error').textContent = '';
  try { await fn(event); } catch (e) { $('error').textContent = e.message; }
};
// Text from buyers is only ever added as text, never as HTML.
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };
const carName = (c) => `${c.year} ${c.make} ${c.model}`;
function carOptions(select, selected) {
  select.replaceChildren(new Option('Not sure', ''), ...cars.map((c) => new Option(carName(c), c.id)));
  select.value = selected || '';
}

function card(lead) {
  const a = el('article');
  a.append(el('strong', lead.buyer_name || 'Name unknown'),
    el('div', [lead.source, lead.kind === 'call' ? 'Call' : null, lead.buyer_phone, lead.buyer_email,
      new Date(lead.created_at).toLocaleString('en-GB')].filter(Boolean).join(' · '), 'muted'));
  if (lead.status === 'needs_checking') a.append(el('div', 'Needs checking: ' + lead.check_reasons.join(', '), 'flag'));
  a.append(el('p', lead.message.length > 400 ? lead.message.slice(0, 400) + '…' : lead.message));

  const label = el('label', 'Car'); const select = el('select'); carOptions(select, lead.car_id); label.append(select); a.append(label);
  const save = (changes) => run(async () => {
    await call(`/rest/v1/leads?id=eq.${lead.id}`, { method: 'PATCH', body: JSON.stringify(changes()) }); await load();
  });
  const row = el('div', null, 'row');
  const ok = el('button', lead.status === 'needs_checking' ? 'I have checked this' : 'Save car');
  ok.onclick = save(() => ({ car_id: select.value || null, status: 'new', check_reasons: [] }));
  const done = el('button', 'Done');
  done.onclick = save(() => ({ status: 'done' }));
  row.append(ok, done); a.append(row);

  const details = el('details'); const o = lead.original || {};
  details.append(el('summary', 'Original'),
    el('pre', o.typed ?? `From: ${o.From || ''}\nSubject: ${o.Subject || ''}\n\n${o.TextBody || o.HtmlBody || ''}`));
  a.append(details);
  return a;
}

async function load() {
  const members = await call('/rest/v1/members?select=dealership_id');
  if (!members.length) throw new Error('This login is not linked to a dealership yet.');
  dealershipId = members[0].dealership_id;
  cars = await call(`/rest/v1/cars?dealership_id=eq.${dealershipId}&select=*&order=make`);
  const leads = await call(`/rest/v1/leads?dealership_id=eq.${dealershipId}&status=neq.done&select=*&order=created_at.desc&limit=100`);
  $('login').hidden = true; $('app').hidden = false;
  $('list').replaceChildren(...(leads.length ? leads.map(card) : [el('p', 'No open leads.', 'muted')]));
}

$('login').onsubmit = run(async (e) => {
  const body = JSON.stringify(Object.fromEntries(new FormData(e.target)));
  token = null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body });
  if (!res.ok) throw new Error('Wrong email or password.');
  token = (await res.json()).access_token; sessionStorage.setItem('token', token);
  e.target.reset(); await load();
});
function openForm(k) {
  kind = k; $('add').reset(); carOptions($('add').elements.car_id);
  $('addTitle').textContent = k === 'call' ? 'Add call' : 'Paste message';
  $('messageLabel').textContent = k === 'call' ? 'Notes' : 'Message';
  $('add').elements.source.value = k === 'call' ? 'Phone' : 'Facebook';
  $('add').elements.message.required = k === 'paste';
  $('add').hidden = false;
}
$('paste').onclick = () => openForm('paste');
$('call').onclick = () => openForm('call');
$('cancel').onclick = () => { $('add').hidden = true; };
$('refresh').onclick = run(load);
$('add').onsubmit = run(async (e) => {
  const lead = manualLead({ kind, ...Object.fromEntries(new FormData(e.target)) }, cars);
  await call('/rest/v1/leads', { method: 'POST', body: JSON.stringify({ ...lead, dealership_id: dealershipId }) });
  e.target.hidden = true; await load();
});
if (token) run(load)();
