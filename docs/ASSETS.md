# 에셋 목록

화면·장비 그림은 Higgsfield로 만든 실사풍 이미지를 쓴다. 항목당 1장, 다시 만들기는 요청이 있을 때만.
아직 이미지가 없는 것은 도형·색 자리표시로 두고 "필요"로 적는다. 이미지가 안 불러와져도 게임은 도형으로 동작한다.
원본은 저장소에 올리지 않고, 웹용으로 줄인 파일만 `assets/img/`에 둔다.

| id | 종류 | 파일 | 크기 | 상태 |
|---|---|---|---|---|
| bg_forge | 대장간 배경 | assets/img/bg_forge.webp | 1200×800 | 완료(2027-01-01) |
| scene_hammer | 망치질 장면(화염·불꽃) | assets/img/scene_hammer.webp | 1200×800 | 완료(2027-01-01) — 강화 버튼을 누를 때 0.8초 보임 |
| item_sword | 검(배경 투명) | assets/img/item_sword.webp | 158×720 | 완료(2027-01-01) — 금속 5종은 색조 필터로 구분 |
| item_sword_금속별 | 금속 5종 전용 검 | - | - | 필요(지금은 색조 필터) |
| icon_equipment | 나머지 7부위(창·활·지팡이·투구·갑옷·장갑·신발) | - | - | 필요(3단계 제작 때) |
| icon_stone | 강화석 아이콘 | - | 128×128 | 필요 — 지금은 하늘색 마름모 자리표시 |
| card_front / card_back | 재료 카드 앞·뒷면 | - | 512×768 | 필요(3단계 카드 뽑기 때) |
| fx_enhance | 강화 성공·하락·파괴·각성 연출 | 코드 | - | 지금은 결과 색 번쩍임 + 망치질 장면(7단계에서 제작) |
| sfx_hammer 등 | 망치·성공·파괴 효과음 | - | - | 나중에 |

## 생성 문구 (다시 만들 때 참고)

**bg_forge** — 3:2
> Photorealistic interior of a medieval fantasy blacksmith forge at night, wide shot. A heavy iron anvil on a tree-stump block stands in the center foreground, lit by warm orange firelight. Behind it a stone furnace with glowing coals and flames, blacksmith tools hanging on dark stone walls, drifting embers in the air. Moody cinematic lighting, dark vignette toward the edges, rich realistic detail. No people, no text, no watermark, no logos.

**scene_hammer** — 3:2
> Photorealistic dramatic close-up inside a dark blacksmith forge: a heavy hammer striking a glowing red-hot sword blade lying on an iron anvil, a burst of bright sparks flying outward from the impact in the center of the frame, roaring furnace flames behind. Only the blacksmith's gloved hands and leather apron are partly visible, no face. Cinematic lighting, high contrast, intense orange glow, shallow depth of field. No text, no watermark, no logos.

**item_sword** — 9:16, 생성 후 배경 제거 → 검만 잘라 높이 720으로 축소
> Photorealistic medieval longsword, product photograph. The whole sword is visible from pommel to blade tip, pointing straight up, perfectly centered with margin around it. Polished plain steel blade with a central fuller, simple steel crossguard, dark leather-wrapped grip, round steel pommel. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.
