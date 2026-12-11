const path = require('path');
const fs = require('fs');
const multer = require('multer');

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let subfolder = 'misc';
    if (file.fieldname === 'dissertation') subfolder = 'dissertations';
    else if (file.fieldname === 'sourceCodes') subfolder = 'sourcecodes';
    else if (file.fieldname === 'attachment') subfolder = 'attachments';

    const targetDir = path.join(UPLOAD_ROOT, subfolder);
    ensureDir(targetDir);
    cb(null, targetDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 50);
    const stamp = Date.now();
    cb(null, `${stamp}_${base}${ext}`);
  }
});

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg'
]);

const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024 // 25 MB max per file
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error(`Unsupported file type (${ext}). Allowed: PDF, DOC/DOCX, ZIP/RAR/7Z, TXT/MD, PNG/JPG.`));
    }
    cb(null, true);
  }
});

module.exports = {
  upload,
  UPLOAD_ROOT
};
