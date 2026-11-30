// One-time helper: makes the public key that fixes the extension's ID, so the ID is the
// same on every computer (Google sign-in needs a fixed ID). Prints the key for
// manifest.json and the resulting ID. The private key is not needed for "Load unpacked"
// installs and is thrown away.
//
//   node tools/make-key.js
import { generateKeyPairSync, createHash } from 'node:crypto';

export function extensionIdFromKey(base64Key) {
    const der = Buffer.from(base64Key, 'base64');
    const hex = createHash('sha256').update(der).digest('hex').slice(0, 32);
    return [...hex].map((c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}

if ((process.argv[1] || '').endsWith('make-key.js')) {
    const { publicKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'der' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const key = publicKey.toString('base64');
    console.log('KEY:', key);
    console.log('EXTENSION ID:', extensionIdFromKey(key));
}
