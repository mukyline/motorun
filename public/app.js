import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { manualLead } from './parse.js';
import { readPrices, priceCheck } from './pricing.js';

const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('token');
let partner = false, cars = [], garage = {}, dealershipName = '', dealershipId = null, kind = 'paste', tab = 'today', editing = null;
const TITLES = { today: 'Today', leads: 'Leads', stock: 'Stock', month: 'Sales by month', price: 'Price Agent', settings: 'Settings' };
const STATUS = { available: 'Available', preparing: 'In preparation', reserved: 'Reserved', sold: 'Sold' };
const money = (n) => { const x = Math.round(n * 100) / 100; return '£' + x.toLocaleString('en-GB', { minimumFractionDigits: x % 1 ? 2 : 0 }); };
const day = (d) => new Date(d).toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const localInput = (d) => { if (!d) return ''; const x = new Date(d); return `${day(x)}T${x.toTimeString().slice(0, 5)}`; };

async function call(path, options = {}) {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res = await fetch(SUPABASE_URL + path, { ...options, headers });
  if (res.status === 401 && await renew()) {
    headers.Authorization = `Bearer ${token}`;
    res = await fetch(SUPABASE_URL + path, { ...options, headers });
  }
  if (res.status === 401) signedOut();
  if (!res.ok) {
    // P0001 is a message written for the user by our own database function.
    const body = await res.json().catch(() => ({}));
    throw new Error(res.status === 401 ? 'Please sign in again.' : body.code === 'P0001' ? body.message : 'That did not work. Please try again.');
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
function screen(name) { for (const id of ['login', 'register', 'setup', 'app']) $(id).hidden = id !== name; }
function keep(session) {
  token = session.access_token; sessionStorage.setItem('token', token);
  if (session.refresh_token) sessionStorage.setItem('refresh', session.refresh_token);
}
async function auth(path, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}
// Sign-ins last an hour; this renews them quietly.
async function renew() {
  const refresh_token = sessionStorage.getItem('refresh');
  if (!refresh_token) return false;
  const { ok, data } = await auth('token?grant_type=refresh_token', { refresh_token });
  if (ok) keep(data);
  return ok;
}
function signedOut() { token = null; sessionStorage.removeItem('token'); sessionStorage.removeItem('refresh'); screen('login'); }
function show(name) {
  if (partner && name !== 'month') name = 'stock';
  tab = name; $('heading').textContent = TITLES[name];
  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('subheading').textContent = [dealershipName, date].filter(Boolean).join(' · ');
  for (const key of Object.keys(TITLES)) $(key).hidden = key !== name;
  for (const b of document.querySelectorAll('nav [data-tab]')) b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false');
}
let toastTimer;
function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2500); }
let welcomeTimer;
function welcome() {
  const box = $('welcome');
  $('welcomeText').textContent = 'Welcome back';
  box.hidden = false;
  box.onclick = () => { box.hidden = true; };
  clearTimeout(welcomeTimer); welcomeTimer = setTimeout(box.onclick, 4400);
}
const run = (fn) => async (event) => {
  event?.preventDefault(); $('error').textContent = '';
  const button = event?.submitter || (event?.currentTarget?.tagName === 'BUTTON' ? event.currentTarget : null);
  if (button) button.disabled = true;
  try { await fn(event); }
  catch (e) { $('error').textContent = e.message; setTimeout(() => { $('error').textContent = ''; }, 6000); }
  finally { if (button) button.disabled = false; }
};
// Text from buyers is only ever added as text, never as HTML.
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };
const carName = (c) => `${c.year} ${c.make} ${c.model}`;
function carOptions(select, selected) {
  select.replaceChildren(new Option('Not sure', ''), ...cars.map((c) => new Option(carName(c), c.id)));
  select.value = selected || '';
}

function contact(lead) {
  const row = el('div', null, 'row muted');
  if (lead.buyer_phone) { const a = el('a', lead.buyer_phone); a.href = 'tel:' + lead.buyer_phone.replace(/[^0-9+]/g, ''); row.append(a); }
  if (lead.buyer_email) { const a = el('a', lead.buyer_email); a.href = 'mailto:' + encodeURIComponent(lead.buyer_email).replace('%40', '@'); row.append(a); }
  return row;
}
const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const message = (text) => el('p', text.length > 400 ? text.slice(0, 400) + '…' : text, 'message');

