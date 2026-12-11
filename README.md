# VyapaarVoice AI — Speak • Automate • Grow (Team VoxNova)

**PS 02: Voice-Driven Agentic Workflow Automation for Indian Kirana Shops & Wholesale Receivers**

VyapaarVoice AI lets a kirana shopkeeper speak naturally in **Telugu, English, or Tanglish** (and 13 more Indian languages). Gemini checks real SQLite inventory, drafts an exact-brand purchase request, asks for confirmation, sends the order live to the **Receiver (Godown / Mill)** portal, tracks **Accept → Dispatch (with 4-digit Delivery OTP) → Delivered → Goods Received**, and updates store stock automatically.

---

## Quick Start in VS Code (Copy-Paste Steps)

1. **Install dependencies** (only needed once):
   ```powershell
   npm install
   ```
2. **Configure environment variables**:
   - Copy `.env.example` to `.env` if you don't already have `.env`:
     ```powershell
     Copy-Item .env.example .env
     ```
   - Open `.env` and add your Google Gemini API key (optional — Demo / Fallback Mode works even without a key):
     ```env
     PORT=3001
     JWT_SECRET=vyapaarvoice_change_me_in_production
     GEMINI_API_KEY=your_gemini_api_key_here
     GEMINI_LIVE_MODEL=gemini-2.5-flash-native-audio-preview-12-2025
     GEMINI_REASONING_MODEL=gemini-3.5-flash-lite
     ```
3. **Build & Run**:
   - **Development (API + Vite Hot Reload)**:
     ```powershell
     npm run dev
     ```
     Open: `http://localhost:5173`
   - **Production Build + Single Server**:
     ```powershell
     npm run build
     npm start
     ```
     Open: `http://localhost:3001`

---

## Demo Login Credentials (1-Click Buttons on Login Screen)

| Role | Email | Password | Portal Capabilities |
|---|---|---|---|
| **Shopkeeper** | `shopkeeper@demo.com` | `Demo@123` | Overview, Inventory (All DB SKUs), Sales (Quick Sale Voice + Manual Entry), Orders (+ Goods Received OTP), Suppliers (Discovery & Delivery Receivers), Demand Forecasting (7/14/30d Weighted Model + Prepare Reorder), Reports (Analytics, Khata & GST Bills, Activity & CSV Exports), Native Mobile-Style Settings (+ Sign Out) |
| **Receiver (Godown / Mill)** | `receiver@demo.com` | `Demo@123` | Overview, Incoming Orders (Accept/Reject/Partial/Counter-offer), Dispatch & Delivery (Driver/Vehicle/Slot + 4-digit OTP), My Catalogue & Stock (Bulk Slabs), Shops / Customers, Payments & Invoices, Analytics & Demand Forecast, Delivery History, Settings |

Seeded Receivers / Wholesale Partners: **Sri Traders**, **Lakshmi Rice Mill**, and **Balaji Godown** (additional receiver accounts: `lakshmi.mill@demo.com` and `balaji.godown@demo.com`, password `Demo@123`).

---

## 2-Minute Judge Demo Script (Side-by-Side Logins)

Open **Window A** (Shopkeeper) and **Window B** (Receiver) side by side:

1. **Login**:
   - In **Window A**, click **Try Demo Shopkeeper**. Note the 4 clickable Overview KPI cards (`Total Inventory Items`, `Low-Stock Items`, `Pending Purchase Requests`, `Recently Completed Orders`) and the Weekly Summary bar.
   - In **Window B**, click **Try Demo Receiver** (`Incoming Orders`).
2. **Voice Order (Shopkeeper — Window A)**:
   - Open **Voice Assistant** (or press **Run 1-Click Demo** if mic/internet is constrained).
   - Speak or type: *"Rice stock entha undi? Low unte 20 kg order cheyyi."*
   - Watch the **Agent Activity Timeline** beside the Voice Orb trace `search_catalogue` → `create_purchase_draft`. The agent reads back: *"6 kg left, minimum 10. Sri Traders ki 20 kg rice request ready. Confirm cheyyana?"*
   - Reply: *"Avunu, confirm."* → A simulated **WhatsApp/SMS sent to supplier** card and 30-second Undo toast appear.
