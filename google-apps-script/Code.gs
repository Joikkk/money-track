/**
 * Money Track — Supabase -> Google Sheets Auto-Sync Webhook v2 (Google Apps Script)
 *
 * Setup / Update:
 * 1. Buka Google Sheets target -> Extensions -> Apps Script.
 * 2. Ganti seluruh isi Code.gs dengan kode ini, lalu Save.
 * 3. Pastikan Script Property `WEBHOOK_SECRET` sudah disetel di Project Settings.
 * 4. Klik Deploy -> Manage deployments -> Edit (ikon pensil) -> Version: New version -> Deploy
 *    (URL Web App tetap sama jika pakai Manage deployments -> New version).
 */

const SPREADSHEET_ID = '1KIHp966nJiJRlaGeiCGK8Qy9wP3QSMsEwFWhicbs7mM';
const SHEET_TRANSAKSI = 'Transaksi';
const SHEET_BUDGET = 'Budget';
const SHEET_DOMPET = 'Dompet';

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Server busy (lock timeout)' });
  }

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    const expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    if (!expectedSecret || payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const action = payload.action;

    switch (action) {
      case 'upsert_transaction': {
        const list = Array.isArray(payload.transactions)
          ? payload.transactions
          : payload.transaction
            ? [payload.transaction]
            : [];
        const count = upsertTransactions(ss, list);
        if (Array.isArray(payload.wallets) && payload.wallets.length > 0) {
          upsertWallets(ss, payload.wallets);
        }
        return jsonResponse({ ok: true, action: action, count: count });
      }

      case 'delete_transaction': {
        const deleted = deleteTransactionById(ss, payload.id);
        if (Array.isArray(payload.wallets) && payload.wallets.length > 0) {
          upsertWallets(ss, payload.wallets);
        }
        return jsonResponse({ ok: true, action: action, deleted: deleted });
      }

      case 'upsert_budget': {
        const list = Array.isArray(payload.budgets)
          ? payload.budgets
          : payload.budget
            ? [payload.budget]
            : [];
        const count = upsertBudgets(ss, list);
        return jsonResponse({ ok: true, action: action, count: count });
      }

      case 'delete_budget': {
        const deleted = deleteBudgetById(ss, payload.budget_id || payload.id);
        return jsonResponse({ ok: true, action: action, deleted: deleted });
      }

      case 'upsert_wallet': {
        const list = Array.isArray(payload.wallets)
          ? payload.wallets
          : payload.wallet
            ? [payload.wallet]
            : [];
        const count = upsertWallets(ss, list);
        return jsonResponse({ ok: true, action: action, count: count });
      }

      case 'delete_wallet': {
        const deleted = deleteWalletById(ss, payload.wallet_id || payload.id);
        return jsonResponse({ ok: true, action: action, deleted: deleted });
      }

      case 'full_sync': {
        const txCount = replaceAllTransactions(ss, payload.transactions || []);
        const budgetCount = replaceAllBudgets(ss, payload.budgets || []);
        const walletCount = replaceAllWallets(ss, payload.wallets || []);
        return jsonResponse({
          ok: true,
          action: action,
          transactions: txCount,
          budgets: budgetCount,
          wallets: walletCount,
        });
      }

      default:
        return jsonResponse({ ok: false, error: 'Unknown action: ' + String(action) });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'money-track-sheets-sync', version: 2 });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// =========================================================
// Helpers: Transaksi (A1:L1)
// id, tx_date, type, category, description, amount, payment_method,
// is_reimbursed, raw_input, created_at, source_wallet, destination_wallet
// =========================================================

function formatTxRow(tx) {
  return [
    String(tx.id || ''),
    formatIsoDate(tx.tx_date),
    String(tx.type || 'expense'),
    String(tx.category || ''),
    String(tx.description || ''),
    Math.round(Number(tx.amount) || 0),
    String(tx.payment_method || ''),
    Boolean(tx.is_reimbursed),
    String(tx.raw_input || ''),
    String(tx.created_at || ''),
    String(tx.source_wallet || ''),
    String(tx.destination_wallet || ''),
  ];
}

