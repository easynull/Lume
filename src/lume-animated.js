// Lume: animated avatars. The card (or persona PNG) keeps the first frame, as before: that is what the model,
// card export and extensions see. The animated original is kept in a "_lume_animated" folder next to it,
// only to be shown in the interface.
import fs from 'node:fs';
import path from 'node:path';

export const ANIMATED_DIR = '_lume_animated';
const EXTS = ['.gif', '.webp', '.png'];

/**
 * Detects an animated GIF, WebP or APNG by its bytes.
 * @param {Buffer} buf File contents
 * @returns {string|null} Extension to keep it with, or null when the image is not animated
 */
export function animatedExt(buf) {
    if (!buf || buf.length < 16) return null;
    const head = buf.subarray(0, 12).toString('latin1');
    if (head.startsWith('GIF8')) {
        // More than one frame: a looping marker or several graphic control blocks
        if (buf.includes('NETSCAPE2.0', 0, 'latin1')) return '.gif';
        let frames = 0;
        for (let i = buf.indexOf(Buffer.from([0x21, 0xF9])); i !== -1 && frames < 2; i = buf.indexOf(Buffer.from([0x21, 0xF9]), i + 2)) frames++;
        return frames > 1 ? '.gif' : null;
    }
    if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return buf.includes('ANMF', 0, 'latin1') ? '.webp' : null;
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) {
        // APNG: an animation control chunk before the image data
        const actl = buf.indexOf('acTL', 8, 'latin1');
        const idat = buf.indexOf('IDAT', 8, 'latin1');
        return actl !== -1 && (idat === -1 || actl < idat) ? '.png' : null;
    }
    return null;
}

/** Removes every animated copy kept for this avatar. */
export function removeAnimated(dir, base) {
    for (const ext of EXTS) {
        const file = path.join(dir, ANIMATED_DIR, `${base}${ext}`);
        try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (err) { console.warn('[Lume] Could not remove animated avatar', file, err); }
    }
}

/**
 * After an avatar upload: keeps the uploaded file if it is animated, otherwise drops an older animated copy.
 * @param {string} uploadPath Uploaded file
 * @param {string} dir Characters or user avatars directory
 * @param {string} base Avatar file name without extension
 */
export function saveAnimated(uploadPath, dir, base) {
    try {
        removeAnimated(dir, base);
        const ext = animatedExt(fs.readFileSync(uploadPath));
        if (!ext) return;
        fs.mkdirSync(path.join(dir, ANIMATED_DIR), { recursive: true });
        fs.copyFileSync(uploadPath, path.join(dir, ANIMATED_DIR, `${base}${ext}`));
    } catch (err) {
        console.warn('[Lume] Could not keep animated avatar', err);
    }
}

/** Moves (or copies) the animated copy along with its avatar. */
export function moveAnimated(dir, oldBase, newBase, { copy = false } = {}) {
    for (const ext of EXTS) {
        const from = path.join(dir, ANIMATED_DIR, `${oldBase}${ext}`);
        if (!fs.existsSync(from)) continue;
        const to = path.join(dir, ANIMATED_DIR, `${newBase}${ext}`);
        try { copy ? fs.copyFileSync(from, to) : fs.renameSync(from, to); } catch (err) { console.warn('[Lume] Could not move animated avatar', err); }
    }
}

/**
 * Animated avatars in a directory.
 * @returns {Record<string, string>} Avatar base name → file name inside the animated folder
 */
export function listAnimated(dir) {
    const result = {};
    try {
        for (const file of fs.readdirSync(path.join(dir, ANIMATED_DIR))) {
            const { name, ext } = path.parse(file);
            if (EXTS.includes(ext.toLowerCase())) result[name] = file;
        }
    } catch { /* no animated avatars yet */ }
    return result;
}
