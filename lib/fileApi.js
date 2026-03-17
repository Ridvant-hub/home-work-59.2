'use strict';

const fs = require('fs').promises;
const path = require('path');
const { promisify } = require('util');
const zlib = require('zlib');
const gzipAsync = zlib.promises && zlib.promises.gzip
  ? zlib.promises.gzip.bind(zlib.promises)
  : promisify(zlib.gzip);
const gunzipAsync = zlib.promises && zlib.promises.gunzip
  ? zlib.promises.gunzip.bind(zlib.promises)
  : promisify(zlib.gunzip);

const DATA_DIR = path.join(__dirname, '..', 'data');

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function listFiles() {
  try {
    await ensureDataDir();
    const names = await fs.readdir(DATA_DIR);
    const files = await Promise.all(
      names.map(async (name) => {
        const fullPath = path.join(DATA_DIR, name);
        const stat = await fs.stat(fullPath);
        return stat.isFile() ? { name, size: stat.size } : null;
      })
    );
    return files.filter(Boolean);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function readFile(name) {
  const safeName = path.basename(name);
  const filePath = path.join(DATA_DIR, safeName);
  return fs.readFile(filePath, 'utf8');
}

async function writeFile(name, content) {
  await ensureDataDir();
  const safeName = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(DATA_DIR, safeName);
  await fs.writeFile(filePath, content, 'utf8');
  return safeName;
}

/**
 * Стиснення файлу (gzip). Читає файл, стискає, зберігає як <ім'я>.gz
 * @param {string} name - Ім'я файлу в data/
 * @returns {Promise<string>} - Ім'я створеного файлу (name.gz)
 */
async function compressFile(name) {
  const safeName = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(DATA_DIR, safeName);
  const data = await fs.readFile(filePath);
  const compressed = await gzipAsync(data);
  // 3. Унікальність: підбираємо вільне ім'я файлу
  let baseOutName = safeName + '.gz';
  let outName = baseOutName;
  let counter = 1;
  // шукаємо унікальне ім'я виду name.gz, name(1).gz, name(2).gz, ...
  // якщо файл з таким ім'ям вже існує.
  while (true) {
    try {
      await fs.access(path.join(DATA_DIR, outName));
      const ext = path.extname(baseOutName); // ".gz"
      const base = baseOutName.slice(0, -ext.length); // "name"
      outName = `${base}(${counter})${ext}`;
      counter += 1;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        // файлу ще немає — це унікальне ім'я
        break;
      }
      throw err;
    }
  }
  const outPath = path.join(DATA_DIR, outName);
  await fs.writeFile(outPath, compressed);
  return outName;
}

/**
 * Розпакування файлу (gunzip). Очікує файл з розширенням .gz
 * @param {string} name - Ім'я файлу (наприклад file.txt.gz)
 * @returns {Promise<string>} - Ім'я створеного файлу (без .gz)
 */
async function decompressFile(name) {
  const safeName = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeName.endsWith('.gz')) {
    const err = new Error('Файл повинен мати розширення .gz');
    err.code = 'INVALID_INPUT';
    throw err;
  }
  const filePath = path.join(DATA_DIR, safeName);
  const data = await fs.readFile(filePath);
  const decompressed = await gunzipAsync(data);
  // Decompress. Унікальність:
  // Підбираємо унікальне ім'я для розпакованого файлу:
  // file.txt, file(1).txt, file(2).txt, ...
  const baseOutName = safeName.slice(0, -3); // без ".gz"
  const ext = path.extname(baseOutName); // ".txt"
  const base = baseOutName.slice(0, -ext.length) || baseOutName; // "file"
  let outName = baseOutName;
  let counter = 1;
  while (true) {
    try {
      await fs.access(path.join(DATA_DIR, outName));
      outName = `${base}(${counter})${ext}`;
      counter += 1;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        break;
      }
      throw err;
    }
  }
  const outPath = path.join(DATA_DIR, outName);
  await fs.writeFile(outPath, decompressed);
  return outName;
}

module.exports = { listFiles, readFile, writeFile, compressFile, decompressFile, DATA_DIR };
