const multer = require('multer');
const sharp = require('sharp');
const path = require('path');
const supabase = require('../config/supabase');

// HelloDeploy containers have 256 MB of RAM: keep libvips lean.
sharp.concurrency(1);
sharp.cache(false);

// Matches HelloDeploy's Nginx client_max_body_size (10m). Per-type limits
// (images 5 MB, documents 10 MB) are enforced in fileController.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
// Reject decompression bombs: ~40 megapixels covers any normal photo.
const MAX_INPUT_PIXELS = 40 * 1000 * 1000;

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_DOC_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/markdown'
];

const ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx',
  '.csv', '.ppt', '.pptx', '.txt', '.md'
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter(req, file, cb) {
    const allowed = [...ALLOWED_IMAGE_TYPES, ...ALLOWED_DOC_TYPES];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) return cb(null, true);
    cb(new Error('File type not allowed'));
  }
});

async function uploadFile(file, folder = 'uploads') {
  const isImage = ALLOWED_IMAGE_TYPES.includes(file.mimetype);
  let buffer = file.buffer;
  let mimeType = file.mimetype;
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let storedName;

  if (isImage) {
    buffer = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).webp({ quality: 85 }).toBuffer();
    mimeType = 'image/webp';
    storedName = `${uid}.webp`;
  } else {
    storedName = `${uid}${path.extname(file.originalname).toLowerCase()}`;
  }

  const filePath = `${folder}/${storedName}`;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;

  const { error } = await supabase.storage.from(bucket).upload(filePath, buffer, {
    contentType: mimeType,
    upsert: false
  });

  if (error) throw new Error(`Upload failed: ${error.message}`);

  return {
    originalName: file.originalname,
    storedName,
    filePath,
    mimeType,
    size: buffer.length,
    bucket,
    isWebP: isImage,
    uploadedAt: new Date()
  };
}

module.exports = { upload, uploadFile };
