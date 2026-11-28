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

## Payment gateway
The project includes a payment endpoint placeholder for Razorpay. For live payments, create the shop owner's Razorpay merchant account and configure server-side credentials. Never put the Razorpay secret key in frontend JavaScript.

## Data
Demo products and orders are stored in JSON files under `data/`. A production deployment should use a database and stronger authentication.
