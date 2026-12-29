const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { requirePermission } = require('../middleware/auth');
const { HttpError, cleanStr, isEmail } = require('../utils');
const { getSettings, saveSettings, emailList } = require('../services/settings');
const { emailEnabled } = require('../services/mailer');
const { PAYMENT_METHODS } = require('../payments');

const router = express.Router();

// Everyone signed in needs the shop details and currency; only managers see the notification addresses.
router.get('/', async (req, res) => {
  const settings = await getSettings();
  if (!req.user.permissions.has('settings.manage')) delete settings.notification_emails;
  res.json({ ...settings, email_enabled: emailEnabled, payment_methods: PAYMENT_METHODS });
});

router.put('/', requirePermission('settings.manage'), async (req, res) => {
  const b = req.body || {};
  const shopName = cleanStr(b.shop_name, 100);
  const currency = cleanStr(b.currency, 8);
  const emails = emailList(b.notification_emails);
  if (!shopName) throw new HttpError(400, 'Shop name is required');
  if (!currency) throw new HttpError(400, 'Currency is required (for example RWF or $)');
  const bad = emails.find((e) => !isEmail(e));
  if (bad) throw new HttpError(400, `"${bad}" is not a valid email address`);
  await saveSettings({
    shop_name: shopName,
    shop_address: cleanStr(b.shop_address, 200),
    shop_phone: cleanStr(b.shop_phone, 40),
    currency,
    decimals: String(b.decimals) === '0' ? '0' : '2',
    invoice_footer: cleanStr(b.invoice_footer, 200),
    notification_emails: emails.join(', '),
  });
  res.json({ ok: true });
});

// ---- Shop logo ----
const LOGO_DIR = path.join(__dirname, '..', '..', 'uploads', 'shop');

// The file type is decided by looking at the first bytes of the file, not by what the browser claims.
function imageExtension(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function removeLogoFile(name) {
  if (!name || !/^[\w-]+\.(jpg|png|webp)$/.test(name)) return;
  fs.promises.unlink(path.join(LOGO_DIR, name)).catch(() => {});
}

router.put(
  '/logo',
  requirePermission('settings.manage'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '4mb' }),
  async (req, res) => {
    const extension = Buffer.isBuffer(req.body) ? imageExtension(req.body) : null;
    if (!extension) throw new HttpError(400, 'Choose a JPG, PNG or WebP picture');
    const previous = (await getSettings()).shop_logo;

    await fs.promises.mkdir(LOGO_DIR, { recursive: true });
    const name = `logo-${crypto.randomBytes(8).toString('hex')}.${extension}`;
    await fs.promises.writeFile(path.join(LOGO_DIR, name), req.body);
    await saveSettings({ shop_logo: name });
    removeLogoFile(previous);
    res.json({ shop_logo: name });
  }
);

router.delete('/logo', requirePermission('settings.manage'), async (req, res) => {
  const previous = (await getSettings()).shop_logo;
  await saveSettings({ shop_logo: '' });
  removeLogoFile(previous);
  res.json({ ok: true });
});

module.exports = router;
