import { getTodayWib, isValidDateParts, shiftDate } from './date';
import type {
  Category,
  CategoryKeyword,
  ParsedItem,
  ParseResult,
  PaymentMethod,
  TransactionType,
  Wallet,
} from './types';

const EWALLET_PATTERN =
  /\b(?:gopay|ovo|dana|shopeepay|spay|linkaja|e-?wallet)\b/i;

const PINDAH_DANA_DIRECT_PATTERN =
  /\b(?:tarik\s+tunai|tarik\s+cash|pindah\s+dana|pindah\s+uang|pindah\s+saldo)\b/i;

const TOPUP_PATTERN = /\b(?:top\s*up|topup|isi\s+saldo)\b/i;

const INCOME_LEADING_PATTERN =
  /^(?:\+\s*|(?:masuk|terima|gaji|bonus|thr|refund)\b)/i;

const TALANGIN_WORD = '(?:ditalangin|talangin|talang|split)';

const PAYMENT_METHOD_RULES: Array<{ method: PaymentMethod; pattern: RegExp }> = [
  { method: 'QRIS', pattern: /\bqris\b/i },
  { method: 'Cash', pattern: /\b(?:cash|tunai)\b/i },
  {
    method: 'Transfer',
    pattern: /\b(?:transfer|tf|bca|mandiri|bni|bri|seabank|jago|blu)\b/i,
  },
  {
    method: 'E-Wallet',
    pattern: /\b(?:e-?wallet|gopay|ovo|dana|shopeepay|spay|linkaja)\b/i,
  },
  {
    method: 'Kartu',
    pattern: /\b(?:kartu|debit|kredit|cc|visa|mastercard)\b/i,
  },
];

// Matches optional "rp", digits with optional thousand/decimal separators, and optional unit suffix
const AMOUNT_REGEX =
  /(?:^|(?<=[\s+]))(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(ribu|rb|k|juta|jt|m)?(?=$|[\s,;)!?.])/gi;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeWhitespace(str: string): string {
  return str.replace(/\s+/g, ' ').trim();
}

/**
 * Splits raw input into individual segments by newline and by commas
 * that are NOT sandwiched between digits (preserves 50,000 and 1,5jt).
 */
export function splitMultiItems(rawInput: string): string[] {
  const lines = rawInput.split(/\r?\n/);
  const segments: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/(?<!\d),|,(?!\d)/);
    for (const part of parts) {
      const clean = part.trim();
      if (clean) segments.push(clean);
    }
  }

  return segments;
}

/**
 * Extracts relative or explicit date from text, returning the resolved YYYY-MM-DD
 * and the text with the date phrase removed.
 */
function extractDate(
  text: string,
  fallbackDate: string,
  todayWib: string
): { txDate: string; found: boolean; rest: string } {
  // 1. "kemarin lusa" (must come before "kemarin")
  const kemarinLusa = /\bkemarin\s+lusa\b/i;
  if (kemarinLusa.test(text)) {
    return {
      txDate: shiftDate(todayWib, -2),
      found: true,
      rest: normalizeWhitespace(text.replace(kemarinLusa, ' ')),
    };
  }

  // 2. "N hari lalu" / "N hari yang lalu"
  const daysAgo = /\b(\d+)\s+hari\s+(?:yang\s+)?lalu\b/i;
  const daysAgoMatch = text.match(daysAgo);
  if (daysAgoMatch) {
    const n = Number(daysAgoMatch[1]);
    return {
      txDate: shiftDate(todayWib, -n),
      found: true,
      rest: normalizeWhitespace(text.replace(daysAgo, ' ')),
    };
  }

  // 3. "kemarin" / "kmrn"
  const kemarin = /\b(?:kemarin|kmrn)\b/i;
  if (kemarin.test(text)) {
    return {
      txDate: shiftDate(todayWib, -1),
      found: true,
      rest: normalizeWhitespace(text.replace(kemarin, ' ')),
    };
  }

  // 4. "hari ini" / "today"
  const todayRe = /\b(?:hari\s+ini|today)\b/i;
  if (todayRe.test(text)) {
    return {
      txDate: todayWib,
      found: true,
      rest: normalizeWhitespace(text.replace(todayRe, ' ')),
    };
  }

  // 5. Explicit DD/MM/YYYY or DD/MM
  const explicitRe = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/;
  const explicitMatch = text.match(explicitRe);
  if (explicitMatch) {
    const day = Number(explicitMatch[1]);
    const month = Number(explicitMatch[2]);
    const year = explicitMatch[3] ? Number(explicitMatch[3]) : Number(todayWib.slice(0, 4));
    if (isValidDateParts(year, month, day)) {
      const mm = String(month).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      return {
        txDate: `${year}-${mm}-${dd}`,
        found: true,
        rest: normalizeWhitespace(text.replace(explicitRe, ' ')),
      };
    }
  }

  return { txDate: fallbackDate, found: false, rest: text };
}

