// 카드 충전. 정해진 간격(data/cards.json의 refillMinutes, 정식 규칙은 하루 = 한국 시간 자정)마다 새 카드가 들어오고,
// 안 뽑은 카드는 정해진 횟수 치만큼만 쌓인다(기획서 5-1).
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

const MIN_MS = 60_000;
const DAY_MIN = 1440;

/** 충전 간격(분). 숫자가 없거나 이상하면 하루 1번 */
export function refillMinutes(cfg) {
  const m = cfg.refillMinutes;
  return Number.isInteger(m) && m >= 1 ? m : DAY_MIN;
}

/** 충전 칸 번호: 한국 시간 자정부터 간격만큼씩 끊어 센다(간격이 하루면 날짜 번호와 같다) */
export function refillIndex(nowMs, cfg) {
  return Math.floor((nowMs + KST_OFFSET_MS) / (refillMinutes(cfg) * MIN_MS));
}

/** 다음 충전까지 남은 시간(ms) */
export function msUntilNextRefill(nowMs, cfg) {
  const step = refillMinutes(cfg) * MIN_MS;
  return (refillIndex(nowMs, cfg) + 1) * step - KST_OFFSET_MS - nowMs;
}

/**
 * cards = { left, day, every }를 지금 시각에 맞춘다. 새로 들어온 장수를 돌려준다.
 * day = 마지막으로 충전받은 칸 번호, every = 그 번호를 셀 때의 간격(분). every가 없는 저장은 하루 간격이던 때의 것이다.
 * 처음이면 한 번 치를 준다. 칸이 바뀌면 지난 칸 수 × 한 번 치를 더하되 상한(한 번 치 × 누적 횟수)을 넘지 않는다.
 * 간격 숫자가 바뀌었으면 마지막 충전 시각을 새 간격의 칸 번호로 옮겨서 센다(저장이 이어진다).
 * 시계가 과거로 가면 아무것도 주지 않는다.
 */
export function refreshCards(cards, nowMs, cfg) {
  const every = refillMinutes(cfg);
  const now = refillIndex(nowMs, cfg);
  const cap = cfg.dailyCards * cfg.maxStoredDays;
  const before = cards.left;
  if (cards.day != null) {
    const was = Number.isInteger(cards.every) && cards.every >= 1 ? cards.every : DAY_MIN;
    if (was !== every) { cards.day = Math.floor(cards.day * was / every); cards.every = every; }
  }
  if (cards.day == null) {
    cards.left = cfg.dailyCards;
  } else if (now > cards.day) {
    cards.left = Math.min(cap, cards.left + Math.min(now - cards.day, cfg.maxStoredDays) * cfg.dailyCards);
  } else {
    return 0;
  }
  cards.day = now;
  cards.every = every;
  return cards.left - (before || 0);
}
