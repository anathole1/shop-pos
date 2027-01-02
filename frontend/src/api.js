const TOKEN_KEY = 'shoes_shop_token';

// "Remember me" keeps the sign-in after the browser is closed (localStorage);
// without it the sign-in ends when the browser tab is closed (sessionStorage).
export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export function setToken(token, remember = true) {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

// For security a sign-in ends after 5 minutes without any mouse, keyboard or touch activity.
// The time of the last activity is kept in localStorage so that all open tabs share it.
const ACTIVE_KEY = 'shoes_shop_last_active';
export const IDLE_LIMIT_MS = 5 * 60 * 1000;
export const touchActivity = () => localStorage.setItem(ACTIVE_KEY, String(Date.now()));
export const isIdleTooLong = () => Date.now() - Number(localStorage.getItem(ACTIVE_KEY) || 0) > IDLE_LIMIT_MS;

// Small wrapper around fetch: adds the sign-in token, sends/reads JSON and turns server errors into Error objects.
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach the server. Check that it is running.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/auth/login') {
    setToken(null);
    window.dispatchEvent(new Event('auth:expired'));
  }
  if (!response.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// Shrinks a photo in the browser (longest side 800px, JPEG) and uploads it. Phone photos are several MB; this sends ~100 KB.
// A logo is sent as PNG instead ({ type: 'image/png' }) so a see-through background stays see-through.
export async function uploadImage(path, file, { type = 'image/jpeg', max = 800 } = {}) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That file is not a picture this browser can read. Use a JPG or PNG.');
  }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#fff'; // JPEG has no see-through, so transparent areas become white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));

  const response = await fetch(`/api${path}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': type },
    body: blob,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The photo could not be uploaded');
  return data;
}

export function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== '' && value != null) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
}
