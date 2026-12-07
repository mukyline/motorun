// Reads an enquiry. Rule: if something is not clear, say so instead of guessing.
const PORTALS = [['autotrader', 'AutoTrader'], ['gumtree', 'Gumtree'], ['ebay', 'eBay']];
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g;
const LABELS = {
  name: /^\s*(?:name|buyer name|customer name|from name)\s*:\s*(.+)$/im,
  email: /^\s*(?:e-?mail|email address|buyer email)\s*:\s*(.+)$/im,
  phone: /^\s*(?:phone|telephone|tel|mobile|phone number|contact number)\s*:\s*(.+)$/im,
};

export function detectSource(fromEmail = '', body = '') {
  // Auto-forwards keep the sender; manual forwards quote it as a "From:" line.
  const senders = [fromEmail, ...(body.match(/^\s*>?\s*From:.*$/gim) || [])];
  for (const sender of senders) {
    const domain = (sender.match(EMAIL)?.[0] || '').split('@')[1]?.toLowerCase() || '';
    const hit = PORTALS.find(([key]) => domain.split('.').includes(key));
    if (hit) return hit[1];
  }
  return null;
}

const squash = (s) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

export function matchCar(text, cars) {
  const t = squash(text);
  const named = cars.filter((c) => [c.model, ...(c.aliases || [])].some((n) => t.includes(squash(n))));
  // Years written next to a car name, ignoring dates elsewhere in the email.
  const years = new Set();
  for (const c of named) {
    for (const n of [c.model, c.make, ...(c.aliases || [])]) {
      for (const m of t.matchAll(new RegExp(` (20[0-3]\\d)(?: \\w+)?${squash(n)}`, 'g'))) years.add(Number(m[1]));
    }
  }
  const fits = years.size ? named.filter((c) => years.has(c.year)) : named;
  if (fits.length === 1 && fits[0].status !== 'sold') return { car_id: fits[0].id, reason: null };
  if (fits.length === 1) return { car_id: fits[0].id, reason: 'That car is marked as sold' };
  if (fits.length > 1) return { car_id: null, reason: 'More than one car could match' };
  return { car_id: null, reason: named.length ? 'Year does not match any car in stock' : 'No car in stock matched' };
}

function labelled(body) {
  const get = (key) => body.match(LABELS[key])?.[1].trim() || null;
  const message = body.match(/^\s*(?:message|enquiry|comments?)\s*:[ \t]*([\s\S]+?)(?=\n\s*\n|\n\s*(?:name|e-?mail|phone|telephone|mobile)\s*:|$(?![\s\S]))/im)?.[1].trim();
  return { name: get('name'), email: get('email')?.match(EMAIL)?.[0] || null, phone: get('phone'), message: message || null };
}

export function readEmail(mail, cars) {
  const body = (mail.TextBody || (mail.HtmlBody || '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\r/g, '').trim();
  const from = mail.FromFull?.Email || mail.From || '';
  const portal = detectSource(from, body);
  const found = labelled(body);
  // Only trust the sender as the buyer when it is a person writing directly.
  const manualForward = /^\s*(fwd?|fw)\s*:/i.test(mail.Subject || '') || /forwarded message/i.test(body);
  const direct = !portal && !manualForward && !/(no-?reply|notification|forwarding)/i.test(from);
  const buyer_name = found.name || (direct ? mail.FromFull?.Name || null : null);
  const buyer_email = found.email || (direct ? from || null : null);
  const phones = [...new Set(body.match(PHONE) || [])];
  const buyer_phone = found.phone || (direct && phones.length === 1 ? phones[0] : null);
  const car = matchCar(`${mail.Subject || ''}\n${found.message || body}`, cars);

  const reasons = [];
  if (!buyer_name) reasons.push('Buyer name not found');
  if (!buyer_email && !buyer_phone) reasons.push('No contact details found');
  if (!found.message && !direct) reasons.push('Message could not be separated from the email');
  if (car.reason) reasons.push(car.reason);

  return {
    kind: 'email', source: portal || (direct ? 'Direct email' : 'Unknown'),
    buyer_name, buyer_email, buyer_phone,
    message: found.message || body, car_id: car.car_id,
    status: reasons.length ? 'needs_checking' : 'new', check_reasons: reasons,
  };
}

// For "Paste message" and "Add call": the salesperson types the details.
export function manualLead({ kind, source, name, phone, email, message, car_id }, cars) {
  const matched = car_id ? { car_id, reason: null } : matchCar(message || '', cars);
  const reasons = [];
  if (!name?.trim()) reasons.push('Buyer name not found');
  if (!phone?.trim() && !email?.trim() && kind === 'call') reasons.push('No contact details found');
  if (matched.reason) reasons.push(matched.reason);
  return {
    kind, source, buyer_name: name?.trim() || null, buyer_phone: phone?.trim() || null,
    buyer_email: email?.trim() || null, message: message?.trim() || '', car_id: matched.car_id,
    status: reasons.length ? 'needs_checking' : 'new', check_reasons: reasons,
    original: { typed: message || '' },
  };
}