/**
 * Converts a matched numeric string + optional unit suffix into integer Rupiah.
 */
export function parseAmountToken(numRaw: string, suffixRaw?: string): number | null {
  const suffix = (suffixRaw ?? '').toLowerCase();
  let multiplier = 1;
  if (suffix === 'k' || suffix === 'rb' || suffix === 'ribu') {
    multiplier = 1_000;
  } else if (suffix === 'jt' || suffix === 'juta') {
    multiplier = 1_000_000;
  } else if (suffix === 'm') {
    multiplier = 1_000_000_000;
  }

  let normalized: number;
  const isThousandGrouped = /^\d{1,3}([.,]\d{3})+$/.test(numRaw);

  if (multiplier === 1) {
    if (isThousandGrouped) {
      normalized = Number(numRaw.replace(/[.,]/g, ''));
    } else {
      normalized = Number(numRaw.replace(',', '.'));
    }
  } else {
    // With multiplier suffix (e.g. 1.5jt, 25,5rb, 1,5m)
    if (isThousandGrouped && numRaw.split(/[.,]/).length > 2) {
      normalized = Number(numRaw.replace(/[.,]/g, ''));
    } else {
      normalized = Number(numRaw.replace(',', '.'));
    }
  }

  if (!Number.isFinite(normalized) || normalized <= 0) return null;
  const result = Math.round(normalized * multiplier);
  return result > 0 ? result : null;
}

interface AmountMatch {
  fullMatch: string;
  value: number;
  start: number;
  end: number;
  hasExplicitUnit: boolean;
}

function findAmountMatches(text: string): AmountMatch[] {
  const matches: AmountMatch[] = [];
  const regex = new RegExp(AMOUNT_REGEX.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const numRaw = m[1];
    const suffixRaw = m[2];
    const value = parseAmountToken(numRaw, suffixRaw);
    if (value !== null) {
      const hasExplicitUnit = Boolean(suffixRaw) || /^rp/i.test(m[0].trim());
      matches.push({
        fullMatch: m[0],
        value,
        start: m.index,
        end: m.index + m[0].length,
        hasExplicitUnit,
      });
    }
  }
  return matches;
}

function removeSpan(text: string, start: number, end: number): string {
  return normalizeWhitespace(`${text.slice(0, start)} ${text.slice(end)}`);
}

function extractSingleAmount(text: string): { amount: number | null; rest: string } {
  const matches = findAmountMatches(text);
  if (matches.length === 0) return { amount: null, rest: text };

  // Prefer match with explicit unit (rp/k/rb/jt/m), then last match >= 1000, else last match
  const explicit = matches.filter((m) => m.hasExplicitUnit);
  const chosen =
    explicit.length > 0
      ? explicit[explicit.length - 1]
      : matches.findLast((m) => m.value >= 1000) ?? matches[matches.length - 1];

  return {
    amount: chosen.value,
    rest: removeSpan(text, chosen.start, chosen.end),
  };
}