function upsertTransactions(ss, items) {
  if (!items || items.length === 0) return 0;
  const sheet = ss.getSheetByName(SHEET_TRANSAKSI);
  if (!sheet) throw new Error('Sheet "' + SHEET_TRANSAKSI + '" tidak ditemukan');

  const idMap = buildIdRowMap(sheet);
  let count = 0;

  for (let i = 0; i < items.length; i++) {
    const tx = items[i];
    if (!tx || !tx.id) continue;

    const id = String(tx.id);
    const rowValues = formatTxRow(tx);
    const existingRow = idMap[id];

    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, 12).setValues([rowValues]);
      sheet.getRange(existingRow, 2).setNumberFormat('@');
      sheet.getRange(existingRow, 6).setNumberFormat('#,##0');
    } else {
      const nextRow = findFirstEmptyRowInColA(sheet);
      sheet.getRange(nextRow, 1, 1, 12).setValues([rowValues]);
      sheet.getRange(nextRow, 2).setNumberFormat('@');
      sheet.getRange(nextRow, 6).setNumberFormat('#,##0');
      idMap[id] = nextRow;
    }
    count++;
  }

  return count;
}

function deleteTransactionById(ss, id) {
  if (!id) return false;
  const sheet = ss.getSheetByName(SHEET_TRANSAKSI);
  if (!sheet) throw new Error('Sheet "' + SHEET_TRANSAKSI + '" tidak ditemukan');

  const idMap = buildIdRowMap(sheet);
  const row = idMap[String(id)];
  if (!row) return false;

  sheet.deleteRow(row);
  return true;
}

function replaceAllTransactions(ss, items) {
  const sheet = ss.getSheetByName(SHEET_TRANSAKSI);
  if (!sheet) throw new Error('Sheet "' + SHEET_TRANSAKSI + '" tidak ditemukan');

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 12).clearContent();
  }

  if (!items || items.length === 0) return 0;
  const rows = items.filter((tx) => tx && tx.id).map(formatTxRow);
  if (rows.length === 0) return 0;

  sheet.getRange(2, 1, rows.length, 12).setValues(rows);
  sheet.getRange(2, 2, rows.length, 1).setNumberFormat('@');
  sheet.getRange(2, 6, rows.length, 1).setNumberFormat('#,##0');
  return rows.length;
}

// =========================================================
// Helpers: Budget (A1:H1 — ONLY write A:E, preserve formulas in F:H)
// budget_id, name, period_month, categories, amount_limit
// =========================================================

function formatBudgetRowAE(b) {
  const categoriesText = Array.isArray(b.categories)
    ? b.categories.join(', ')
    : String(b.categories || '');

  return [
    String(b.budget_id || b.id || ''),
    String(b.name || ''),
    formatIsoDate(b.period_month),
    categoriesText,
    Math.round(Number(b.amount_limit) || 0),
  ];
}

function upsertBudgets(ss, items) {
  if (!items || items.length === 0) return 0;
  const sheet = ss.getSheetByName(SHEET_BUDGET);
  if (!sheet) throw new Error('Sheet "' + SHEET_BUDGET + '" tidak ditemukan');

  const idMap = buildIdRowMap(sheet);
  let count = 0;

  for (let i = 0; i < items.length; i++) {
    const b = items[i];
    const id = String((b && (b.budget_id || b.id)) || '');
    if (!id) continue;

    const rowValues = formatBudgetRowAE(b);
    const targetRow = idMap[id] || findFirstEmptyRowInColA(sheet);

    // HANYA tulis kolom A:E agar formula di F:H (actual_spend, remaining, status) tidak tertimpa
    sheet.getRange(targetRow, 1, 1, 5).setValues([rowValues]);
    sheet.getRange(targetRow, 3).setNumberFormat('@');
    sheet.getRange(targetRow, 5).setNumberFormat('#,##0');
    idMap[id] = targetRow;
    count++;
  }

  return count;
}