function card(lead) {
  const a = el('article', null, 'card item');
  const top = el('div', null, 'top');
  const who = el('div'); who.append(el('strong', lead.buyer_name || 'Name unknown'), el('span', '  ' + when(lead.created_at), 'muted'));
  top.append(who, el('span', lead.kind === 'call' ? 'Call' : lead.source || 'Message', 'badge blue'));
  a.append(top, contact(lead));
  if (lead.status === 'needs_checking') a.append(el('div', 'Needs checking: ' + lead.check_reasons.join(', '), 'flag'));
  if (lead.message) a.append(message(lead.message));

  const fields = el('div', null, 'fields');
  const label = el('label', 'Car'); const select = el('select'); carOptions(select, lead.car_id); label.append(select);
  const time = el('input'); time.type = 'datetime-local'; time.value = localInput(lead.viewing_at);
  const timeLabel = el('label', 'Viewing booked for'); timeLabel.append(time);
  fields.append(label, timeLabel); a.append(fields);

  const save = (changes, said) => run(async () => {
    await call(`/rest/v1/leads?id=eq.${lead.id}`, { method: 'PATCH', body: JSON.stringify(changes()) }); await load(); toast(said);
  });
  const viewing = () => ({ viewing_at: time.value ? new Date(time.value).toISOString() : null });
  const row = el('div', null, 'row');
  const ok = el('button', lead.status === 'needs_checking' ? 'I have checked this' : 'Save changes', 'primary');
  ok.onclick = save(() => ({ car_id: select.value || null, status: 'new', check_reasons: [], ...viewing() }), 'Saved');
  const done = el('button', 'Mark as done');
  done.onclick = save(() => ({ status: 'done', ...viewing() }), 'Marked as done');
  row.append(ok, done); a.append(row);

  const details = el('details'); const o = lead.original || {};
  details.append(el('summary', 'Show original'),
    el('pre', o.typed ?? `From: ${o.From || ''}\nSubject: ${o.Subject || ''}\n\n${o.TextBody || o.HtmlBody || ''}`));
  a.append(details);
  return a;
}

function empty(text, buttonText, action) {
  const box = el('div', null, 'card empty'); box.append(el('p', text, 'muted'));
  if (buttonText) { const b = el('button', buttonText); b.type = 'button'; b.onclick = action; box.append(b); }
  return box;
}

async function load() {
  const members = await call('/rest/v1/members?select=dealership_id,role');
  if (!members.length) { screen('setup'); return false; }
  dealershipId = members[0].dealership_id;
  partner = members[0].role === 'partner';
  document.body.classList.toggle('partner', partner);
  cars = await call(`/rest/v1/cars?dealership_id=eq.${dealershipId}&select=*&order=make`);
  if (partner) {
    // Partners can look at stock and profit, but not change anything and not see customers.
    dealershipName = (await call(`/rest/v1/dealerships?id=eq.${dealershipId}&select=name`))[0]?.name || '';
    screen('app'); renderStock(); renderMonth(); tab = 'stock'; show('stock');
    return true;
  }
  garage = (await call(`/rest/v1/dealerships?id=eq.${dealershipId}&select=*`))[0] || {};
  dealershipName = garage.name || '';
  for (const key of ['name', 'contact_name', 'phone', 'mobile', 'address', 'postcode']) $('garageForm').elements[key].value = garage[key] || '';
  $('garageNumber').textContent = garage.motorun_number || 'Not connected yet. We will set this up for you.';
  const leads = await call(`/rest/v1/leads?dealership_id=eq.${dealershipId}&status=neq.done&select=*&order=created_at.desc&limit=100`);
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const tomorrow = new Date(midnight); tomorrow.setDate(tomorrow.getDate() + 1);
  const base = `/rest/v1/leads?dealership_id=eq.${dealershipId}`;
  const [todays, viewings] = await Promise.all([
    call(`${base}&created_at=gte.${midnight.toISOString()}&select=kind,status`),
    call(`${base}&viewing_at=gte.${midnight.toISOString()}&viewing_at=lt.${tomorrow.toISOString()}&select=*&order=viewing_at`),
  ]);
  screen('app');
  $('list').replaceChildren(...(leads.length ? leads.map(card) : [empty('No open leads. New enquiries and calls will show here.', 'Add a call', () => openForm('call'))]));
  renderToday(leads, todays, viewings); renderStock(); renderMonth(); fillPriceCars(); show(tab);
  return true;
}

