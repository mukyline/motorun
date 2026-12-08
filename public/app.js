import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { manualLead } from './parse.js';

const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('token');
let cars = [], dealershipId = null, kind = 'paste', tab = 'today', editing = null;
const TITLES = { today: 'Today', leads: 'Leads', stock: 'Stock', month: 'This month' };
const STATUS = { available: 'Available', preparing: 'In preparation', reserved: 'Reserved', sold: 'Sold' };
const money = (n) => '£' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const day = (d) => new Date(d).toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const localInput = (d) => { if (!d) return ''; const x = new Date(d); return `${day(x)}T${x.toTimeString().slice(0, 5)}`; };

async function call(path, options = {}) {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SUPABASE_URL + path, { ...options, headers });
  if (res.status === 401) signedOut();
  if (!res.ok) throw new Error(res.status === 401 ? 'Please sign in again.' : 'That did not work. Please try again.');
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
function signedOut() { token = null; sessionStorage.removeItem('token'); $('login').hidden = false; $('app').hidden = true; $('heading').textContent = 'Moto Run'; }
function show(name) {
  tab = name; $('heading').textContent = TITLES[name];
  for (const key of Object.keys(TITLES)) $(key).hidden = key !== name;
  for (const b of document.querySelectorAll('nav [data-tab]')) b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false');
}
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
  const when = el('input'); when.type = 'datetime-local'; when.value = localInput(lead.viewing_at);
  const whenLabel = el('label', 'Viewing booked for'); whenLabel.append(when); a.append(whenLabel);
  const viewing = () => ({ viewing_at: when.value ? new Date(when.value).toISOString() : null });
  const row = el('div', null, 'row');
  const ok = el('button', lead.status === 'needs_checking' ? 'I have checked this' : 'Save');
  ok.onclick = save(() => ({ car_id: select.value || null, status: 'new', check_reasons: [], ...viewing() }));
  const done = el('button', 'Done');
  done.onclick = save(() => ({ status: 'done', ...viewing() }));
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
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const tomorrow = new Date(midnight); tomorrow.setDate(tomorrow.getDate() + 1);
  const base = `/rest/v1/leads?dealership_id=eq.${dealershipId}`;
  const [todays, viewings] = await Promise.all([
    call(`${base}&created_at=gte.${midnight.toISOString()}&select=kind,status`),
    call(`${base}&viewing_at=gte.${midnight.toISOString()}&viewing_at=lt.${tomorrow.toISOString()}&select=*&order=viewing_at`),
  ]);
  $('login').hidden = true; $('app').hidden = false;
  $('list').replaceChildren(...(leads.length ? leads.map(card) : [el('p', 'No open leads.', 'muted')]));
  renderToday(leads, todays, viewings); renderStock(); renderMonth(); show(tab);
}

function tiles(items) {
  const box = el('div', null, 'tiles');
  for (const [label, value] of items) { const t = el('div', label, 'tile'); t.append(el('b', value)); box.append(t); }
  return box;
}

function renderToday(open, todays, viewings) {
  const list = viewings.map((v) => {
    const car = cars.find((c) => c.id === v.car_id);
    const a = el('article');
    a.append(el('strong', `${new Date(v.viewing_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${v.buyer_name || 'Name unknown'}`),
      el('div', [car ? carName(car) : 'Car not chosen', v.buyer_phone].filter(Boolean).join(' · '), 'muted'));
    return a;
  });
  $('today').replaceChildren(tiles([
    ['New leads today', todays.length],
    ['Calls logged today', todays.filter((l) => l.kind === 'call').length],
    ['Needs checking', open.filter((l) => l.status === 'needs_checking').length],
    ['Viewings today', viewings.length],
    ['Cars in stock', cars.filter((c) => c.status !== 'sold').length],
  ]), ...list);
}

function carCard(c) {
  const a = el('article');
  if (c.photo?.startsWith('data:image/')) { const img = el('img'); img.src = c.photo; img.alt = carName(c); a.append(img); }
  a.append(el('strong', carName(c)),
    el('div', [c.mileage != null ? `${c.mileage.toLocaleString('en-GB')} miles` : null, STATUS[c.status]].filter(Boolean).join(' · '), 'muted'));
  const shown = c.status === 'sold' ? c.sale_price : c.price;
  if (shown != null) a.append(el('b', money(shown)));
  const edit = el('button', 'Edit'); edit.onclick = () => openCar(c); a.append(edit);
  return a;
}

