/**
 * Prints a new Web Push (VAPID) key as JWK JSON, for the VAPID_KEY secret.
 * Pipe it straight in so it's never shown or saved:
 *   npm run -s vapid-key | npx wrangler secret put VAPID_KEY
 * Changing the key later turns off alerts on every device until players turn them on again.
 */
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
process.stdout.write(JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }));
export {};
