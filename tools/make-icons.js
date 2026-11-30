// One-time helper: draws the toolbar icons (a white envelope on a teal rounded square).
//   node tools/make-icons.js
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
};

function png(size) {
    // Blue-to-violet rounded square with a white envelope, like the app mark in the UI
    const stops = [[72, 162, 255], [10, 108, 240], [91, 61, 245]];
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const grad = (t) => (t < .52 ? mix(stops[0], stops[1], t / .52) : mix(stops[1], stops[2], (t - .52) / .48));
    const white = [255, 255, 255, 255];
    const clear = [0, 0, 0, 0];
    const r = size * 0.23;
    const px = (x, y) => {
        const cx = Math.min(Math.max(x, r), size - 1 - r);
        const cy = Math.min(Math.max(y, r), size - 1 - r);
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return clear;
        const L = size * 0.22, R = size * 0.78, T = size * 0.3, B = size * 0.7;
        const w = Math.max(1, size / 14);
        if (x >= L - w / 2 && x <= R + w / 2 && y >= T - w / 2 && y <= B + w / 2) {
            const edge = x - L < w || R - x < w || y - T < w || B - y < w;
            const mid = (L + R) / 2;
            const vy = T + ((mid - L) - Math.abs(x - mid)) * ((B - T) * 0.55) / (mid - L);
            if (edge || (Math.abs(y - vy) < w * 0.8 && y < B - w)) return white;
        }
        return [...grad((x + y) / (2 * size)), 255];
    };
    const raw = Buffer.alloc(size * (size * 4 + 1));
    for (let y = 0; y < size; y++) {
        raw[y * (size * 4 + 1)] = 0;
        for (let x = 0; x < size; x++) {
            const p = px(x, y);
            raw.set(p, y * (size * 4 + 1) + 1 + x * 4);
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
    ]);
}

mkdirSync('icons', { recursive: true });
for (const s of [16, 48, 128]) writeFileSync(`icons/icon${s}.png`, png(s));
console.log('icons written');