function extractPaymentMethod(text: string): {
  paymentMethod: PaymentMethod | null;
  rest: string;
} {
  for (const rule of PAYMENT_METHOD_RULES) {
    if (rule.pattern.test(text)) {
      return {
        paymentMethod: rule.method,
        rest: normalizeWhitespace(text.replace(rule.pattern, ' ')),
      };
    }
  }
  return { paymentMethod: null, rest: text };
}

function isPindahDana(text: string): boolean {
  if (PINDAH_DANA_DIRECT_PATTERN.test(text)) return true;
  if (TOPUP_PATTERN.test(text) && EWALLET_PATTERN.test(text)) return true;
  return false;
}

function matchCategory(
  description: string,
  type: TransactionType,
  categories: Category[],
  keywords: CategoryKeyword[]
): {
  categoryId: string | null;
  categoryName: string | null;
  isCategoryUnknown: boolean;
  matchedKeyword: string | null;
} {
  if (type === 'pindah_dana') {
    return {
      categoryId: null,
      categoryName: null,
      isCategoryUnknown: false,
      matchedKeyword: null,
    };
  }

  const activeCategories = categories.filter((c) => !c.archived_at);
  const catById = new Map(activeCategories.map((c) => [c.id, c]));
  const normalizedDesc = normalizeWhitespace(description).toLowerCase();

  interface Candidate {
    category: Category;
    keyword: string;
    priority: number;
    index: number;
  }

  const candidates: Candidate[] = [];

  for (const kw of keywords) {
    const cat = catById.get(kw.category_id);
    if (!cat) continue;
    const cleanKw = kw.keyword.trim().toLowerCase();
    if (!cleanKw) continue;
    const re = new RegExp(`\\b${escapeRegExp(cleanKw)}\\b`, 'i');
    const match = re.exec(normalizedDesc);
    if (match) {
      candidates.push({
        category: cat,
        keyword: cleanKw,
        priority: kw.priority ?? 0,
        index: match.index,
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      if (b.keyword.length !== a.keyword.length) return b.keyword.length - a.keyword.length;
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.index !== b.index) return a.index - b.index;
      return a.category.name.localeCompare(b.category.name);
    });
    const best = candidates[0];
    return {
      categoryId: best.category.id,
      categoryName: best.category.name,
      isCategoryUnknown: false,
      matchedKeyword: best.keyword,
    };
  }

  // Fallback for income -> Pemasukan if present, else Tanpa Kategori
  if (type === 'income') {
    const pemasukan = activeCategories.find(
      (c) => c.name.toLowerCase() === 'pemasukan'
    );
    if (pemasukan) {
      return {
        categoryId: pemasukan.id,
        categoryName: pemasukan.name,
        isCategoryUnknown: false,
        matchedKeyword: null,
      };
    }
  }

  // Unknown category -> default to "Tanpa Kategori" (fallback), mark unknown so Preview Card appears
  const fallback =
    activeCategories.find((c) => c.name.toLowerCase() === 'tanpa kategori') ??
    activeCategories.find((c) => c.name.toLowerCase() === 'lainnya') ??
    activeCategories.find((c) => c.is_default) ??
    activeCategories[0] ??
    null;

  return {
    categoryId: fallback?.id ?? null,
    categoryName: fallback?.name ?? null,
    isCategoryUnknown: true,
    matchedKeyword: null,
  };
}

function cleanDescription(text: string, fallback: string): string {
  const cleaned = normalizeWhitespace(
    text.replace(/^[-:;,.\s]+|[-:;,.\s]+$/g, '')
  );
  return cleaned || normalizeWhitespace(fallback);
}

const GENERIC_WALLET_WORDS = new Set([
  'bank',
  'dompet',
  'kartu',
  'rekening',
  'rek',
  'saldo',
  'akun',
  'wallet',
  'e-wallet',
  'ewallet',
]);

interface WalletMatch {
  wallet: Wallet;
  alias: string;
  index: number;
}