function tiles(items) {
  const box = el('div', null, 'tiles');
  for (const [label, value, target, alert] of items) {
    const t = el(target ? 'button' : 'div', label, alert ? 'tile alert' : 'tile'); t.append(el('b', value));
    if (target) t.onclick = () => show(target);
    box.append(t);
  }
  return box;
}

function renderToday(open, todays, viewings) {
  const booked = viewings.map((v) => {
    const car = cars.find((c) => c.id === v.car_id);
    const a = el('article', null, 'card item'); const top = el('div', null, 'top');
    top.append(el('strong', v.buyer_name || 'Name unknown'), el('span', new Date(v.viewing_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), 'badge blue'));
    a.append(top, el('div', car ? carName(car) : 'Car not chosen', 'muted'), contact(v));
    return a;
  });
  const latest = open.slice(0, 3).map((l) => {
    const a = el('article', null, 'card item'); const top = el('div', null, 'top');
    top.append(el('strong', l.buyer_name || 'Name unknown'), el('span', l.status === 'needs_checking' ? 'Needs checking' : l.source || 'Call', l.status === 'needs_checking' ? 'badge amber' : 'badge blue'));
    a.append(top); if (l.message) a.append(message(l.message));
    return a;
  });
  const section = (title, items, none) => { const box = el('div'); const list = el('div', null, 'list'); list.append(...(items.length ? items : [empty(none)])); box.append(el('h2', title), list); return box; };
  const waiting = open.filter((l) => l.status === 'needs_checking').length;
  $('today').replaceChildren(tiles([
    ['New leads today', todays.length, 'leads'],
    ['Calls logged today', todays.filter((l) => l.kind === 'call').length, 'leads'],
    ['Needs checking', waiting, 'leads', waiting > 0],
    ['Cars in stock', cars.filter((c) => c.status !== 'sold').length, 'stock'],
  ]), section("Today's viewings", booked, 'No viewings booked for today.'), section('Latest enquiries', latest, 'No open enquiries.'));
}

function carCard(c) {
  const a = el('article', null, 'card car');
  if (c.photo?.startsWith('data:image/')) { const img = el('img'); img.src = c.photo; img.alt = carName(c); a.append(img); }
  else a.append(el('div', 'No photo yet', 'nophoto'));
  const body = el('div', null, 'body'); const top = el('div', null, 'top');
  top.append(el('strong', carName(c)), el('span', STATUS[c.status], 'badge ' + c.status));
  const shown = c.status === 'sold' ? c.sale_price : c.price;
  body.append(top, el('div', c.mileage != null ? `${c.mileage.toLocaleString('en-GB')} miles` : 'Mileage not added', 'muted'),
    el('div', shown != null ? money(shown) : 'No price yet', shown != null ? 'price' : 'muted'));
  const row = el('div', null, 'row'); const more = el('button', 'Price breakdown'); more.onclick = () => openBreakdown(c); row.append(more);
  if (!partner) { const edit = el('button', 'Edit'); edit.onclick = () => openCar(c); const gone = el('button', 'Remove', 'danger'); gone.onclick = () => askRemove(c); row.append(edit, gone); }
  body.append(row); a.onclick = (e) => { if (!e.target.closest('button')) openBreakdown(c); };
  a.append(body);
  return a;
}

function renderStock() {
  const order = [...cars].sort((a, b) => (a.status === 'sold') - (b.status === 'sold'));
  $('carList').replaceChildren(...(order.length ? order.map(carCard) : [partner ? empty('No cars for sale right now.') : empty('No cars yet. Add your first one.', 'Add car', () => openCar())]));
}

