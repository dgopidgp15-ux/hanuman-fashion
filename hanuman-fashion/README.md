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

## Database & Permanent Storage (MongoDB)
The server requires MongoDB via `db.js` and the official `mongodb` driver (it refuses to start without `MONGODB_URI`, so data is never silently written to temporary JSON files).

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB Atlas (or local MongoDB) connection string.
3. Optional: set `MONGODB_DB` (defaults to the database name in your URI, or `hanuman_fashion`).
4. Run `npm start`.

- `products`, `orders`, `admins`, `sessions` (7-day TTL), and uploaded product images (`uploads`, max 5 MB each, served at `/uploads/:filename`) are all stored permanently in MongoDB Atlas.
- On startup, empty collections are seeded once, and any existing product images in `public/uploads/` are migrated into MongoDB automatically.
- Check `http://localhost:3000/api/health` to confirm `{ "ok": true, "db": "mongodb" }`.