3. **Receiver Portal Fulfillment (Window B)**:
   - Without refreshing, **Window B** receives the `Sent` order live via SSE.
   - Click **Accept Order**, then click **Dispatch (+OTP)** — note the generated **4-digit Delivery OTP**, then click **Mark Delivered**.
4. **Goods Received + OTP + Analytics (Window A)**:
   - Go to **Goods Received**, enter the **4-digit Delivery OTP** + accepted quantity, and submit → **Sona Masoori Rice** stock increments automatically in SQLite!
   - Open **Analytics & Sales** to show the 7-day trend, top sellers, supplier spend comparison, and stock-out risk list, plus **EN / తెలుగు / हिन्दी** live UI switching in the sidebar.

---

## Implemented Features Checklist

### Part A — Core & SaaS Platform
- [x] **Separated Routes (`/`, `/login`, `/register`, `/dashboard`)**: Minimal landing page (`/` — `"Your Business. Your Voice. Your Growth."`, visual preview, icon features, footer, no login inputs), dedicated centered `/login` (`Email/Phone`, `Password` show/hide, `Forgot Password`, `Register` link), minimal `/register` with **Shop Setup Onboarding**, and strict unauthenticated `/dashboard` → `/login` redirect
- [x] Role-based Login, Mobile/Email Auth, Show/Hide Password, Remember Me, Forgot Password & Minimal Signup + Onboarding (`Shopkeeper` & `Receiver (Godown / Mill)`) with `bcryptjs` password hashing, HMAC-signed JWT/session tokens, logout returning cleanly to `/login`, and strict backend `401`/`403` isolation
- [x] **Quick Sale Voice & Manual Entry (`prepare_sale` / `confirm_sale` / `get_sales_summary`)**: Multi-item voice commands (e.g. *"5 Parle-G packets and 2 kg sugar sold"*) with explicit confirmation prior to atomic stock deduction, over-stock override guard, and duplicate transaction prevention
- [x] **8-Item Left-Side Navigation (`Overview`, `Inventory`, `Sales`, `Orders`, `Suppliers`, `Demand Forecasting`, `Reports`, `Settings`)** with fixed desktop left sidebar, collapsible left hamburger drawer on mobile (`<= 767px`, zero bottom nav bar), Profile menu, `Sign Out` & Appearance controls cleanly inside Settings
- [x] **15-Language Global UI & Voice System (`Settings → Language`)**: Supports English, Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, Kashmiri, and Konkani across Home, Login, Register, Sidebar, Shopkeeper & Receiver dashboards, categories, order statuses, forms, and settings, persisted across reloads
- [x] **Smart Kirana Features**: `Baby & Family` + `Stationery & Essentials` categories, `MRP` tracking, **Pricing & Profit** estimates capped strictly at `<= MRP`, **Smart Reorder List** with editable quantities & duplicate PO prevention, **Preferred Brand** memory + alternative brand comparison warning, **Best Products to Stock**, and honest **FSSAI (`Unverified` / `Not Applicable`)** & expiry alerts
- [x] **Minimal Voice UI**: Single primary mic start/stop button with listening/thinking/speaking states and typed fallback (removed demo/mute/suggestion chip clutter)
- [x] **4-Method Inventory Business Input (`InventoryPage`)**: 10-field Manual Entry (`Product Name`, `Category`, `Qty`, `Unit`, `Purchase Price`, `Selling Price`, `Min Stock`, `Supplier`, `Product Image`, `Optional Barcode` + duplicate warning), **Voice Entry** (`POST /api/inventory/parse-voice`), **Camera Input** (`POST /api/inventory/analyze-image` without fabricating stock/prices), **Excel / CSV Import** with interactive Column Mapping, & optional rear-camera **Scan Barcode** inside Add Product
- [x] **Dedicated Add Supplier Form (`SuppliersPage`)**: Captures Supplier Name, Contact Person, Phone, Address, Product Supplied, Product Price, MOQ & Delivery Time directly into SQLite (`POST /api/suppliers`)
- [x] **Smart Demand Forecasting (`GET /api/forecasting`, `POST /api/forecasting/prepare-reorder`, `get_demand_forecast`)**: 7/14/30-day weighted sales velocity predictions (60% recent 7d + 40% 30d) vs safety stock & incoming orders, explicit `"Not enough sales data to generate a reliable forecast."` handling when no sales exist, Telugu/Tanglish AI explanations, & Prepare Reorder drafts requiring explicit owner confirmation
- [x] **Native Mobile-App Settings (`SettingsPage`)**: iOS/Android grouped sections (`ACCOUNT`, `PREFERENCES`, `BUSINESS SETTINGS`, `SUPPORT`, bottom `Sign Out`) with mobile full-screen subpage navigation (`← Back`) and desktop master-detail layout, plus live Light/Dark/System theme & password change (`POST /api/auth/change-password`)
- [x] Find Suppliers Discovery & Comparison (unit price, availability, delivery time, MOQ, WhatsApp/Call shortcuts, preferred supplier assignment)
- [x] Full 9-section Receiver / Godown Portal (Accept/Reject/Partial Accept/Counter-offer, Driver/Vehicle/Slot + 4-digit OTP Dispatch, Catalogue & Bulk Slabs, Ordering Shops, Payments Ledger & Printable Invoice, Analytics & Demand Forecast)
- [x] Full order lifecycle (`Draft → Awaiting Confirmation → Sent → Accepted → Dispatched → Delivered → Received`) with real-time SSE sync, duplicate-retry GRN guard, & OTP redaction in audit logs
- [x] Clickable Overview KPI cards with loading shimmer skeletons, time-of-day greeting, Smart Stock Insights & Quick Actions
- [x] Soft Liquid Glass UI (`Light` / `Dark` / `System Default`), floating animated `VoiceOrb`, responsive `360px` mobile bottom nav / `768px` collapsible tablet icon sidebar / `1280px+` fixed sidebar, installable PWA (`manifest.webmanifest`, `sw.js`)
- [x] Gemini Live API + `@google/genai` tools (`check_inventory`, `update_inventory`, `record_sale`, `predict_stock`, `find_suppliers`, `draft_purchase`, `confirm_order`, `get_order_status`, `set_theme`) + Web Speech / Demo Fallback Mode (`Live AI / Demo Mode`)
- [x] Local SQLite persistence (`data/vyapaarvoice.db`) seeded with ~212 kirana SKUs, Rice `6 kg / min 10 kg`, 4 low-stock items, and 3 godowns (`Sri Traders`, `Lakshmi Rice Mill`, `Balaji Godown`)

