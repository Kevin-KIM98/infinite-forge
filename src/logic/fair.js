// 검증 가능한 난수(커밋-공개 방식). 브라우저와 Node 양쪽에서 동작(WebCrypto).
//
// 1) 하루 시작: 비밀 시드 생성 → commit = SHA-256(비밀 시드)를 먼저 공개
// 2) 매 판정: roll = HMAC-SHA256(비밀 시드, "플레이어시드:시도번호:용도") 앞 52비트 → 0~999,999
// 3) 다음 날: 비밀 시드 공개 → 누구나 commit과 모든 roll을 다시 계산해 확인
import { PPM } from './enhance.js';

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export function newSeed() {
  const b = new Uint8Array(32);
  globalThis.crypto.getRandomValues(b);
  return hex(b);
}

export async function commitOf(serverSeed) {
  return hex(await globalThis.crypto.subtle.digest('SHA-256', enc.encode(serverSeed)));
}

let keyCache = { seed: null, key: null }; // 같은 시드로 여러 번 계산할 때 키를 다시 만들지 않는다
function keyOf(serverSeed) {
  if (keyCache.seed !== serverSeed) {
    keyCache = {
      seed: serverSeed,
      key: globalThis.crypto.subtle.importKey('raw', enc.encode(serverSeed), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    };
  }
  return keyCache.key;
}

/** label: 'enhance' | 'awaken' | 'awakenType' | 'awakenPick' | 'cardGrade' | 'cardItem' | 'look' */
export async function fairRoll(serverSeed, clientSeed, nonce, label) {
  const key = await keyOf(serverSeed);
  const sig = hex(await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(`${clientSeed}:${nonce}:${label}`)));
  const x = parseInt(sig.slice(0, 13), 16) / 2 ** 52; // 0 이상 1 미만
  return Math.floor(x * PPM);
}

/** 기록된 시도들을 공개된 시드로 다시 계산해 전부 일치하는지 확인 */
export async function verifyLog(serverSeed, commit, clientSeed, entries) {
  if ((await commitOf(serverSeed)) !== commit) return { ok: false, reason: '시드 해시 불일치' };
  for (const e of entries) {
    const roll = await fairRoll(serverSeed, clientSeed, e.nonce, e.label);
    if (roll !== e.roll) return { ok: false, reason: `시도 ${e.nonce}(${e.label}) 불일치` };
  }
  return { ok: true, checked: entries.length };
}
