# Shoes Shop

Stock, sales, invoices and daily reports for a shoe shop.

- **Backend:** Node.js + Express (`backend/`)
- **Frontend:** React + Vite (`frontend/`)
- **Database:** MySQL 8
 
## First-time setup

1. Install the packages (on backend and frontend):

   ```
   npm i or npm install 
   ```

2. Open `backend/.env` (it is created from `backend/.env.example` the first time you run setup) and fill in your MySQL login:

   ```
   DB_USER=root
   DB_PASSWORD=your-mysql-password
   ```

3. Create the database, tables, roles and the first administrator:

   ```
   npm run setup
   ```

   Setup prints the administrator's email and a generated password **once**. Write it down, sign in, and change it under Settings.
   Setup is safe to run again: it never deletes existing data.

## Running

Development (API on port 4000, website on port 5173, both restart when code changes):

```
npm run dev
```

Then open http://localhost:5173.

Production (one server serves both the API and the website on port 4000):

```
npm run build
npm start
```

## How it works

| Screen | What it does | Permission needed |
| --- | --- | --- |
| Sell | Pick items from available stock, type the price for each, complete the sale | Sell products |
| Stock | See quantities; enter new stock; correct quantities; stock history | View stock / Manage stock |
| Invoices | List of every invoice, with search and dates; open one to print it | View all invoices |
| Reports | What was sold on a day, totals, cost and profit; period summary | View reports |
| Users | Create users and give each one a role | Manage users |
| Roles | Create roles and tick what each role may do | Manage roles |
| Settings | Shop name, currency, notification emails; change your own password | Manage settings (password: everyone) |

Setup creates three roles: **Admin** (everything), **Manager** (stock, sales, invoices, reports) and **Cashier** (can sell and see invoices, cannot enter stock). You can change Manager and Cashier or add your own roles on the Roles screen.

Things worth knowing:

- **Prices are typed in at the moment of sale.** The "cost per pair" entered with stock is only used to calculate profit in reports; cashiers never see it.
- **Stock can never go below zero.** A sale is refused if someone else just sold the last pair.
- **Invoices are never deleted.** A wrong invoice is *canceled*: it stays in the list marked as canceled, its items go back into stock, and it no longer counts in reports.
- **Printing:** open an invoice (`/invoices/<id>`) and click Print.

## Email

Every sale emails the invoice (items, prices, total) to the addresses under Settings > Notification emails, and to the customer if an email was typed in at the sale. The daily report is emailed to the same notification addresses at **23:59** shop time (`SHOP_TIMEZONE` in `backend/.env`, default Africa/Kigali). The server must be running at 23:59; if it was off, the missed report is sent the next time it starts.

To switch email on, fill in the `SMTP_` values in `backend/.env` with the details of your mail provider and restart the server. Until then everything else works and invoices show "Email notification was not sent".