// What a car cost: the price paid, preparation, and any extras such as licensing or registration.
const extras = (c) => (Array.isArray(c.costs) ? c.costs : []);
const totalCost = (c) => Number(c.purchase_price) + Number(c.prep_cost) + extras(c).reduce((t, x) => t + Number(x.amount), 0);
const profit = (c) => Number(c.sale_price) - totalCost(c);
const longDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// Every cost has a place. "General preparation" is the older single preparation figure.
const COSTS = {
  'Import and delivery': ['Auction fee', 'Shipping', 'Import duty', 'Import VAT', 'Delivery'],
  'Paperwork and plates': ['Registration', 'Plate application', 'Licensing', 'MOT', 'IVA test'],
  Preparation: ['Cleaning', 'Repairs', 'Bodywork', 'Tyres', 'Service', 'General preparation'],
  Selling: ['Advertising', 'Warranty'],
};
function costGroups(c) {
  const left = extras(c).map((x) => ({ label: x.label, amount: Number(x.amount) }));
  if (Number(c.prep_cost)) left.push({ label: 'General preparation', amount: Number(c.prep_cost) });
  const groups = Object.entries(COSTS).map(([name, labels]) => [name, labels.flatMap((l) => left.filter((x) => x.label.toLowerCase() === l.toLowerCase()))]);
  const other = left.filter((x) => !groups.some(([, items]) => items.includes(x)));
  return other.length ? [...groups, ['Other', other]] : groups;
}
$('costGroups').append(...Object.entries(COSTS).map(([name, labels]) => {
  const box = el('div'), grid = el('div', null, 'fields small');
  grid.append(...labels.map((l) => {
    const label = el('label', l + ' (£)'), i = el('input'); i.type = 'number'; i.min = 0; i.step = 0.01;
    if (l === 'General preparation') i.name = 'prep_cost'; else i.dataset.cost = l;
    label.append(i); return label;
  }));
  box.append(el('h3', name), grid); return box;
}));

