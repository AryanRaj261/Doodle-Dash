'use strict';

const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', '..', 'logs');
const ERROR_LOG = path.join(LOG_DIR, 'error.log');
const MAX_LOG_BYTES = Number(process.env.MAX_LOG_BYTES) || 5 * 1024 * 1024; // 5 MB
const FILE_LOGGING = process.env.DISABLE_FILE_LOG === '1' || process.env.VERCEL === '1'
  ? false
  : (process.env.ENABLE_FILE_LOG === '1' || process.env.NODE_ENV !== 'production');

let dirReady = false;
let writesSinceCheck = 0;

function ensureDir() {
  if (dirReady || !FILE_LOGGING) return;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    dirReady = true;
  } catch (err) {
    // Fall back to stderr-only if filesystem is read-only.
  }
}

function rotateIfNeeded() {
  writesSinceCheck++;
  if (writesSinceCheck < 50) return;
  writesSinceCheck = 0;
  fs.stat(ERROR_LOG, (err, st) => {
    if (!err && st.size >= MAX_LOG_BYTES) {
      fs.rename(ERROR_LOG, ERROR_LOG + '.1', () => {});
    }
  });
}

function formatError(err) {
  if (!err) return undefined;
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  return { message: String(err) };
}

function writeEntry(level, message, meta) {
  const entry = {
    time: new Date().toISOString(),
    level,
    message: String(message)
  };
  if (meta && typeof meta === 'object') {
    const clean = { ...meta };
    if (clean.err) clean.err = formatError(clean.err);
    Object.assign(entry, clean);
  }
  const line = JSON.stringify(entry);

  if (level === 'error') {
    console.error(line);
    if (FILE_LOGGING) {
      ensureDir();
      rotateIfNeeded();
      fs.appendFile(ERROR_LOG, line + '\n', () => {});
    }
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
  return entry;
}

module.exports = {
  info: (msg, meta) => writeEntry('info', msg, meta),
  warn: (msg, meta) => writeEntry('warn', msg, meta),
  error: (msg, meta) => writeEntry('error', msg, meta),
  ERROR_LOG
};
