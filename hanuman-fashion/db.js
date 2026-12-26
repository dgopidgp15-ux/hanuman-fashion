const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOADS_DIR = path.join(ROOT, 'public', 'uploads');
const ENV_FILE = path.join(ROOT, '.env');

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const EXT_TO_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

const SEED_PRODUCTS = [
  { id: 'HF001', name: 'Elegant Floral Kurti', category: 'Kurtis', price: 899, oldPrice: 1199, discount: 25, image: 'https://images.unsplash.com/photo-1583391733956-6c78276477e2?auto=format&fit=crop&w=700&q=80', sizes: ['S', 'M', 'L', 'XL'], stock: 20 },
  { id: 'HF002', name: 'Classic Denim Jacket', category: 'Western Wear', price: 1299, oldPrice: 1599, discount: 19, image: 'https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&w=700&q=80', sizes: ['M', 'L', 'XL'], stock: 12 },
  { id: 'HF003', name: 'Festive Silk Saree', category: 'Sarees', price: 1899, oldPrice: 2499, discount: 24, image: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=700&q=80', sizes: ['Free Size'], stock: 8 },
  { id: 'HF004', name: 'Trendy Co-ord Set', category: 'New Arrivals', price: 1499, oldPrice: 1999, discount: 25, image: 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=700&q=80', sizes: ['S', 'M', 'L'], stock: 15 }
];

const DEFAULT_ADMIN = {
  username: 'admin',
  password: 'admin123',
  recoveryPin: '7036373089'
};

function loadEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  const content = fs.readFileSync(ENV_FILE, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnv();

function normalizePin(v) {
  return String(v ?? '').replace(/[\s-]+/g, '');
}

function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifySecret(plain, stored) {
  const p = String(plain ?? '');
  const s = String(stored ?? '');
  if (!s) return false;
  if (s.startsWith('scrypt:')) {
    const parts = s.split(':');
    if (parts.length !== 3) return false;
    const [, salt, hex] = parts;
    const derived = crypto.scryptSync(p, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  return p === s;
}

function readJsonFile(filename, fallback) {
  const fp = path.join(DATA_DIR, filename);
  if (!fs.existsSync(fp)) return fallback;
  const raw = fs.readFileSync(fp, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function pickDbName(uri) {
  if (process.env.MONGODB_DB && process.env.MONGODB_DB.trim()) {
    return process.env.MONGODB_DB.trim();
  }
  try {
    const afterHost = uri.replace(/^mongodb(\+srv)?:\/\/[^/]+/, '');
    const dbPart = afterHost.split('?')[0].replace(/^\/+/, '').trim();
    if (dbPart) return dbPart;
  } catch (_) {}
  return 'hanuman_fashion';
}

let mode = 'disconnected';
let client = null;
let database = null;

async function initDb() {
  const uri = (process.env.MONGODB_URI || '').trim();

  if (!uri) {
    throw new Error('MONGODB_URI is required. Set it in hanuman-fashion/.env or your host environment variables.');
  }

  const { MongoClient } = require('mongodb');
  client = new MongoClient(uri);
  await client.connect();
  const dbName = pickDbName(uri);
  database = client.db(dbName);
  mode = 'mongodb';

  const productsCol = database.collection('products');
  const ordersCol = database.collection('orders');
  const adminsCol = database.collection('admins');
  const sessionsCol = database.collection('sessions');
  const uploadsCol = database.collection('uploads');

  await Promise.all([
    productsCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ createdAt: -1 }),
    adminsCol.createIndex({ username: 1 }, { unique: true }),
    sessionsCol.createIndex({ token: 1 }, { unique: true }),
    sessionsCol.createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 }),
    uploadsCol.createIndex({ filename: 1 }, { unique: true })
  ]);

  // One-time seed for empty collections in a brand-new database
  if ((await productsCol.countDocuments()) === 0) {
    const seedProducts = readJsonFile('products.json', SEED_PRODUCTS);
    if (Array.isArray(seedProducts) && seedProducts.length) {
      await productsCol.insertMany(seedProducts.map(({ _id, ...rest }) => rest));
      console.log(`[DB] Seeded ${seedProducts.length} product(s) into MongoDB.`);
    }
  }

  if ((await ordersCol.countDocuments()) === 0) {
    const seedOrders = readJsonFile('orders.json', []);
    if (Array.isArray(seedOrders) && seedOrders.length) {
      await ordersCol.insertMany(seedOrders.map(({ _id, ...rest }) => rest));
      console.log(`[DB] Seeded ${seedOrders.length} order(s) into MongoDB.`);
    }
  }

  if ((await adminsCol.countDocuments()) === 0) {
    const seedAdmin = readJsonFile('admin.json', DEFAULT_ADMIN);
    const username = String(seedAdmin.username || DEFAULT_ADMIN.username).trim();
    const password = String(seedAdmin.password || DEFAULT_ADMIN.password);
    const recoveryPin = normalizePin(seedAdmin.recoveryPin || DEFAULT_ADMIN.recoveryPin);
    await adminsCol.insertOne({
      username,
      password: hashSecret(password),
      recoveryPin: hashSecret(recoveryPin),
      createdAt: new Date().toISOString()
    });
    console.log(`[DB] Seeded admin account "${username}" into MongoDB (password & PIN hashed).`);
  }

  // Migrate any local /uploads/* images referenced by products into MongoDB
  const productsWithUploads = await productsCol
    .find({ image: { $regex: '^/uploads/' } }, { projection: { _id: 0, image: 1 } })
    .toArray();
  for (const prod of productsWithUploads) {
    const filename = path.basename(prod.image);
    const fp = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(fp)) continue;
    const exists = await uploadsCol.findOne({ filename }, { projection: { _id: 1 } });
    if (exists) continue;
    const buffer = fs.readFileSync(fp);
    if (buffer.length > MAX_UPLOAD_BYTES) continue;
    const ext = path.extname(filename).toLowerCase();
    await saveUpload({
      filename,
      contentType: EXT_TO_MIME[ext] || 'image/jpeg',
      buffer
    });
    console.log(`[DB] Migrated image "${filename}" into MongoDB uploads collection.`);
  }

  console.log(`[DB] Connected to MongoDB database "${dbName}".`);
  return { mode, dbName };
}

function getMode() {
  return mode;
}

async function getProducts() {
  return database.collection('products').find({}, { projection: { _id: 0 } }).toArray();
}

async function createProduct(product) {
  const clean = {
    ...product,
    id: 'HF' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    price: +product.price,
    oldPrice: +(product.oldPrice || product.price),
    stock: +(product.stock || 0),
    discount: +(product.discount || 0)
  };
  delete clean._id;
  await database.collection('products').insertOne({ ...clean });
  return clean;
}

async function updateProduct(id, patch) {
  const cleanPatch = { ...patch };
  delete cleanPatch._id;
  delete cleanPatch.id;
  const result = await database.collection('products').findOneAndUpdate(
    { id },
    { $set: cleanPatch },
    { returnDocument: 'after', projection: { _id: 0 } }
  );
  return result || null;
}

async function deleteProduct(id) {
  const result = await database.collection('products').deleteOne({ id });
  return result.deletedCount > 0;
}

async function getOrders() {
  return database.collection('orders')
    .find({}, { projection: { _id: 0 } })
    .sort({ createdAt: -1 })
    .toArray();
}

async function createOrder(data) {
  const order = {
    id: 'ORD' + Date.now().toString().slice(-8),
    createdAt: new Date().toISOString(),
    status: 'Pending Confirmation',
    ...data
  };
  delete order._id;
  await database.collection('orders').insertOne({ ...order });
  return order;
}

async function getAdmin() {
  return database.collection('admins').findOne({}, { projection: { _id: 0 } });
}

function verifyAdminPassword(plain, admin) {
  return admin ? verifySecret(plain, admin.password) : false;
}

function verifyAdminPin(plain, admin) {
  if (!admin) return false;
  return verifySecret(normalizePin(plain), admin.recoveryPin) ||
    verifySecret(String(plain ?? '').trim(), admin.recoveryPin);
}

async function updateAdminCredentials(username, { newPassword, newRecoveryPin }) {
  const updates = { updatedAt: new Date().toISOString() };
  if (newPassword) updates.password = hashSecret(newPassword);
  if (newRecoveryPin) updates.recoveryPin = hashSecret(normalizePin(newRecoveryPin));
  await database.collection('admins').updateOne({ username }, { $set: updates });
}

async function createSession(username) {
  const token = crypto.randomBytes(24).toString('hex');
  await database.collection('sessions').insertOne({
    token,
    username,
    createdAt: new Date()
  });
  return token;
}

async function hasSession(token) {
  if (!token) return false;
  const doc = await database.collection('sessions').findOne({ token }, { projection: { _id: 1 } });
  return !!doc;
}

async function clearSessions(keepToken) {
  const filter = keepToken ? { token: { $ne: keepToken } } : {};
  await database.collection('sessions').deleteMany(filter);
}

async function saveUpload({ filename, contentType, buffer }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Empty image data.');
    err.statusCode = 400;
    throw err;
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    const err = new Error('Image must be 5 MB or smaller.');
    err.statusCode = 413;
    throw err;
  }
  await database.collection('uploads').updateOne(
    { filename },
    {
      $setOnInsert: {
        filename,
        contentType: contentType || 'image/jpeg',
        data: buffer,
        size: buffer.length,
        createdAt: new Date()
      }
    },
    { upsert: true }
  );
  return { filename, size: buffer.length, contentType: contentType || 'image/jpeg' };
}

async function getUpload(filename) {
  const doc = await database.collection('uploads').findOne({ filename }, { projection: { _id: 0 } });
  if (!doc || !doc.data) return null;
  let data;
  if (Buffer.isBuffer(doc.data)) {
    data = doc.data;
  } else if (typeof doc.data.length === 'function' && typeof doc.data.read === 'function') {
    data = doc.data.read(0, doc.data.length());
  } else if (doc.data.buffer) {
    data = Buffer.from(doc.data.buffer, doc.data.byteOffset || 0, doc.data.position ?? doc.data.byteLength);
  } else {
    data = Buffer.from(doc.data);
  }
  return {
    filename: doc.filename,
    contentType: doc.contentType || 'application/octet-stream',
    data: Buffer.isBuffer(data) ? data : Buffer.from(data)
  };
}

async function closeDb() {
  if (client) {
    await client.close();
    client = null;
  }
  mode = 'disconnected';
}

module.exports = {
  initDb,
  getMode,
  normalizePin,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getOrders,
  createOrder,
  getAdmin,
  verifyAdminPassword,
  verifyAdminPin,
  updateAdminCredentials,
  createSession,
  hasSession,
  clearSessions,
  saveUpload,
  getUpload,
  closeDb
};