// Removing a car: asks first, keeps the enquiries, then deletes the car for good.
function askRemove(c) {
  const box = $('confirm'), row = el('div', null, 'row'), keep = el('button', 'Keep it'), go = el('button', 'Remove car', 'primary');
  keep.onclick = () => box.close();
  go.onclick = run(async () => {
    box.close();
    await call(`/rest/v1/leads?car_id=eq.${c.id}`, { method: 'PATCH', body: JSON.stringify({ car_id: null }) });
    const gone = await call(`/rest/v1/cars?id=eq.${c.id}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
    if (!gone?.length) throw new Error('That car could not be removed. Please try again.');
    await load(); toast('Car removed');
  });
  row.append(keep, go);
  box.replaceChildren(el('h2', `Remove the ${carName(c)}?`), el('p', c.status === 'sold'
    ? 'This deletes the car, its costs and its sale, so it will also disappear from Sales by month. You cannot undo this.'
    : 'This deletes the car and its costs. You cannot undo this.'), el('p', 'Any enquiries about it stay in Leads.', 'muted'), row);
  box.showModal();
}
$('confirm').onclick = (e) => { if (e.target === $('confirm')) e.target.close(); };

function openBreakdown(c) {
  const box = $('breakdown'), known = c.purchase_price != null, sold = c.status === 'sold';
  const list = el('dl');
  const line = (name, value, cls) => { const d = el('div', null, cls); d.append(el('dt', name), el('dd', value)); list.append(d); };
  line('Date bought', c.purchase_date ? longDate(c.purchase_date) : 'Not added yet');
  line('Price paid for the car', known ? money(c.purchase_price) : 'Not added yet');
  for (const [name, items] of costGroups(c)) {
    line(name, items.length ? money(items.reduce((t, x) => t + x.amount, 0)) : 'Nothing added', 'group');
    for (const x of items) line(x.label, money(x.amount), 'part');
  }
  if (known) line('Spent on top of the price', money(totalCost(c) - Number(c.purchase_price)));
  line('Total cost', known ? money(totalCost(c)) : 'Not known yet', 'total');
  if (sold) {
    line('Date sold', c.sold_date ? longDate(c.sold_date) : 'Not added yet');
    line('Sold for', c.sale_price != null ? money(c.sale_price) : 'Not added yet');
    if (known && c.sale_price != null) line(profit(c) < 0 ? 'Loss' : 'Profit', money(Math.abs(profit(c))), profit(c) < 0 ? 'total loss' : 'total profit');
    if (known && Number(c.sale_price)) line('Profit margin', `${Math.round((profit(c) / c.sale_price) * 1000) / 10}%`);
  } else line('Asking price', c.price != null ? money(c.price) : 'No price yet');
  const top = el('div', null, 'top'); top.append(el('h2', carName(c)), el('span', STATUS[c.status], 'badge ' + c.status));
  const row = el('div', null, 'row'); const close = el('button', 'Close', 'primary'); close.onclick = () => box.close(); row.append(close);
  if (!partner) { const edit = el('button', 'Edit car'); edit.onclick = () => { box.close(); openCar(c); }; row.append(edit); }
  box.replaceChildren(top, list, ...(sold ? [el('p', 'Profit is before VAT and overheads.', 'muted')] : []), row);
  box.showModal();
}
$('breakdown').onclick = (e) => { if (e.target === $('breakdown')) e.target.close(); };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let month = day(new Date()).slice(0, 7);
function renderMonth() {
  const now = day(new Date()).slice(0, 7), year = month.slice(0, 4);
  const allSold = cars.filter((c) => c.status === 'sold' && c.sold_date);
  const pick = (m) => () => { month = m; renderMonth(); $('month').querySelector('.months [aria-pressed=true]').focus(); };
  const choice = (text, m, on) => { const b = el('button', text); b.setAttribute('aria-pressed', on); b.onclick = pick(m); return b; };

  const years = [...new Set([now.slice(0, 4), year, ...allSold.map((c) => c.sold_date.slice(0, 4))])].sort();
  const yearRow = el('div', null, 'row years');
  yearRow.append(...years.map((y) => choice(y, `${y}-${y === now.slice(0, 4) ? now.slice(5) : '12'}`, y === year)));
  const grid = el('div', null, 'months');
  grid.append(...MONTHS.map((name, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`, n = allSold.filter((c) => c.sold_date.startsWith(m)).length;
    const b = choice(name, m, m === month); b.append(el('span', n ? `${n} sold` : m > now ? 'To come' : 'None sold')); if (n) b.classList.add('has');
    b.disabled = m > now && !n; return b;
  }));

  const title = `${MONTHS[month.slice(5) - 1]} ${year}`;
  const sold = allSold.filter((c) => c.sold_date.startsWith(month));
  const costed = sold.filter((c) => c.purchase_price != null);
  const rows = sold.map((c) => {
    const a = el('article', null, 'card item sale'); const top = el('div', null, 'top'), known = c.purchase_price != null;
    top.append(el('strong', carName(c)), el('span', known ? `${profit(c) < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(profit(c)))}` : 'Profit unknown', known && profit(c) >= 0 ? 'badge sold' : 'badge amber'));
    const more = el('button', 'Price breakdown'); more.onclick = () => openBreakdown(c);
    const foot = el('div', null, 'top'); foot.append(el('div', known ? `Sold for ${money(c.sale_price)}, total cost ${money(totalCost(c))}` : `Sold for ${money(c.sale_price)}, price paid not added yet`, 'muted'), more);
    a.append(top, foot); a.onclick = (e) => { if (!e.target.closest('button')) openBreakdown(c); };
    return a;
  });
  const list = el('div', null, 'list'); list.append(...(rows.length ? rows : [empty(`No cars sold in ${title}.`)]));
  const notes = [el('p', 'Gross profit is before VAT and overheads.', 'muted')];
  if (costed.length < sold.length) notes.push(el('p', `${sold.length - costed.length} sold car(s) left out of profit: purchase price missing.`, 'flag'));
  $('month').replaceChildren(...(years.length > 1 ? [yearRow] : []), grid, el('h2', title), tiles([
    ['Cars sold', sold.length],
    ['Sales', money(sold.reduce((t, c) => t + Number(c.sale_price), 0))],
    ['Gross profit', money(costed.reduce((t, c) => t + profit(c), 0))],
  ]), el('h2', 'Cars sold'), list, ...notes);
}

