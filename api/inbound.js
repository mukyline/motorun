// Postmark sends each forwarded email here.
import { timingSafeEqual } from 'node:crypto';
import { readEmail } from '../public/parse.js';

function allowed(header = '') {
  const secret = process.env.INBOUND_SECRET;
  if (!secret) return false;
  const want = Buffer.from('Basic ' + Buffer.from(`postmark:${secret}`).toString('base64'));
  const got = Buffer.from(header);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function db(path, options = {}) {
  const key = process.env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json', ...options.headers };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // older style key
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, { ...options, headers });
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!allowed(req.headers.authorization)) return res.status(401).end();
  const mail = req.body || {};
  const code = String(mail.OriginalRecipient || mail.ToFull?.[0]?.Email || '').split('@')[0].split('+')[0].toLowerCase();
  if (!/^[a-z0-9]{6,32}$/.test(code) || !mail.MessageID) return res.status(200).json({ ignored: true });
  try {
    const [dealer] = await db(`dealerships?inbox_code=eq.${code}&select=id`);
    if (!dealer) return res.status(200).json({ ignored: true });
    const cars = await db(`cars?dealership_id=eq.${dealer.id}&select=id,year,make,model,aliases,status`);
    const { Attachments, ...original } = mail; // keep the email, not the attached files
    await db('leads?on_conflict=dealership_id,external_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ ...readEmail(mail, cars), dealership_id: dealer.id, external_id: mail.MessageID, original }),
    });
    return res.status(200).json({ saved: true });
  } catch (err) {
    console.error(err.message); // no buyer details in logs
    return res.status(500).end(); // Postmark will try again
  }
}
