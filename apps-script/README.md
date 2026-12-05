# Supply Tally — Google Apps Script Setup

This folder contains [`Code.gs`](./Code.gs), the lightweight Google Apps Script backend that powers two-way sync between the Supply Tally PWA and your Google Sheet.

## One-Time Deployment Steps

1. Open your Google Sheet (**Copy of Inventory Sheet Museum**).
2. In the top menu, click **Extensions → Apps Script**.
3. Delete any starter `myFunction()` code in `Code.gs` and paste the entire contents of [`apps-script/Code.gs`](./Code.gs).
4. *(Optional)* To require a shared passphrase, set `SECRET_KEY: 'your-passphrase'` inside `CONFIG` at the top of `Code.gs`.
5. Click **Save** (floppy disk icon or `Ctrl+S`).
6. *(Optional quick check)* Select **`testReadInventory`** in the function dropdown and click **Run** → approve the Google permission prompt (**Advanced → Go to ... (unsafe)** if shown for your own script) → confirm the Execution Log prints `Source sheet: 11/29 Inventory (40 items)`.
7. Click **Deploy → New deployment**:
   - Click the gear icon next to **Select type** and choose **Web app**.
   - **Description:** `Supply Tally v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Click **Deploy**.
8. Copy the **Web app URL** (it ends in `/exec`).

## Updating Later

If you ever edit `Code.gs`, click **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy**. That keeps the exact same Web App URL so nobody's saved link changes.