// Extra costs in the car form, one row each.
function costRow({ label = '', amount = '' }) {
  const row = el('div', null, 'cost'), name = el('input'), sum = el('input'), remove = el('button', 'Remove');
  name.value = label; name.placeholder = 'e.g. Storage'; name.setAttribute('list', 'costNames'); name.setAttribute('aria-label', 'What the cost was for');
  sum.type = 'number'; sum.min = 0; sum.step = 0.01; sum.value = amount; sum.placeholder = '£'; sum.setAttribute('aria-label', 'Amount in pounds');
  remove.type = 'button'; remove.onclick = () => { row.remove(); costTotal(); };
  row.append(name, sum, remove); $('costRows').append(row);
  return name;
}
const readCosts = () => [...[...$('carForm').querySelectorAll('[data-cost]')].map((i) => ({ label: i.dataset.cost, amount: Number(i.value) })),
  ...[...$('costRows').children].map((r) => ({ label: r.children[0].value.trim() || 'Other', amount: Number(r.children[1].value) }))].filter((x) => x.amount > 0);
function costTotal() {
  const f = $('carForm').elements;
  $('costTotal').textContent = 'Total cost ' + money(totalCost({ purchase_price: f.purchase_price.value, prep_cost: f.prep_cost.value, costs: readCosts() }));
}

// Shows either the car form or the list of cars.
function carForm(open) { $('carForm').hidden = !open; $('carList').hidden = open; }

function soldFields() {
  const sold = $('carForm').elements.status.value === 'sold';
  for (const label of $('carForm').querySelectorAll('[data-sold]')) { label.hidden = !sold; label.querySelector('input').required = sold; }
  const date = $('carForm').elements.sold_date;
  if (sold && !date.value) date.value = day(new Date());
}