function buildWalletAliases(wallet: Wallet): string[] {
  const aliases = new Set<string>();
  const cleanName = normalizeWhitespace(wallet.name).toLowerCase();
  if (cleanName) aliases.add(cleanName);

  const tokens = cleanName.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    for (const token of tokens) {
      if (token.length >= 3 && !GENERIC_WALLET_WORDS.has(token)) {
        aliases.add(token);
      }
    }
  }

  if (wallet.type === 'cash') {
    aliases.add('cash');
    aliases.add('tunai');
  }
  if (cleanName.includes('shopeepay')) aliases.add('spay');
  if (cleanName.includes('seabank')) aliases.add('sea');

  return Array.from(aliases);
}

function findWalletMatches(text: string, wallets: Wallet[]): WalletMatch[] {
  const activeWallets = wallets.filter((w) => !w.archived_at);
  if (activeWallets.length === 0) return [];

  const lower = text.toLowerCase();
  const candidates: Array<WalletMatch & { length: number }> = [];

  for (const wallet of activeWallets) {
    const aliases = buildWalletAliases(wallet);
    for (const alias of aliases) {
      const re = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
      const m = re.exec(lower);
      if (m) {
        candidates.push({
          wallet,
          alias,
          index: m.index,
          length: alias.length,
        });
      }
    }
  }

  // Prefer longest alias match per wallet, then sort by position in text
  const bestByWallet = new Map<string, WalletMatch & { length: number }>();
  for (const cand of candidates) {
    const prev = bestByWallet.get(cand.wallet.id);
    if (!prev || cand.length > prev.length) {
      bestByWallet.set(cand.wallet.id, cand);
    }
  }

  return Array.from(bestByWallet.values()).sort((a, b) => {
    if (a.index !== b.index) return a.index - b.index;
    return b.length - a.length;
  });
}

function stripWalletAlias(text: string, alias: string | null): string {
  if (!alias) return text;
  const withWallet = new RegExp(
    `(?:\\b(?:pakai|pake|via|dengan|dgn|dari)\\s+)?\\b${escapeRegExp(alias)}\\b`,
    'i'
  );
  let next = normalizeWhitespace(text.replace(withWallet, ' '));
  // If extractPaymentMethod already removed the wallet word (e.g. "GoPay"), strip the dangling preposition
  next = normalizeWhitespace(
    next.replace(/\b(?:pakai|pake|via|dengan|dgn|dari)\s*$/i, ' ')
  );
  return next;
}

function extractPrimaryWallet(
  prePmText: string,
  postPmText: string,
  wallets: Wallet[]
): { walletId: string | null; walletName: string | null; rest: string } {
  const matches = findWalletMatches(prePmText, wallets);
  if (matches.length === 0) {
    return { walletId: null, walletName: null, rest: postPmText };
  }
  // Pick longest alias match (most specific)
  const best = [...matches].sort((a, b) => b.alias.length - a.alias.length)[0];
  return {
    walletId: best.wallet.id,
    walletName: best.wallet.name,
    rest: stripWalletAlias(postPmText, best.alias),
  };
}

function extractTransferWallets(
  text: string,
  wallets: Wallet[]
): {
  walletId: string | null;
  walletName: string | null;
  destinationWalletId: string | null;
  destinationWalletName: string | null;
} {
  const activeWallets = wallets.filter((w) => !w.archived_at);
  const matches = findWalletMatches(text, activeWallets);

  // Tarik tunai / tarik cash -> destination is Cash wallet, source is other matched wallet
  if (/\b(?:tarik\s+tunai|tarik\s+cash)\b/i.test(text)) {
    const cashWallet = activeWallets.find((w) => w.type === 'cash') ?? null;
    const sourceMatch = matches.find((m) => m.wallet.id !== cashWallet?.id) ?? null;
    return {
      walletId: sourceMatch?.wallet.id ?? null,
      walletName: sourceMatch?.wallet.name ?? null,
      destinationWalletId: cashWallet?.id ?? null,
      destinationWalletName: cashWallet?.name ?? null,
    };
  }

  // Top up / isi saldo -> e-wallet (or first wallet after topup) is destination, other is source
  if (TOPUP_PATTERN.test(text)) {
    const destMatch =
      matches.find((m) => m.wallet.type === 'e-wallet') ?? matches[0] ?? null;
    const sourceMatch =
      matches.find((m) => m.wallet.id !== destMatch?.wallet.id) ?? null;
    return {
      walletId: sourceMatch?.wallet.id ?? null,
      walletName: sourceMatch?.wallet.name ?? null,
      destinationWalletId: destMatch?.wallet.id ?? null,
      destinationWalletName: destMatch?.wallet.name ?? null,
    };
  }

  if (matches.length >= 2) {
    return {
      walletId: matches[0].wallet.id,
      walletName: matches[0].wallet.name,
      destinationWalletId: matches[1].wallet.id,
      destinationWalletName: matches[1].wallet.name,
    };
  }

  if (matches.length === 1) {
    return {
      walletId: matches[0].wallet.id,
      walletName: matches[0].wallet.name,
      destinationWalletId: null,
      destinationWalletName: null,
    };
  }

  return {
    walletId: null,
    walletName: null,
    destinationWalletId: null,
    destinationWalletName: null,
  };
}