### Part B — Tier 1 Extras
- [x] **Agent Activity** live timeline beside Voice Orb
- [x] **1-Click "Run 1-Click Demo"** button with step-by-step subtitles
- [x] **Voice Sales Entry (`record_sale`)** + Sales History
- [x] **Smart 30-day Reorder Suggestions** (`sold_last_30_days` × lead time)
- [x] **Supplier Comparison** (`cheapest` vs `fastest` godown rate & hours)
- [x] **Voice Edit & Cancel** + 30-second Undo toast after confirmation
- [x] **4-Digit Delivery OTP** generated on Dispatch and verified in Goods Received
- [x] **Notifications Bell** with role-scoped alerts and unread badge
- [x] **Analytics Page** with interactive charts (7-day trend, top sellers, spend by supplier, stock-out risk)
- [x] **Global 15-Language UI & Voice Switcher** (`Settings → Language`) + multilingual voice responses

### Part C — Tier 2 Extras
- [x] **Khata / Udhar Ledger** (`record_khata`) + pending dues & payment reminder card
- [x] **Voice GST Invoice Generator (`generate_invoice`)** with printable / PDF view (`window.print()`)
- [x] **CSV Exports** (Inventory, Orders, Activity Log) + Printable Purchase Order
- [x] **Batch & Expiry Tracking** with `Sell First` flag on expiring stock
- [x] **Weekly Summary Card** (`get_weekly_summary`) spoken & displayed on Overview
- [x] **Offline PWA Support** caching app shell & queuing offline mutations for automatic sync on reconnect

---

## Assumptions Made
1. External WhatsApp/SMS notifications to suppliers are **simulated** locally (clearly labeled in the UI and activity log) to keep the platform 100% free and local without paid telephony APIs.
2. Authentication uses Node's built-in `crypto.scryptSync` + HMAC-SHA256 session tokens stored in SQLite (`sessions` table) rather than external auth providers.
3. Charts on the Analytics page are built natively with responsive React + CSS/SVG bars so there are zero extra runtime chart-library bundle failures and full Light/Dark theme support.
4. No real payment gateway or GSTN tax filing is connected; GST bills and Khata reminders are store management tools.