function openCar(c) {
  editing = c || null;
  const f = $('carForm'); f.reset();
  if (c) for (const key of ['year', 'make', 'model', 'mileage', 'price', 'purchase_price', 'prep_cost', 'purchase_date', 'status', 'sale_price', 'sold_date']) f.elements[key].value = c[key] ?? '';
  if (c) f.elements.aliases.value = (c.aliases || []).join(', ');
  $('carTitle').textContent = c ? `Edit ${carName(c)}` : 'Add car';
  $('costRows').replaceChildren();
  for (const x of extras(c || {})) {
    const box = [...f.querySelectorAll('[data-cost]')].find((i) => i.dataset.cost.toLowerCase() === x.label.toLowerCase() && !i.value);
    if (box) box.value = x.amount; else costRow(x);
  }
  costTotal(); soldFields(); show('stock'); carForm(true); window.scrollTo(0, 0);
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

function fillPriceCars() {
  const select = $('priceForm').elements.car, keep = select.value;
  select.replaceChildren(new Option('Not in stock yet', ''), ...cars.filter((c) => c.status !== 'sold').map((c) => new Option(carName(c), c.id)));
  select.value = keep;
}
$('priceForm').elements.car.onchange = (e) => {
  const c = cars.find((x) => x.id === e.target.value); if (!c) return;
  const f = $('priceForm').elements;
  f.make.value = c.make; f.model.value = c.model; f.year.value = c.year; f.mileage.value = c.mileage ?? '';
  f.maxMiles.value = c.mileage ? c.mileage * 2 : ''; f.bought.value = c.purchase_price ?? ''; f.prep.value = Number(c.prep_cost) + extras(c).reduce((t, x) => t + x.amount, 0) || '';
};
$('priceForm').elements.mileage.oninput = (e) => { const f = $('priceForm').elements; if (e.target.value) f.maxMiles.value = Number(e.target.value) * 2; };

function showResult(v, r) {
  const out = $('priceResult');
  if (r.error) { out.replaceChildren(el('p', r.error, 'flag')); return; }
  const box = el('article', null, 'card item');
  box.append(el('div', 'Price Agent suggests', 'muted'), el('h2', `${money(r.suggested)} for a quick sale`),
    el('div', `Profit ${money(r.profit)} (${r.margin}% of the sale price) after ${money(r.spent)} of costs.`, r.profit < 0 ? 'flag' : 'muted'),
    el('div', `Based on ${r.count} adverts: cheapest ${money(r.lowest)}, middle ${money(r.middle)}, highest ${money(r.highest)}. At the middle price your profit would be ${money(r.atMiddle.profit)}, but it may sell slower.`, 'muted'),
    ...r.warnings.map((w) => el('p', w, 'flag')),
    el('p', 'Take off anything not counted above, such as finance, VAT and your own time. These are advertised prices, not what cars actually sold for.', 'muted'));
  const car = cars.find((c) => c.id === v.car);
  if (car) {
    const b = el('button', 'Use as asking price', 'primary');
    b.onclick = run(async () => { await call(`/rest/v1/cars?id=eq.${car.id}`, { method: 'PATCH', body: JSON.stringify({ price: r.suggested }) }); await load(); toast('Asking price saved'); });
    box.append(b);
  }
  out.replaceChildren(box);
}
function compute(prices) {
  const v = Object.fromEntries(new FormData($('priceForm'))), n = (x) => Number(x) || 0;
  showResult(v, priceCheck(prices, { bought: n(v.bought), prep: n(v.prep), other: n(v.other) }, n(v.undercut)));
}
$('priceForm').onsubmit = run(async () => compute(readPrices($('priceForm').elements.prices.value)));

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
$('askAgent').onclick = run(async () => {
  const f = $('priceForm'), v = Object.fromEntries(new FormData(f));
  const steps = $('agentSteps'); steps.hidden = false; steps.replaceChildren(); $('priceResult').replaceChildren();
  const step = (text, state = 'doing') => { const li = el('li', text, state); steps.append(li); return li; };
  const finish = (li, text, state) => { li.textContent = text; li.className = state; };
  if (!f.reportValidity()) return;
  if (!v.make.trim() || !v.model.trim()) { step('Add the make and model first.', 'bad'); return; }
  const first = step(`Looking for ${[v.year, v.make, v.model, v.fuel, v.gearbox].filter(Boolean).join(' ')}${v.maxMiles ? ` up to ${Number(v.maxMiles).toLocaleString('en-GB')} miles` : ''}…`);
  let data;
  try {
    const res = await fetch('/api/market', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ make: v.make, model: v.model, year: v.year, fuel: v.fuel, gearbox: v.gearbox, maxMiles: v.maxMiles }) });
    if (res.status === 404) { f.querySelector('details').open = true; throw new Error('Automatic search is not connected yet. Paste prices of similar adverts below instead.'); }
    data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No answer.');
  } catch (e) { finish(first, e.message, 'bad'); return; }
  finish(first, `Found ${data.found} cars for sale. ${data.adverts.length} match yours.`, 'ok');
  if (data.adverts.length < 3) { step('Not enough close matches to give a safe price. Try leaving fuel or gearbox on Any, or paste prices below.', 'bad'); return; }
  await pause(500);
  f.elements.prices.value = data.adverts.map((a) => `£${a.price}${a.miles ? ` · ${a.miles} miles` : ''}`).join('\n');
  const last = step('Working out the price and your profit…'); await pause(600);
  compute(data.adverts.map((a) => a.price)); finish(last, 'Done. The adverts it used are listed under "Or paste prices yourself".', 'ok');
});
for (const b of document.querySelectorAll('nav [data-tab]')) b.onclick = () => show(b.dataset.tab);
$('signout').onclick = () => { signedOut(); location.reload(); };
$('addCar').onclick = () => openCar();
$('addCost').onclick = () => costRow({}).focus();
$('carForm').oninput = costTotal;
$('cancelCar').onclick = () => carForm(false);
$('carForm').elements.status.onchange = soldFields;
$('carForm').onsubmit = run(async (e) => {
  const form = e.target, v = Object.fromEntries(new FormData(form));
  const number = (x) => (x === '' ? null : Number(x));
  const sold = v.status === 'sold';
  const car = {
    year: Number(v.year), make: v.make.trim(), model: v.model.trim(),
    aliases: v.aliases.split(',').map((x) => x.trim()).filter(Boolean),
    mileage: number(v.mileage), price: number(v.price), purchase_price: number(v.purchase_price),
    prep_cost: number(v.prep_cost) ?? 0, purchase_date: v.purchase_date || null, costs: readCosts(), status: v.status,
    sale_price: sold ? number(v.sale_price) : null, sold_date: sold ? v.sold_date : null,
  };
  if (v.photoFile.size) car.photo = await shrink(v.photoFile);
  await call(editing ? `/rest/v1/cars?id=eq.${editing.id}` : '/rest/v1/cars', {
    method: editing ? 'PATCH' : 'POST',
    body: JSON.stringify(editing ? car : { ...car, dealership_id: dealershipId }),
  });
  await load(); carForm(false); window.scrollTo(0, 0); toast('Car saved');
});

