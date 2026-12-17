// [Category B: Functional / Logic]


// [Category B: Functional / Logic] Meta Conversions API (server-side Lead).
// Runs only when META_PIXEL_ID + META_CAPI_ACCESS_TOKEN are configured in
// Cloudflare; the token is a secret and never reaches the client or the repo.
// Shares meta_event_id with the browser Pixel Lead for deduplication.
async function sha256Hex(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sendMetaLeadEvent(req, payload) {
  const pixelId = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!pixelId || !token || !payload.meta_event_id) return;
  try {
    const userData = {};
    const phoneDigits = String(payload.phone || '').replace(/\D/g, '');
    if (phoneDigits) {
      const normalized = phoneDigits.startsWith('0') ? `972${phoneDigits.slice(1)}` : phoneDigits;
      userData.ph = [await sha256Hex(normalized)];
    }
    if (payload.meta_fbp) userData.fbp = payload.meta_fbp;
    if (payload.meta_fbc) userData.fbc = payload.meta_fbc;
    const clientIp = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
    if (clientIp) userData.client_ip_address = String(clientIp).split(',')[0].trim();
    if (req.headers['user-agent']) userData.client_user_agent = req.headers['user-agent'];
    await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [{
          event_name: 'Lead',
          event_time: Math.floor(Date.now() / 1000),
          event_id: payload.meta_event_id,
          action_source: 'website',
          event_source_url: req.headers.referer || 'https://avihusitton.com/',
          user_data: userData,
          custom_data: { content_name: 'contact_form' },
        }],
      }),
    });
  } catch (err) {
    // Tracking must never break lead delivery.
    console.error('[meta-capi]', err);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { website, _t, meta_event_id, meta_fbp, meta_fbc, ...rest } = req.body || {};

    // 1. Server-side Honeypot validation
    if (website) {
      console.warn("Server-side honeypot triggered");
      // Silently return success to mislead the bot
      return res.status(200).json({ ok: true, message: 'Form submitted successfully' });
    }

    // 2. Timing-based anti-bot check (reject submissions under 3 seconds)
    if (_t) {
      const elapsed = Date.now() - Number(_t);
      if (elapsed < 3000) {
        console.warn("Submission too fast, likely bot:", elapsed, "ms");
        return res.status(200).json({ ok: true, message: 'Form submitted successfully' });
      }
    }

    // 3. Validate request origin (replaces client-exposed source_token)
    const allowedOrigins = [
      'https://avihusitton.com',
      'https://www.avihusitton.com',
      'https://therapy-new-stage.avihusitton.com',
    ];
    if (process.env.NODE_ENV === 'development') {
      allowedOrigins.push('http://localhost:3000', 'http://localhost:3001');
    }
    const origin = req.headers.origin || req.headers.referer || '';
    const isAllowed = allowedOrigins.some(allowed => origin.startsWith(allowed));
    if (!isAllowed) {
      console.error("Request from unauthorized origin:", origin);
      return res.status(403).json({ error: 'Forbidden' });
    }

    // 4. Forward the payload to Make.com Webhook
    const webhookUrl = process.env.MAKE_WEBHOOK_URL;
    if (!webhookUrl) {
      console.error("Missing MAKE_WEBHOOK_URL environment variable");
      return res.status(500).json({ error: 'שגיאה בשליחת הטופס. נסה שוב מאוחר יותר.' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(webhookUrl, {
        signal: controller.signal,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...rest,
          // Make sure we denote this is forwarded securely
          secure_forward: true
        }),
      });

      if (!response.ok) {
        console.error(`Make.com Webhook returned status ${response.status}`);
        return res.status(502).json({ error: 'שגיאה בשליחת הטופס. נסה שוב מאוחר יותר.' });
      }
    } finally {
      clearTimeout(timeout);
    }

    await sendMetaLeadEvent(req, { ...rest, meta_event_id, meta_fbp, meta_fbc });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('[contact API]', error);
    return res.status(500).json({ error: 'שגיאה בשליחת הטופס. נסה שוב מאוחר יותר.' });
  }
}
