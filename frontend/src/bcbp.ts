/**
 * Розбір QR-коду посадкового талона.
 *
 * IATA BCBP (Bar Coded Boarding Pass) — формат M1, фіксовані позиції:
 *   0      'M'            — компресивний формат
 *   1      кількість літер у номері рейсу
 *   2..3   PNR (2 символи)
 *   4      від аеропорту (3)
 *   7      до аеропорту (3)
 *   10     перевізник (2)
 *   12     номер рейсу (4)
 *   16     день року (3)
 *   19     клас (1)
 *   20     місце (4)
 *
 * Повний бекенд-парсер уже є (`POST /api/ticket/parse {raw}`), тож клієнт
 * намагається лише швидко перевірити, чи схоже це на BCBP, і не робить
 * власного парсингу вдруге — щоб не розійтись у трактуванні.
 */

export interface BcbpHint {
  looksLikeBcbp: boolean;
  carrier?: string;
  flightNumber?: string;
  flightIata?: string;
  from?: string;
  to?: string;
  pnr?: string;
}

/** Чи схоже на BCBP-рядок (M1...) або на номер рейсу, який можна надіслати. */
export function inspectScan(raw: string): BcbpHint {
  const text = raw.trim();

  // BCBP: стартує з M1 і достатньо довгий
  if (/^M1/i.test(text) && text.length >= 20) {
    const from = text.slice(4, 7).toUpperCase();
    const to = text.slice(7, 10).toUpperCase();
    const carrier = text.slice(10, 12).toUpperCase();
    const number = text.slice(12, 16).trim();
    return {
      looksLikeBcbp: true,
      carrier,
      flightNumber: number,
      flightIata: `${carrier}${number}`,
      from,
      to,
      pnr: text.slice(2, 4).toUpperCase(),
    };
  }

  // Просто номер рейсу («W6 2269», «W62269») — теж прийнятний сценарій
  const flightMatch = text.match(/\b([A-Z][A-Z0-9])\s?(\d{1,4})\b/i);
  if (flightMatch) {
    const carrier = flightMatch[1].toUpperCase();
    const number = flightMatch[2];
    return {
      looksLikeBcbp: false,
      carrier,
      flightNumber: number,
      flightIata: `${carrier}${number}`,
    };
  }

  return { looksLikeBcbp: false };
}