/**
 * Deterministic chat input parser per PRD v3.2 Section 4 + Wallet detection.
 */
export function parseChatInput(
  rawInput: string,
  categories: Category[],
  keywords: CategoryKeyword[],
  todayWib: string = getTodayWib(),
  wallets: Wallet[] = []
): ParseResult {
  const segments = splitMultiItems(rawInput);
  if (segments.length === 0) {
    return { items: [], canAutoSave: false };
  }

  const items: ParsedItem[] = [];
  let messageDate = todayWib;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const dateResult = extractDate(seg, messageDate, todayWib);
    // Date written at the first segment propagates to subsequent items unless overridden
    if (i === 0 && dateResult.found) {
      messageDate = dateResult.txDate;
    }
    const txDate = dateResult.txDate;
    let working = dateResult.rest;

    // 1. Pindah Dana (checked FIRST; skips payment_method & category)
    if (isPindahDana(working)) {
      const transferWallets = extractTransferWallets(working, wallets);
      const { amount, rest } = extractSingleAmount(working);
      const description = cleanDescription(rest, working);
      items.push({
        tempId: generateId(),
        type: 'pindah_dana',
        amount,
        description,
        rawInput: seg,
        paymentMethod: null,
        ...transferWallets,
        txDate,
        categoryId: null,
        categoryName: null,
        isCategoryUnknown: false,
        matchedKeyword: null,
        splitGroupId: null,
        validationError: amount === null ? 'Nominal wajib diisi' : null,
      });
      continue;
    }

    // 2. Check Split Bill / Talangin
    const talanginRe = new RegExp(`\\b${TALANGIN_WORD}\\b`, 'i');
    if (talanginRe.test(working)) {
      const { paymentMethod, rest: noPmRaw } = extractPaymentMethod(working);
      const { walletId, walletName, rest: noPm } = extractPrimaryWallet(
        working,
        noPmRaw,
        wallets
      );
      const splitRe = new RegExp(
        `^(.*?)\\s+((?:rp\\.?\\s*)?\\d+(?:[.,]\\d+)*(?:\\s*(?:ribu|rb|k|juta|jt|m))?)\\s+${TALANGIN_WORD}\\s+((?:rp\\.?\\s*)?\\d+(?:[.,]\\d+)*(?:\\s*(?:ribu|rb|k|juta|jt|m))?)(.*)$`,
        'i'
      );
      const splitMatch = noPm.match(splitRe);

      if (splitMatch) {
        const beforeText = splitMatch[1] ?? '';
        const totalMatch = findAmountMatches(splitMatch[2] ?? '')[0];
        const talanginMatch = findAmountMatches(splitMatch[3] ?? '')[0];
        const afterText = splitMatch[4] ?? '';
        const totalAmount = totalMatch?.value ?? null;
        const talanginAmount = talanginMatch?.value ?? null;
        const desc = cleanDescription(`${beforeText} ${afterText}`, noPm);
        const cat = matchCategory(desc, 'expense', categories, keywords);

        if (totalAmount !== null && talanginAmount !== null) {
          if (talanginAmount > totalAmount) {
            items.push({
              tempId: generateId(),
              type: 'talangin',
              amount: talanginAmount,
              description: desc,
              rawInput: seg,
              paymentMethod,
              walletId,
              walletName,
              destinationWalletId: null,
              destinationWalletName: null,
              txDate,
              ...cat,
              splitGroupId: null,
              validationError: `Nominal talangin (${talanginAmount}) melebihi total (${totalAmount})`,
            });
            continue;
          }

          if (talanginAmount === totalAmount) {
            items.push({
              tempId: generateId(),
              type: 'talangin',
              amount: talanginAmount,
              description: desc,
              rawInput: seg,
              paymentMethod,
              walletId,
              walletName,
              destinationWalletId: null,
              destinationWalletName: null,
              txDate,
              ...cat,
              splitGroupId: null,
              validationError: null,
            });
            continue;
          }

          // Split into 2 rows with shared splitGroupId
          const splitGroupId = generateId();
          const myShare = totalAmount - talanginAmount;
          items.push({
            tempId: generateId(),
            type: 'expense',
            amount: myShare,
            description: desc,
            rawInput: seg,
            paymentMethod,
            walletId,
            walletName,
            destinationWalletId: null,
            destinationWalletName: null,
            txDate,
            ...cat,
            splitGroupId,
            validationError: null,
          });
          items.push({
            tempId: generateId(),
            type: 'talangin',
            amount: talanginAmount,
            description: `${desc} (talangin)`,
            rawInput: seg,
            paymentMethod,
            walletId,
            walletName,
            destinationWalletId: null,
            destinationWalletName: null,
            txDate,
            ...cat,
            splitGroupId,
            validationError: null,
          });
          continue;
        }
      }

      // Single-nominal talangin (e.g., "talangin kopi budi 25k")
      const withoutKeyword = normalizeWhitespace(noPm.replace(talanginRe, ' '));
      const { amount, rest } = extractSingleAmount(withoutKeyword);
      const desc = cleanDescription(rest, withoutKeyword);
      const cat = matchCategory(desc, 'talangin', categories, keywords);

      items.push({
        tempId: generateId(),
        type: 'talangin',
        amount,
        description: desc,
        rawInput: seg,
        paymentMethod,
        walletId,
        walletName,
        destinationWalletId: null,
        destinationWalletName: null,
        txDate,
        ...cat,
        splitGroupId: null,
        validationError: amount === null ? 'Nominal wajib diisi' : null,
      });
      continue;
    }

    // 3. Income vs Expense
    let type: TransactionType = 'expense';
    if (INCOME_LEADING_PATTERN.test(working)) {
      type = 'income';
      if (working.startsWith('+')) {
        working = working.slice(1).trim();
      }
    }

    // 4. Extract payment method & source wallet
    const { paymentMethod, rest: withoutPmRaw } = extractPaymentMethod(working);
    const { walletId, walletName, rest: withoutPm } = extractPrimaryWallet(
      working,
      withoutPmRaw,
      wallets
    );

    // 5. Extract amount
    const { amount, rest: withoutAmount } = extractSingleAmount(withoutPm);

    // 6. Clean description
    const description = cleanDescription(withoutAmount, withoutPm);

    // 7. Match category
    const cat = matchCategory(description, type, categories, keywords);

    items.push({
      tempId: generateId(),
      type,
      amount,
      description,
      rawInput: seg,
      paymentMethod,
      walletId,
      walletName,
      destinationWalletId: null,
      destinationWalletName: null,
      txDate,
      ...cat,
      splitGroupId: null,
      validationError: amount === null ? 'Nominal wajib diisi' : null,
    });
  }

  const canAutoSave =
    items.length > 0 &&
    items.every(
      (item) =>
        item.amount !== null &&
        item.amount > 0 &&
        !item.isCategoryUnknown &&
        !item.validationError
    );

  return { items, canAutoSave };
}