function renderStock() {
  const order = [...cars].sort((a, b) => (a.status === 'sold') - (b.status === 'sold'));
  $('carList').replaceChildren(...(order.length ? order.map(carCard) : [el('p', 'No cars yet.', 'muted')]));
}

function renderMonth() {
  const month = day(new Date()).slice(0, 7);
  const sold = cars.filter((c) => c.status === 'sold' && c.sold_date?.startsWith(month));
  const costed = sold.filter((c) => c.purchase_price != null);
  const profit = (c) => Number(c.sale_price) - Number(c.purchase_price) - Number(c.prep_cost);
  const rows = sold.map((c) => {
    const a = el('article');
    a.append(el('strong', carName(c)), el('div', c.purchase_price == null
      ? `Sold ${money(c.sale_price)} · Add what you paid to see profit`
      : `Sold ${money(c.sale_price)} · Paid ${money(c.purchase_price)} · Prep ${money(c.prep_cost)} · Profit ${money(profit(c))}`, 'muted'));
    return a;
  });
  const notes = [el('p', 'Gross profit is before VAT and overheads.', 'muted')];
  if (costed.length < sold.length) notes.push(el('p', `${sold.length - costed.length} sold car(s) left out of profit: purchase price missing.`, 'flag'));
  $('month').replaceChildren(tiles([
    ['Cars sold', sold.length],
    ['Sales', money(sold.reduce((t, c) => t + Number(c.sale_price), 0))],
    ['Gross profit', money(costed.reduce((t, c) => t + profit(c), 0))],
  ]), ...rows, ...notes);
}

function soldFields() {
  const sold = $('carForm').elements.status.value === 'sold';
  for (const label of $('carForm').querySelectorAll('[data-sold]')) { label.hidden = !sold; label.querySelector('input').required = sold; }
  const date = $('carForm').elements.sold_date;
  if (sold && !date.value) date.value = day(new Date());
}

function openCar(c) {
  editing = c || null;
  const f = $('carForm'); f.reset();
  if (c) for (const key of ['year', 'make', 'model', 'mileage', 'price', 'purchase_price', 'prep_cost', 'status', 'sale_price', 'sold_date']) f.elements[key].value = c[key] ?? '';
  if (c) f.elements.aliases.value = (c.aliases || []).join(', ');
  $('carTitle').textContent = c ? `Edit ${carName(c)}` : 'Add car';
  soldFields(); f.hidden = false; f.scrollIntoView();
}

// Shrinks phone photos before saving them.
async function shrink(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('That photo could not be read. Try a JPG or PNG.'); }
  const scale = Math.min(1, 800 / bitmap.width, 800 / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

for (const b of document.querySelectorAll('nav [data-tab]')) b.onclick = () => show(b.dataset.tab);
$('signout').onclick = () => { signedOut(); location.reload(); };
$('addCar').onclick = () => openCar();
$('cancelCar').onclick = () => { $('carForm').hidden = true; };
$('carForm').elements.status.onchange = soldFields;
$('carForm').onsubmit = run(async (e) => {
  const form = e.target, v = Object.fromEntries(new FormData(form));
  const number = (x) => (x === '' ? null : Number(x));
  const sold = v.status === 'sold';
  const car = {
    year: Number(v.year), make: v.make.trim(), model: v.model.trim(),
    aliases: v.aliases.split(',').map((x) => x.trim()).filter(Boolean),
    mileage: number(v.mileage), price: number(v.price), purchase_price: number(v.purchase_price),
    prep_cost: number(v.prep_cost) ?? 0, status: v.status,
    sale_price: sold ? number(v.sale_price) : null, sold_date: sold ? v.sold_date : null,
  };
  if (v.photoFile.size) car.photo = await shrink(v.photoFile);
  await call(editing ? `/rest/v1/cars?id=eq.${editing.id}` : '/rest/v1/cars', {
    method: editing ? 'PATCH' : 'POST',
    body: JSON.stringify(editing ? car : { ...car, dealership_id: dealershipId }),
  });
  form.hidden = true; await load();
});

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