async function enter() { tab = 'today'; if (await load()) welcome(); }
$('login').onsubmit = run(async (e) => {
  token = null;
  const { ok, data } = await auth('token?grant_type=password', Object.fromEntries(new FormData(e.target)));
  if (!ok) throw new Error('Wrong email or password.');
  keep(data); e.target.reset(); await enter();
});
$('register').onsubmit = run(async (e) => {
  const { email, password, again } = Object.fromEntries(new FormData(e.target));
  if (password !== again) throw new Error('The two passwords do not match.');
  token = null;
  const { ok, data } = await auth('signup', { email, password });
  if (!ok) throw new Error(data.error_code === 'user_already_exists' ? 'That email already has an account. Sign in instead.'
    : data.error_code === 'weak_password' ? 'Please choose a stronger password.'
    : 'We could not create that account. Please contact Global Motor Imports.');
  if (!data.access_token) throw new Error('Account created but not switched on yet. Please contact Global Motor Imports.');
  keep(data); e.target.reset(); await enter();
});
$('setup').onsubmit = run(async (e) => {
  await call('/rest/v1/rpc/register_dealership', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
  e.target.reset(); history.replaceState(null, '', location.pathname); await enter();
});
$('toRegister').onclick = () => screen('register');
$('toLogin').onclick = () => screen('login');
$('setupOut').onclick = () => { signedOut(); location.reload(); };
$('garageForm').onsubmit = run(async (e) => {
  await call(`/rest/v1/dealerships?id=eq.${dealershipId}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
  await load(); toast('Details saved');
});
$('passwordForm').onsubmit = run(async (e) => {
  await call('/auth/v1/user', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
  e.target.reset(); toast('Password changed');
});
// An invite link looks like: your-site/?invite=CODE
const invite = new URLSearchParams(location.search).get('invite');
if (invite) { $('setup').elements.p_code.value = invite; if (!token) screen('register'); }
function openForm(k) {
  kind = k; $('add').reset(); carOptions($('add').elements.car_id);
  $('addTitle').textContent = k === 'call' ? 'Add call' : 'Paste message';
  $('messageLabel').textContent = k === 'call' ? 'Notes' : 'Message';
  $('add').elements.source.value = k === 'call' ? 'Phone' : 'Facebook';
  $('add').elements.message.required = k === 'paste';
  $('add').hidden = false; show('leads'); window.scrollTo(0, 0);
}
$('paste').onclick = () => openForm('paste');
$('call').onclick = () => openForm('call');
$('cancel').onclick = () => { $('add').hidden = true; };
$('refresh').onclick = run(load);
$('add').onsubmit = run(async (e) => {
  const lead = manualLead({ kind, ...Object.fromEntries(new FormData(e.target)) }, cars);
  await call('/rest/v1/leads', { method: 'POST', body: JSON.stringify({ ...lead, dealership_id: dealershipId }) });
  e.target.hidden = true; await load(); toast('Lead saved');
});
if (token) run(load)();
