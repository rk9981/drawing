import { GoogleGenAI } from '@google/genai';

const EXPECTED_AMOUNT_INR = Number(process.env.PAYMENT_AMOUNT_INR || 100);
const EXPECTED_UPI = (process.env.PAYMENT_UPI_ID || '').trim().toLowerCase();
const EXPECTED_PAYEE = (process.env.PAYMENT_PAYEE_NAME || 'RAMESH KUMAR PANDEY').trim();
const MAX_RECEIPT_AGE_DAYS = 30;
const MAX_RECEIPT_AGE_MINUTES = MAX_RECEIPT_AGE_DAYS * 24 * 60;
const MAX_CLOCK_SKEW_MINUTES = 5;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const VERIFY_TIMEOUT_MS = 60_000;
const MAX_BYTES = 4 * 1024 * 1024;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function parseDataUrl(dataUrl) {
  const m = /^data:(?:image\/(?:png|jpeg|jpg|pjpeg|x-png|webp)|application\/octet-stream);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    String(dataUrl || '').trim()
  );
  if (!m) return null;
  const buf = Buffer.from(m[1].replace(/\s+/g, ''), 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return null;
  const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!isPng && !isJpg && !isWebp) return null;
  return { buf, mime: isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg' };
}

function normalizeTime(raw) {
  const s = String(raw || '').trim();
  const m24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(s);
  if (m24) return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  const m12 = /^([0]?\d|1[0-2]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)$/i.exec(s);
  if (m12) {
    let hr = Number(m12[1]) % 12;
    if (m12[3].toLowerCase() === 'pm') hr += 12;
    return `${String(hr).padStart(2, '0')}:${m12[2]}`;
  }
  return null;
}

function getIstParts(nowMs) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(nowMs));
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(nowMs));
  return { today, time };
}

function getDaysDiff(receiptYmd, todayYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receiptYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) return null;
  const [ry, rm, rd] = receiptYmd.split('-').map(Number);
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(ry, rm - 1, rd)) / (24 * 60 * 60 * 1000));
}

function getAgeMinutes(dateYmd, timeHhMm, nowMs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd) || !/^\d{2}:\d{2}$/.test(timeHhMm)) return null;
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = timeHhMm.split(':').map(Number);
  return Math.round((nowMs - (Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MS)) / 60000);
}

