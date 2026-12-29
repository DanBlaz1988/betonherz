// Receives a cancellation, tells the owner, and sends the customer the
// confirmation of receipt (content, date and time) required by § 356a BGB.
const OWNER = 'contact@betonherz.eu';
const FROM = 'Betonherz <contact@betonherz.eu>';

const line = (v, max) =>
  String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, max);

async function send(env, mail) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: FROM, ...mail }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Resend answered ${r.status}`);
}

const go = (status) =>
  new Response(null, {
    status: 303,
    headers: { Location: `/widerrufen?status=${status}#status`, 'Cache-Control': 'no-store' },
  });

async function widerruf(req, env) {
  if (req.method !== 'POST') return go('start');

  let b;
  try {
    b = Object.fromEntries(await req.formData());
  } catch {
    return go('eingabe');
  }
  if (line(b.website, 10)) return go('fehler'); // filled only by bots

  const name = line(b.name, 100);
  const order = line(b.bestellung, 200);
  const email = line(b.email, 200);
  if (!name || !order || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) return go('eingabe');

  const when = new Date().toLocaleString('de-DE', {
    timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'medium',
  });
  const content =
    `Hiermit widerrufe ich den folgenden Vertrag.\n\n` +
    `Name: ${name}\nBestellung: ${order}\nE-Mail: ${email}\n\n` +
    `Eingegangen am: ${when} (Uhrzeit in Deutschland)`;

  try {
    await send(env, { to: [OWNER], reply_to: email, subject: 'Widerruf eingegangen', text: content });
  } catch (e) {
    console.error('Widerruf: owner mail failed:', e.message);
    return go('fehler');
  }

  try {
    await send(env, {
      to: [email],
      reply_to: OWNER,
      subject: 'Eingangsbestätigung deines Widerrufs',
      text:
        `Hallo,\n\ndein Widerruf ist bei uns eingegangen. Das ist sein Inhalt:\n\n${content}\n\n` +
        `Diese E-Mail bestätigt nur den Eingang. Wir melden uns bei dir.\n\n` +
        `Du hast nichts widerrufen? Dann antworte bitte kurz auf diese E-Mail.\n\n` +
        `Betonherz Productions\nDaniel Blazhevski\nc/o flexdienst – #21794\n` +
        `Kurt-Schumacher-Straße 74\n67663 Kaiserslautern`,
    });
  } catch (e) {
    console.error('Widerruf: customer mail failed:', e.message);
    return go('ohne-mail');
  }
  return go('ok');
}

export default {
  fetch(req, env) {
    return new URL(req.url).pathname === '/api/widerruf' ? widerruf(req, env) : env.ASSETS.fetch(req);
  },
};
