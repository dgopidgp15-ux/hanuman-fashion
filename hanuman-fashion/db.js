const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const ENV_FILE = path.join(ROOT, '.env');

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

function writeJsonFile(filename, data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2), 'utf8');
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

let mode = 'json';
let client = null;
let database = null;
const memorySessions = new Set();

async function initDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const uri = (process.env.MONGODB_URI || '').trim();

  if (!uri) {
    mode = 'json';
    if (!fs.existsSync(path.join(DATA_DIR, 'admin.json'))) writeJsonFile('admin.json', DEFAULT_ADMIN);
    if (!fs.existsSync(path.join(DATA_DIR, 'products.json'))) writeJsonFile('products.json', SEED_PRODUCTS);
    if (!fs.existsSync(path.join(DATA_DIR, 'orders.json'))) writeJsonFile('orders.json', []);
    console.warn('[DB] MONGODB_URI is not set — running with temporary local JSON files in data/.');
    console.warn('[DB] Add MONGODB_URI to your .env file to switch to MongoDB.');
    return { mode };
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

  await Promise.all([
    productsCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ createdAt: -1 }),
    adminsCol.createIndex({ username: 1 }, { unique: true }),
    sessionsCol.createIndex({ token: 1 }, { unique: true }),
    sessionsCol.createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 })
  ]);

  // Seed empty collections from existing JSON files so no local data is lost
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

  console.log(`[DB] Connected to MongoDB database "${dbName}".`);
  return { mode, dbName };
}

function getMode() {
  return mode;
}

async function getProducts() {
  if (mode === 'mongodb') {
    return database.collection('products').find({}, { projection: { _id: 0 } }).toArray();
  }
  return readJsonFile('products.json', SEED_PRODUCTS);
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

  if (mode === 'mongodb') {
    await database.collection('products').insertOne({ ...clean });
    return clean;
  }
  const list = readJsonFile('products.json', SEED_PRODUCTS);
  list.push(clean);
  writeJsonFile('products.json', list);
  return clean;
}

async function updateProduct(id, patch) {
  const cleanPatch = { ...patch };
  delete cleanPatch._id;
  delete cleanPatch.id;

  if (mode === 'mongodb') {
    const result = await database.collection('products').findOneAndUpdate(
      { id },
      { $set: cleanPatch },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return result || null;
  }
  const list = readJsonFile('products.json', SEED_PRODUCTS);
  const idx = list.findIndex(x => x.id === id);
  if (idx < 0) return null;
  list[idx] = { ...list[idx], ...cleanPatch };
  writeJsonFile('products.json', list);
  return list[idx];
}

async function deleteProduct(id) {
  if (mode === 'mongodb') {
    const result = await database.collection('products').deleteOne({ id });
    return result.deletedCount > 0;
  }
  const list = readJsonFile('products.json', SEED_PRODUCTS);
  const idx = list.findIndex(x => x.id === id);
  if (idx < 0) return false;
  list.splice(idx, 1);
  writeJsonFile('products.json', list);
  return true;
}

async function getOrders() {
  if (mode === 'mongodb') {
    return database.collection('orders')
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
  }
  return readJsonFile('orders.json', []);
}

async function createOrder(data) {
  const order = {
    id: 'ORD' + Date.now().toString().slice(-8),
    createdAt: new Date().toISOString(),
    status: 'Pending Confirmation',
    ...data
  };
  delete order._id;

  if (mode === 'mongodb') {
    await database.collection('orders').insertOne({ ...order });
    return order;
  }
  const list = readJsonFile('orders.json', []);
  list.unshift(order);
  writeJsonFile('orders.json', list);
  return order;
}

async function getAdmin() {
  if (mode === 'mongodb') {
    return database.collection('admins').findOne({}, { projection: { _id: 0 } });
  }
  return readJsonFile('admin.json', DEFAULT_ADMIN);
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
  if (mode === 'mongodb') {
    const updates = { updatedAt: new Date().toISOString() };
    if (newPassword) updates.password = hashSecret(newPassword);
    if (newRecoveryPin) updates.recoveryPin = hashSecret(normalizePin(newRecoveryPin));
    await database.collection('admins').updateOne({ username }, { $set: updates });
    return;
  }
  const admin = readJsonFile('admin.json', DEFAULT_ADMIN);
  if (newPassword) admin.password = newPassword;
  if (newRecoveryPin) admin.recoveryPin = normalizePin(newRecoveryPin);
  writeJsonFile('admin.json', admin);
}

async function createSession(username) {
  const token = crypto.randomBytes(24).toString('hex');
  if (mode === 'mongodb') {
    await database.collection('sessions').insertOne({
      token,
      username,
      createdAt: new Date()
    });
    return token;
  }
  memorySessions.add(token);
  return token;
}

async function hasSession(token) {
  if (!token) return false;
  if (mode === 'mongodb') {
    const doc = await database.collection('sessions').findOne({ token }, { projection: { _id: 1 } });
    return !!doc;
  }
  return memorySessions.has(token);
}

async function clearSessions(keepToken) {
  if (mode === 'mongodb') {
    const filter = keepToken ? { token: { $ne: keepToken } } : {};
    await database.collection('sessions').deleteMany(filter);
    return;
  }
  memorySessions.clear();
  if (keepToken) memorySessions.add(keepToken);
}

async function closeDb() {
  if (client) {
    await client.close();
    client = null;
  }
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
  closeDb
};
