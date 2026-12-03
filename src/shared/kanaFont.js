/**
 * Stylized faux-Japanese (Kana aesthetic) character mapping matching
 * the Rainmeter/desktop clock look in the reference screenshot:
 *   "5:59 ア巾"
 *   "巾 ロ ウ ワ ム ソ" (MONDAY)
 *   "30 November 2026"
 */
(function (root) {
  const KANA_MAP = {
    A: 'ム',
    B: '乃',
    C: '亡',
    D: 'ワ',
    E: 'モ',
    F: '下',
    G: '呂',
    H: '廾',
    I: 'エ',
    J: '丁',
    K: '片',
    L: 'レ',
    M: '巾',
    N: 'ウ',
    O: 'ロ',
    P: 'ア',
    Q: 'Q',
    R: '尺',
    S: '丂',
    T: 'ナ',
    U: '凵',
    V: 'ソ',
    W: '山',
    X: 'メ',
    Y: 'ソ',
    Z: '乙',
  };

  const DAYS_EN = [
    'SUNDAY',
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
    'SATURDAY',
  ];

  const MONTHS_EN = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];

  function toKanaStyle(text) {
    return String(text)
      .toUpperCase()
      .split('')
      .map((ch) => KANA_MAP[ch] || ch)
      .join('');
  }

  function formatWidgetDateTime(dateInput, options) {
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
    const opts = options || {};
    const use24Hour = Boolean(opts.use24Hour);
    const style = opts.style || 'kana';

    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    let period = '';

    if (!use24Hour) {
      period = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
    } else {
      hours = String(hours).padStart(2, '0');
    }

    const timeBase = `${hours}:${minutes}`;
    const periodText = period ? (style === 'kana' ? toKanaStyle(period) : period) : '';
    const timeText = periodText ? `${timeBase} ${periodText}` : timeBase;

    const dayName = DAYS_EN[date.getDay()];
    const dayText = style === 'kana' ? toKanaStyle(dayName) : dayName;
    const dateText = `${date.getDate()} ${MONTHS_EN[date.getMonth()]} ${date.getFullYear()}`;

    return {
      timeText,
      dayText,
      dayName,
      dateText,
    };
  }

  const api = {
    KANA_MAP,
    DAYS_EN,
    MONTHS_EN,
    toKanaStyle,
    formatWidgetDateTime,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.LuminaKana = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