function words(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9@._\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const parsed = parseDataUrl(body?.screenshotDataUrl);
  if (!parsed) {
    return jsonResponse(400, {
      error: 'Valid PNG, JPG, ya WEBP screenshot photo (max 4 MB) upload karein.',
    });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(500, {
      error: 'Netlify Environment Variables me GEMINI_API_KEY set karein.',
    });
  }

  const nowMs = Date.now();
  const { today, time: nowTime } = getIstParts(nowMs);
  const ai = new GoogleGenAI({ apiKey });
  const controller = new AbortController();
  let timer;

  try {
    const reqPromise = ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'You are a fast, strict forensic auditor for Indian UPI payment receipts. Never guess digits, dates, or names. Set looksEdited=true if any font, alignment, color, or overlay appears fake or edited. Set isPaymentReceipt=false for non-receipt images.',
        input: [
          { type: 'image', mime_type: parsed.mime, data: parsed.buf.toString('base64') },
          {
            type: 'text',
            text: `Fast audit: genuine completed UPI receipt >= ₹${EXPECTED_AMOUNT_INR}? Current IST=${today} ${nowTime}. Receipts up to 30 days (1 month) old are valid; reject future dates. Expected QR payee: Name="${EXPECTED_PAYEE}", UPI="${EXPECTED_UPI || 'unknown'}". Return paymentDate YYYY-MM-DD and paymentTime 24h HH:MM.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isPaymentReceipt: { type: 'boolean' },
              paymentStatus: { type: 'string', enum: ['success', 'pending', 'failed', 'unknown'] },
              amountInr: { type: ['number', 'null'] },
              utr: { type: 'string' },
              payeeName: { type: 'string' },
              payeeUpi: { type: 'string' },
              paymentDate: { type: 'string' },
              paymentTime: { type: 'string' },
              looksEdited: { type: 'boolean' },
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
            required: [
              'isPaymentReceipt',
              'paymentStatus',
              'amountInr',
              'utr',
              'payeeName',
              'payeeUpi',
              'paymentDate',
              'paymentTime',
              'looksEdited',
              'confidence',
              'reason',
            ],
          },
        },
      },
      { signal: controller.signal }
    );

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Verification timed out after 1 minute'));
      }, VERIFY_TIMEOUT_MS);
    });

    const interaction = await Promise.race([reqPromise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const result = JSON.parse((interaction.output_text || '').trim());
    const utr = String(result.utr || '').replace(/\s+/g, '').toUpperCase();
    const validUtr = /^[A-Z0-9]{8,24}$/.test(utr);
    const amountInr = typeof result.amountInr === 'number' ? result.amountInr : null;
    const detectedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(result.paymentDate || '').trim())
      ? String(result.paymentDate).trim()
      : null;
    const detectedTime = normalizeTime(result.paymentTime);
    const ageMin = detectedDate && detectedTime ? getAgeMinutes(detectedDate, detectedTime, nowMs) : null;

    const combinedPayee = words(`${result.payeeName || ''} ${result.payeeUpi || ''}`);
    const payeeTokens = words(EXPECTED_PAYEE).split(' ').filter((t) => t.length >= 3);
    const upiClean = String(result.payeeUpi || '').trim().toLowerCase();
    const upiMatch = EXPECTED_UPI && upiClean ? upiClean === EXPECTED_UPI : false;
    const nameMatch = payeeTokens.length > 0 && payeeTokens.every((tok) => combinedPayee.includes(tok));
    const payeeOk = EXPECTED_UPI ? upiMatch || (!upiClean && nameMatch) : nameMatch;

    let reason = '';
    let verdict = 'rejected';

    const daysDiff = detectedDate ? getDaysDiff(detectedDate, today) : null;
    if (!result.isPaymentReceipt) {
      reason = 'Yeh valid UPI payment receipt screenshot nahi hai.';
    } else if (result.looksEdited) {
      reason = 'Yeh screenshot banawati/edited lag raha hai.';
    } else if (result.paymentStatus !== 'success') {
      reason = `Payment status "${result.paymentStatus}" hai.`;
    } else if (amountInr === null || amountInr < EXPECTED_AMOUNT_INR) {
      reason = `Paid amount kam hai (kam se kam ₹${EXPECTED_AMOUNT_INR} chahiye).`;
    } else if (!validUtr) {
      reason = 'Screenshot me valid UTR / Transaction ID saaf nahi dikh raha hai.';
    } else if (!payeeOk) {
      reason = `Payment diye gaye QR payee (${EXPECTED_PAYEE}) par match nahi hua.`;
    } else if (!detectedDate) {
      verdict = 'review';
      reason = `Screenshot me payment date clearly nahi dikh rahi hai (pichhle ${MAX_RECEIPT_AGE_DAYS} din ke andar ki date zaroori hai).`;
    } else if (daysDiff === null || daysDiff < 0) {
      reason = `Screenshot ki date (${detectedDate}) future ki hai — valid receipt nahi hai.`;
    } else if (daysDiff > MAX_RECEIPT_AGE_DAYS) {
      reason = `Screenshot ki date (${detectedDate}) 1 mahine (${MAX_RECEIPT_AGE_DAYS} din) se purani hai. Pichhle 1 mahine ke andar ka payment screenshot upload karein.`;
    } else if (ageMin !== null && ageMin < -MAX_CLOCK_SKEW_MINUTES) {
      reason = `Screenshot ka time (${detectedTime}) future ka dikh raha hai — valid receipt nahi hai.`;
    } else if (ageMin !== null && ageMin > MAX_RECEIPT_AGE_MINUTES) {
      reason = `Screenshot 1 mahine (${MAX_RECEIPT_AGE_DAYS} din) se purana hai. Pichhle 1 mahine ke andar ka payment screenshot upload karein.`;
    } else if ((Number(result.confidence) || 0) < 0.85) {
      verdict = 'review';
      reason = 'Screenshot ki clarity kam hai — clear photo upload karein.';
    } else {
      verdict = 'verified';
      reason = `Verified ₹${amountInr} payment on ${detectedDate}${detectedTime ? ` at ${detectedTime}` : ''} (Ref: ${utr}).`;
    }

    const approved = verdict === 'verified';
    return jsonResponse(201, {
      requestId: `PAY-${nowMs.toString(36).toUpperCase()}`,
      status: approved ? 'approved' : verdict === 'rejected' ? 'rejected' : 'pending',
      autoApproved: approved,
      utr: validUtr ? utr : '',
      amountInr: amountInr ?? EXPECTED_AMOUNT_INR,
      approvedAt: approved ? nowMs : null,
      expiresAt: approved ? nowMs + 30 * 24 * 60 * 60 * 1000 : null,
      validityDays: 30,
      verification: {
        verdict,
        reason,
        detectedDate,
        detectedTime,
      },
    });
  } catch (err) {
    return jsonResponse(504, {
      error: err instanceof Error ? err.message : 'Verification timeout. Dobara try karein.',
    });
  }
};
