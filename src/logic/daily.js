// 하루 카드 수. 자정(한국 시간)에 새 카드가 들어오고, 안 뽑은 카드는 정해진 날 수만큼만 쌓인다.
// 화면 코드 없이 숫자만 다룬다(나중에 서버로 옮긴다). 지금은 기기 시계를 쓴다.
const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000; // 한국 시간 = UTC+9

/** 한국 시간 기준 날짜 번호(하루에 1씩 커진다) */
export function dayIndex(nowMs) {
  return Math.floor((nowMs + KST_OFFSET_MS) / DAY_MS);
}

/** 날짜 번호 → "2027-01-01" */
export function dayLabel(index) {
  return new Date(index * DAY_MS).toISOString().slice(0, 10);
}

/** 다음 한국 시간 자정까지 남은 시간(ms) */
export function msUntilNextDay(nowMs) {
  return (dayIndex(nowMs) + 1) * DAY_MS - KST_OFFSET_MS - nowMs;
}

/**
 * cards = { left, day }를 오늘 기준으로 맞춘다. 새로 들어온 장수를 돌려준다.
 * 처음이면 하루치를 준다. 날이 바뀌면 지난 날 수 × 하루치를 더하되 상한(하루치 × 누적 일수)을 넘지 않는다.
 * 시계가 과거로 가면 아무것도 주지 않는다.
 */
export function refreshCards(cards, nowMs, cfg) {
  const today = dayIndex(nowMs);
  const cap = cfg.dailyCards * cfg.maxStoredDays;
  const before = cards.left;
  if (cards.day == null) {
    cards.left = cfg.dailyCards;
  } else if (today > cards.day) {
    cards.left = Math.min(cap, cards.left + (today - cards.day) * cfg.dailyCards);
  } else {
    return 0;
  }
  cards.day = today;
  return cards.left - (before || 0);
}
