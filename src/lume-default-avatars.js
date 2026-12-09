// Lume: avatars that are just ST's stock picture (a character or persona created without an image of their own).
// The interface shows a letter instead, and nothing is sent to the model for them.
// Detection is by the picture itself (a 16×16 grey print compared with the stock images), so it also finds
// old characters and personas, whatever their file is called or however the stock image was cropped.
import fs from 'node:fs';
import path from 'node:path';

import { Jimp } from './jimp.js';
import { DEFAULT_AVATAR_PATH } from './constants.js';

const STOCK = [DEFAULT_AVATAR_PATH, './public/img/user-default.png'];
const SIZE = 16;
// Mean difference of grey levels (0–255) still treated as the same picture
const THRESHOLD = 6;

/** @type {Promise<number[][]>|null} */
let stockPrints = null;
/** @type {Map<string, {mtimeMs: number, size: number, stock: boolean}>} */
const cache = new Map();

/** A tiny grey print of an image. */
async function print(input) {
    const image = await Jimp.read(input);
    image.cover({ w: SIZE, h: SIZE });
    const data = image.bitmap.data;
    const out = [];
    for (let i = 0; i < data.length; i += 4) out.push((data[i] + data[i + 1] + data[i + 2]) / 3);
    return out;
}

const distance = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

/** Whether an avatar file is one of the stock pictures (cached by file time and size). */
async function isStock(file) {
    const stat = await fs.promises.stat(file);
    const known = cache.get(file);
    if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) return known.stock;
    stockPrints ??= Promise.all(STOCK.map(print));
    let stock = false;
    try {
        const own = await print(file);
        stock = (await stockPrints).some(ref => distance(own, ref) <= THRESHOLD);
    } catch (err) {
        console.warn('[Lume] Could not check avatar', file, err?.message || err);
    }
    cache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, stock });
    return stock;
}

/**
 * Avatar files in a directory (characters or user avatars) that show only the stock picture.
 * @param {string} dir Directory
 * @returns {Promise<string[]>} File names
 */
export async function listStockAvatars(dir) {
    const result = [];
    let files = [];
    try { files = (await fs.promises.readdir(dir, { withFileTypes: true })).filter(f => f.isFile() && f.name.toLowerCase().endsWith('.png')).map(f => f.name); } catch { return result; }
    for (const name of files) {
        if (await isStock(path.join(dir, name))) result.push(name);
    }
    return result;
}