function deleteBudgetById(ss, budgetId) {
  if (!budgetId) return false;
  const sheet = ss.getSheetByName(SHEET_BUDGET);
  if (!sheet) throw new Error('Sheet "' + SHEET_BUDGET + '" tidak ditemukan');

  const idMap = buildIdRowMap(sheet);
  const row = idMap[String(budgetId)];
  if (!row) return false;

  // Kosongkan HANYA kolom A:E agar formula di F:H tetap utuh
  sheet.getRange(row, 1, 1, 5).clearContent();
  return true;
}

function replaceAllBudgets(ss, items) {
  const sheet = ss.getSheetByName(SHEET_BUDGET);
  if (!sheet) throw new Error('Sheet "' + SHEET_BUDGET + '" tidak ditemukan');

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    // Kosongkan HANYA kolom A:E agar formula di F:H tetap utuh
    sheet.getRange(2, 1, lastRow - 1, 5).clearContent();
  }

  if (!items || items.length === 0) return 0;
  const rows = items
    .filter((b) => b && (b.budget_id || b.id))
    .map(formatBudgetRowAE);
  if (rows.length === 0) return 0;

  sheet.getRange(2, 1, rows.length, 5).setValues(rows);
  sheet.getRange(2, 3, rows.length, 1).setNumberFormat('@');
  sheet.getRange(2, 5, rows.length, 1).setNumberFormat('#,##0');
  return rows.length;
}

// =========================================================
// Helpers: Dompet (A1:F1)
// wallet_id, name, type, balance, color, updated_at
// =========================================================

function getOrCreateDompetSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_DOMPET);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_DOMPET);
    sheet.getRange(1, 1, 1, 6).setValues([
      ['wallet_id', 'name', 'type', 'balance', 'color', 'updated_at'],
    ]);
  }
  return sheet;
}

function formatWalletRow(w) {
  return [
    String(w.wallet_id || w.id || ''),
    String(w.name || ''),
    String(w.type || 'bank'),
    Math.round(Number(w.balance) || 0),
    String(w.color || '#0F172A'),
    String(w.updated_at || new Date().toISOString()),
  ];
}

function upsertWallets(ss, items) {
  if (!items || items.length === 0) return 0;
  const sheet = getOrCreateDompetSheet(ss);
  const idMap = buildIdRowMap(sheet);
  let count = 0;

  for (let i = 0; i < items.length; i++) {
    const w = items[i];
    const id = String((w && (w.wallet_id || w.id)) || '');
    if (!id) continue;

    const rowValues = formatWalletRow(w);
    const targetRow = idMap[id] || findFirstEmptyRowInColA(sheet);

    sheet.getRange(targetRow, 1, 1, 6).setValues([rowValues]);
    sheet.getRange(targetRow, 4).setNumberFormat('#,##0');
    idMap[id] = targetRow;
    count++;
  }

  return count;
}

function deleteWalletById(ss, walletId) {
  if (!walletId) return false;
  const sheet = ss.getSheetByName(SHEET_DOMPET);
  if (!sheet) return false;

  const idMap = buildIdRowMap(sheet);
  const row = idMap[String(walletId)];
  if (!row) return false;

  sheet.deleteRow(row);
  return true;
}

function replaceAllWallets(ss, items) {
  const sheet = getOrCreateDompetSheet(ss);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 6).clearContent();
  }

  if (!items || items.length === 0) return 0;
  const rows = items
    .filter((w) => w && (w.wallet_id || w.id))
    .map(formatWalletRow);
  if (rows.length === 0) return 0;

  sheet.getRange(2, 1, rows.length, 6).setValues(rows);
  sheet.getRange(2, 4, rows.length, 1).setNumberFormat('#,##0');
  return rows.length;
}

// =========================================================
// Shared Utilities
// =========================================================

function buildIdRowMap(sheet) {
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow < 2) return map;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    const val = String(ids[i][0] || '').trim();
    if (val) map[val] = i + 2;
  }
  return map;
}

function findFirstEmptyRowInColA(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 2;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (!String(ids[i][0] || '').trim()) {
      return i + 2;
    }
  }
  return lastRow + 1;
}

function formatIsoDate(val) {
  if (!val) return '';
  return String(val).slice(0, 10);
}
