# Pratik Photo Studio (Node.js + PostgreSQL)

## Run on your computer
1. Install Node 18+ and PostgreSQL, then create a database: `createdb studio`
2. `npm install`
3. `PGSSL=off DATABASE_URL=postgres://localhost/studio ADMIN_PASSWORD=choose-a-password npm start`
4. Open http://localhost:3000

## Put it online so it works on your phone (Render example)
1. Upload this folder to a GitHub repository.
2. On render.com create a PostgreSQL database, then a Web Service from the repo.
   Build command: `npm install`  Start command: `npm start`
3. Environment variables: `DATABASE_URL` (the database's Internal URL), `ADMIN_PASSWORD`, `SECRET` (any long random text).
4. Photos are saved on the server disk. Add a persistent disk (for example mounted at /data) and set `UPLOAD_DIR=/data`, or photos are lost when the server restarts.
5. Open your Render address on the phone, log in, then use Share > Add to Home Screen.

## How it works
- Settings tab shows the customer QR code. It opens /join on the customer's phone and saves a customer and a booking.
- Photo Delivery tab: upload edited photos, then tap WhatsApp to send the private gallery link (/g/...) to the customer.
