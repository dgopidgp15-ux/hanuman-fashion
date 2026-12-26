# Hanuman Fashion

Runnable e-commerce starter for Antigravity / VS Code.

## Run in Antigravity
1. Open the extracted `hanuman-fashion` folder in Antigravity.
2. Open Terminal.
3. Run `npm start` (Node.js 18+ required).
4. Open `http://localhost:3000`.
5. Admin: `http://localhost:3000/admin/`.

## Admin login
- Username: `admin`
- Default password: `admin123`
- Recovery PIN for Forgot Password: `7036373089`

**Change the recovery PIN before publishing.** It is stored in `data/admin.json` for this demo.

## WhatsApp
The shop WhatsApp number is configured as **+91 70363 73089** in `public/app.js`.
Customers can use WhatsApp support or order their cart directly.

## Admin features
- Login / logout
- Forgot password using recovery PIN
- Add product
- Edit product
- Remove product
- Stock and discount control
- View orders

## Orders
Checkout saves orders directly to MongoDB (with status `Pending Confirmation`) and redirects the customer to WhatsApp with the order ID and cart items to confirm delivery and payment directly with the shop owner. No Razorpay account or API keys are required.

## Database (MongoDB)
The server uses MongoDB via `db.js` and the official `mongodb` driver.

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB Atlas (or local MongoDB) connection string.
3. Optional: set `MONGODB_DB` (defaults to the database name in your URI, or `hanuman_fashion`).
4. Run `npm start`.

On first connect, empty MongoDB collections (`products`, `orders`, `admins`) are automatically seeded from `data/*.json`, and admin passwords and recovery PINs are stored hashed with `scrypt`. Login sessions are persisted in a `sessions` collection with a 7-day TTL.

Check `http://localhost:3000/api/health` to confirm `{ "ok": true, "db": "mongodb" }`.

If `MONGODB_URI` is not set, the server temporarily falls back to the local JSON files in `data/` and prints a warning on startup.

## Data
Product image uploads are saved under `public/uploads/`. For cloud deployments, mount a persistent volume for `public/uploads/` or move uploads to object storage.
