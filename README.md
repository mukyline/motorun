# Moto Run leads inbox

Forwarded enquiry emails, pasted messages and calls in one list, kept separate for each dealership.

## Put it online (about an hour)

Never paste your secret keys into a chat.

1. **GitHub:** create a private repository and upload everything in this folder.
2. **Supabase:** create a project in a UK or EU region.
   - SQL Editor: paste `supabase/schema.sql` and run it.
   - Authentication: add a user (the dealer's email and a password). Turn off public sign-ups.
   - SQL Editor: open `supabase/first-dealer.sql`, change the email, run it. Copy the forwarding address it shows.
3. **config.js:** in `public/config.js`, put your Supabase project URL and **publishable** key. Never the secret key.
4. **Vercel:** import the GitHub repository (framework: "Other"). Add three environment variables:
   - `SUPABASE_URL`: your project URL
   - `SUPABASE_SECRET_KEY`: the Supabase **secret** key
   - `INBOUND_SECRET`: a long random password, letters and numbers only
   Then deploy (redeploy if you add the variables afterwards).
5. **Postmark:** in your server's inbound settings:
   - Webhook URL: `https://postmark:YOUR_INBOUND_SECRET@YOUR-SITE/api/inbound`
   - Inbound domain: `leads.yourdomain.co.uk`
6. **Your domain:** add an MX record for `leads` pointing to `inbound.postmarkapp.com`, priority 10.
7. **Test:** email the forwarding address from your own email, then press Refresh in the app.
8. **Garage email:** set up auto-forwarding to that address. If their email provider sends a
   confirmation code, it appears in Leads under "Needs checking"; open "Original" to read it.

## Not built yet

- AI reply drafts
- Adding and editing cars on screen (for now, add rows in Supabase's Table Editor)
- Sign-in lasts about an hour, then asks again
- Emails with very large attachments may be rejected by the host
- Automatic deletion of old enquiries (decide how long to keep them before real use)

## Tests

`npm test` checks email reading and the webhook.
`test/isolation.sql` checks that one dealership cannot see or change another's data
(run only on a throwaway local database, after `test/stub-supabase.sql` and `supabase/schema.sql`).
