# 에셋 목록

화면·장비 그림은 Higgsfield로 만든 실사풍 이미지를 쓴다. 항목당 1장, 다시 만들기는 요청이 있을 때만.
아직 이미지가 없는 것은 도형·색 자리표시로 두고 "필요"로 적는다. 이미지가 안 불러와져도 게임은 도형으로 동작한다.
원본은 저장소에 올리지 않고, 웹용으로 줄인 파일만 `assets/img/`에 둔다.

| id | 종류 | 파일 | 크기 | 상태 |
|---|---|---|---|---|
| bg_forge | 대장간 배경 | assets/img/bg_forge.webp | 1200×800 | 완료(2027-01-01) |
| scene_hammer | 망치질 장면(화염·불꽃) | assets/img/scene_hammer.webp | 1200×800 | 완료(2027-01-01) — 시작 화면 배경(v0.18부터 강화 중에는 쓰지 않음) |
| fx_hammer | 강화 연출에서 내 장비를 내려치는 망치(배경 투명) | assets/img/fx_hammer.webp | 223×560 | 완료(2027-01-01) — 없으면 도형 망치 |
| item_sword | 검(배경 투명) | assets/img/item_sword.webp | 158×720 | 완료(2027-01-01) — 금속 5종은 색조 필터로 구분 |
| item_spear / bow / staff | 창·활·지팡이(배경 투명) | assets/img/item_*.webp | 긴 쪽 720 | 완료(2027-01-01) |
| item_helmet / armor / gloves / boots | 투구·갑옷·장갑·신발(배경 투명) | assets/img/item_*.webp | 긴 쪽 480 | 완료(2027-01-01) · 갑옷 4부위는 지금 숨김(기획서 v0.25) — 그림은 지우지 않고 그대로 둠 |
| item_금속별 | 금속 5종 전용 장비 이미지 | - | - | 필요(지금은 색조 필터) |
| icon_stone | 강화석 아이콘 | icons_materials의 6번째 칸 | - | 완료(2027-01-02) — 목록·카드에 쓰임. 화면 위쪽의 작은 강화석 표시는 하늘색 마름모 그대로 |
| item_sword_f1 / f2 / f3 | 검의 형태 3단계(+10 단련 · +20 명장 · +30 전설, 배경 투명) | assets/img/item_sword_f*.webp | 높이 720 | 완료(2027-01-01) — 금속 5종은 색조 필터로 구분 |
| item_spear_f1~f3 / item_bow_f1~f3 / item_staff_f1~f3 | 창·활·지팡이의 형태 3단계씩(+10 단련 · +20 명장 · +30 전설, 배경 투명) | assets/img/item_*_f*.webp | 높이 720(폭 67~345) | 완료(2027-01-01) — 머리가 넓은 형태는 화면에서 덜 기울이고 조금 작게 그림 |
| item_부위_f1~f3 (갑옷 4부위) | 투구·갑옷·장갑·신발의 형태 | - | - | 만들지 않음 — 갑옷류는 형태 변화에서 뺌(기획서 v0.20) |
| model sword_f0~f3 | 검 네 형태의 3D 모델("3D로 보기"용) | assets/models/sword_f*.glb | 약 1.2만 삼각형, 250~460KB | 완료(2027-01-01) |
| model spear_f0~f3 / bow_f0~f3 / staff_f0~f3 | 창·활·지팡이 네 형태의 3D 모델 12개 | assets/models/*.glb | 약 1.2만 삼각형, 350~650KB(12개 합 5.3MB) | 완료(2027-01-01) — 3D 화면을 열 때 그 모델 1개만 내려받음 |
| model 부위_f* (갑옷 4부위) | 갑옷류의 3D 모델 | - | - | 만들지 않음 — 3D 버튼이 안 보임 |
| 빛·오라·광륜·마법진·옵션 빛 | 장비 뒤와 둘레의 빛 | 코드(CSS) | - | 코드로 그림 |
| 오로라·빛줄기·금속 반사광·빛 구슬·별빛 반짝임·대장간 불티 | 장비 둘레의 빛 효과 6가지(기획서 5-6 "오로라와 빛 효과", v0.22) | 코드(src/ui/fx.js) | - | 완료(2027-01-02) — 그림 파일 없이 코드로 그림. 숫자는 data/effects.json |
| 축복받은 강화석·강화 아이템의 금빛 표시 | 아이템 목록의 금빛 줄과 금빛 테두리, 축복받은 강화석의 금빛 보석 모양, 강화 버튼의 금빛 테두리(기획서 5-9, v0.24) | 코드(CSS) | - | 완료(2027-01-02) — 그림 파일 없이 코드로 그림. 아이템 그림은 보통 것과 같은 그림에 금빛 테두리 |
| 축복받은 재료의 금빛 표시 | 카드 앞면의 금빛과 빛 줄기, 가방·목록의 금빛 줄과 "축복 n" 이름표, 장비의 금빛 가루와 금색 이름(기획서 5-9, v0.23) | 코드(CSS, src/ui/fx.js) | - | 완료(2027-01-02) — 그림 파일 없이 코드로 그림. 가루 숫자는 data/effects.json의 blessFx |
| 등급 표시(F~SSS) | 장비 이름 앞의 작은 딱지(v0.21) | 코드(CSS) | - | 완료(2027-01-02) — 색은 data/ranks.json |
| bg_fusion | 합성 제단(룬 원 2개와 가운데 불꽃) — 합성 화면의 무기 두 칸 배경 | assets/img/bg_fusion.webp | 1200×800 | 완료(2027-01-02) — 1장만 생성(Higgsfield 기본 이미지 모델, 3:2). 받은 2496×1664 PNG를 1200×800 WebP(114KB)로 줄임. 없으면 단색 칸 |
| 합성 연출(v0.36) | 떠오름·끌려감·부딪힘·결과의 움직임과 빛 알갱이·섬광·결과 도장 | 코드(src/ui/fusionfx.js, CSS) + 기존 무기 그림 | 파일 없음 | 완료(2027-01-02) — 숫자는 data/effects.json의 fusion. 소리는 있는 것(울림·망치·결과 소리)을 씀 |
| card_back | 카드 뒷면 | assets/img/card_back.webp | 480×720 | 완료(2027-01-01) |
| card_front_등급 (6장) | 카드 앞면 틀: 일반(쇠·가죽)·고급(청동·옥)·희귀(푸른 강철·사파이어)·영웅(은·자수정)·전설(금·호박)·신화(흑요석·루비). 위쪽 이름판에 등급, 가운데 칸에 아이콘·개수, 아래 판에 재료 이름을 코드가 얹는다 | assets/img/card_front_common.webp 외 5장 | 480×720, 44~62KB(합 0.3MB) | 완료(2027-01-02) — 그림이 없으면 등급 색 테두리의 도형 카드 |
| 카드 연출(펼치기·열기·오로라) | 10장이 날아와 위 5·아래 5로 놓임, 좋은 등급 뒷면의 도는 아우라, 뒤집힐 때의 빛·불티, 크게 보기의 오로라 띠(기획서 5-1-1, v0.28) | 코드(CSS + src/ui/cards.js) | 파일 없음 | 완료(2027-01-02) — 숫자는 data/effects.json의 card·card.table. 새 그림은 만들지 않음(카드 뒷면·앞면 그림을 그대로 씀) |
| icons_items | 강화 아이템 6종 아이콘(가루·망치·불씨·불꽃·부적·못, 가로 3 × 세로 2 한 장) | assets/img/icons_items.webp | 480×320 | 완료(2027-01-01) |
| icons_materials | 재료 11종 아이콘(금속 5·강화석·룬 4·옵션 보석, 가로 4 × 세로 3 한 장. 순서: 철·강철·미스릴·오리하르콘 / 아다만티움·강화석·화염 룬·냉기 룬 / 번개 룬·독 룬·옵션 보석) | assets/img/icons_materials.webp | 640×480(한 칸 160), 32KB | 완료(2027-01-02) |
| fx_enhance | 강화 성공·유지·하락·파괴·각성 연출, 장비 이펙트(입자) | 코드 | - | 완료(7단계) — 이미지 없이 코드로 그림(src/ui/fx.js, data/effects.json) |
| 강화 효과음(불·망치·숨 고르기·결과별 12가지) | 강화 연출의 소리 | 코드(src/ui/sfx.js) | 파일 없음 | 완료(2027-01-01) — Web Audio로 그때그때 만듦. 숫자는 data/effects.json의 sound |
| 카드 효과음(놓임·반짝임·뒤집힘·등급별 울림 6가지·축복) | 카드 화면의 소리(기획서 5-1-1 "소리") | 코드(src/ui/sfx.js) | 파일 없음 | 완료(2027-01-02) — Web Audio로 그때그때 만듦. 숫자는 data/effects.json의 sound.card. 귀로 들어 본 것은 아님(크기·길이만 숫자로 확인) |
| 속성 룬·옵션 보석 효과음(새김·속성별 4가지·박힘·일반·전설) | 대장간의 속성·옵션 창에서 나는 소리(기획서 5-5 "소리") | 코드(src/ui/sfx.js) | 파일 없음 | 완료(2027-01-02) — Web Audio로 그때그때 만듦. 숫자는 data/effects.json의 sound.rune·sound.option. 귀로 들어 본 것은 아님(크기·길이만 숫자로 확인) |
| 배경 음악(잔잔한 연주곡, 90초, 노래 없음) | 모든 화면에서 작게 반복(기획서 5-6-0) | Higgsfield 음악 생성(모델 elevenlabs_music_v2_5, 90초 지정) | assets/audio/bgm_forge.mp3 (1.4MB, 128kbps) | 완료(2027-01-02) — 1곡만 생성. 받은 파일을 다시 압축하지 않고 꼬리표만 지움. 귀로 들어 본 것은 아님(길이·크기·이음새의 크기만 숫자로 확인) |

## 생성 문구 (다시 만들 때 참고)

**bg_forge** — 3:2
> Photorealistic interior of a medieval fantasy blacksmith forge at night, wide shot. A heavy iron anvil on a tree-stump block stands in the center foreground, lit by warm orange firelight. Behind it a stone furnace with glowing coals and flames, blacksmith tools hanging on dark stone walls, drifting embers in the air. Moody cinematic lighting, dark vignette toward the edges, rich realistic detail. No people, no text, no watermark, no logos.

**bg_fusion** — 3:2
> Photorealistic ritual fusion altar inside a dark medieval fantasy blacksmith forge at night, symmetrical straight-on view from slightly above. A wide, low altar slab of dark worn stone fills the frame. Engraved into the flat top of the altar are two large circular rune circles, one on the left side and one on the right side, each an empty ring of glowing carved runes with nothing placed inside: the left circle glows warm gold, the right circle glows ember red. Exactly between the two circles, in the center, a small iron brazier bowl holds a bright blue-white magical flame, with thin glowing channels carved in the stone linking both circles to the flame. Behind the altar a dark stone wall with a faint orange furnace glow and a few drifting embers. The lower part of the frame is the plain dark stone front of the altar. Moody cinematic lighting, high detail, dark vignette toward the edges, same warm-dark color mood as a blacksmith forge lit by firelight. No people, no weapons, no objects inside the circles, no text, no letters, no watermark, no logos.

**scene_hammer** — 3:2
> Photorealistic dramatic close-up inside a dark blacksmith forge: a heavy hammer striking a glowing red-hot sword blade lying on an iron anvil, a burst of bright sparks flying outward from the impact in the center of the frame, roaring furnace flames behind. Only the blacksmith's gloved hands and leather apron are partly visible, no face. Cinematic lighting, high contrast, intense orange glow, shallow depth of field. No text, no watermark, no logos.

**item_sword** — 9:16, 생성 후 배경 제거 → 검만 잘라 높이 720으로 축소
> Photorealistic medieval longsword, product photograph. The whole sword is visible from pommel to blade tip, pointing straight up, perfectly centered with margin around it. Polished plain steel blade with a central fuller, simple steel crossguard, dark leather-wrapped grip, round steel pommel. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.

**부위 7종** — 창·활·지팡이는 9:16, 나머지는 1:1. 공통 끝 문구:
`Soft even studio lighting, plain solid light gray background, no cast shadow, no text, no watermark, no logos.` 생성 후 배경 제거 → 잘라서 축소
- item_spear: Photorealistic medieval spear, product photograph, whole spear visible pointing straight up, polished plain steel leaf-shaped spearhead with a steel socket, shaft wrapped in dark leather with steel bands, steel butt cap.
- item_bow: Photorealistic fantasy recurve war bow, whole bow standing vertically, strung, limbs made of polished plain steel plates, dark leather-wrapped grip, thin bowstring, no arrows.
- item_staff: Photorealistic fantasy mage staff standing straight up, polished plain steel shaft with dark leather-wrapped grip, ornate steel claw head holding a clear faceted crystal, no glow effects.
- item_helmet: Photorealistic medieval knight helmet, three-quarter front view, polished plain steel great helm with a visor slit, riveted edges and a low crest ridge, empty, no stand.
- item_armor: Photorealistic medieval plate cuirass with pauldrons, straight front view, polished plain steel breastplate with riveted edges, layered shoulder plates, dark leather straps, no mannequin.
- item_gloves: Photorealistic pair of medieval plate gauntlets side by side, fingers pointing up, polished plain steel articulated finger plates and flared cuffs, empty.
- item_boots: Photorealistic pair of medieval plate armor boots (sabatons with greaves), three-quarter view, polished plain steel articulated foot plates and shin guards, dark leather straps, empty.

**card_back** — 2:3
> Photorealistic ornate fantasy trading card back, flat straight-on view, the card design fills the entire frame edge to edge with no background and no perspective. Dark worn leather surface with an embossed antique bronze border and corner ornaments, and in the center a round bronze emblem showing an anvil with a crossed hammer and flames. Warm ember-orange glow in the engraved lines, rich texture, symmetrical design. No text, no letters, no numbers, no watermark, no logos.

**card_front_등급 (6장)** — 2:3, 항목당 1장. 생성 후 480×720으로 축소(배경 제거 없음). 공통 문구의 [ ] 두 곳만 등급마다 바꿈
> Photorealistic ornate fantasy trading card front frame, flat straight-on view, the card design fills the entire frame edge to edge with no background and no perspective. [테두리]. Layout: a small blank [금속] nameplate banner at the top center, a large empty recessed central panel of plain [가운데 칸] taking most of the card, and a wide blank [금속] plate across the bottom. All plates and the central panel are completely empty. Soft even lighting, no text, no letters, no numbers, no symbols, no watermark, no logos, no characters, no items.
- common: Worn dark forged iron border with rivets and simple hammered corner plates, muted gray-brown tones / iron / dark brown leather
- uncommon: Aged bronze border with green patina, green jade inlays and leaf-scroll corner ornaments, emerald green tones / bronze / very dark green leather
- rare: Polished blue steel border with engraved filigree, faceted sapphire gems set in the four corners, deep blue tones / steel / very dark navy blue velvet
- heroic: Dark polished silver border with elaborate engraved scrollwork, clusters of violet amethyst crystals set in the four corners, rich purple tones / silver / very dark purple velvet
- legendary: Lavish polished gold border with deep baroque filigree, glowing amber gems set in the four corners, a small golden sunburst crest above the top banner, warm gold and orange tones / gold / very dark warm brown velvet
- mythic: Black obsidian border carved like dragon scales with glowing molten red-gold veins running through it, large blood-red rubies set in the four corners, a small flaming crown crest above the top banner, intense crimson tones / dark-gold / very dark crimson velvet
- 이름판의 위치가 그림마다 조금 달라, 글자 자리는 등급별로 맞춰 두었다(src/ui/screens.css의 `.card-front[data-grade=…]`). 그림을 다시 만들면 이 자리도 다시 맞춰야 한다

**icons_materials** — 3:2 두 장(금속·강화석 6칸 / 룬·보석 6칸). 생성 후 칸마다 가장자리 6%를 잘라 160px 정사각형으로 줄이고 11칸을 한 장으로 합침(배경은 그대로 둠. 둘째 장의 6번째 칸 돌덩이는 쓰지 않음)
> (1) Photorealistic fantasy game inventory item sheet, six separate blacksmith materials arranged in a neat grid of 3 columns and 2 rows with generous empty space between them, each item centered in its cell and about the same size, all on one plain uniform very dark charcoal brown background. Top row, left to right: a single rough dark gray iron ingot with hammer marks; a single polished bright silver steel ingot with a mirror sheen; a single pale cyan-blue mithril ingot with a soft icy glow. Bottom row, left to right: a single warm orange-gold orichalcum ingot with a sunlit metallic glow; a single deep violet adamantium ingot with faint purple inner light; a single faceted pale aqua enhancement crystal shard standing upright, softly glowing. Each ingot is a trapezoid bar seen from a three-quarter top angle. Soft even studio lighting, no text, no labels, no numbers, no watermark, no borders, no grid lines, no hands.
> (2) 같은 첫 문장 + Top row, left to right: a round flat carved stone rune with a glowing red-orange flame symbol engraved on it; … icy blue snowflake symbol …; … yellow lightning bolt symbol …. Bottom row, left to right: … toxic green droplet symbol …; a brilliant-cut prismatic gemstone shimmering with rainbow colors held in a small ornate gold setting; a small rough chunk of plain gray rock. 끝 문구 같음.

**fx_hammer** — 9:16. 생성 후 배경 제거 → 망치만 잘라 높이 560으로 축소. 머리가 위, 때리는 면이 왼쪽을 보게(코드가 이 방향을 기준으로 돌린다 — `data/effects.json`의 `sequence.hammer`)
> Photorealistic medieval blacksmith forging hammer, product photograph, exact side view. The hammer stands perfectly vertical: heavy dark forged steel cross-peen head at the top with its flat striking face pointing to the left, worn scuffed steel with soot marks, long straight hickory wooden handle pointing straight down, slightly darkened from use. The whole hammer is visible and centered with margin around it. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.

**item_sword_f1 / f2 / f3** — 9:16. item_sword와 같은 끝 문구(금·보석·빛 없이 강철만). 생성 후 배경 제거 → 검만 잘라 높이 720으로 축소
> (f1, +10 단련) Photorealistic fantasy knightly longsword, product photograph. The whole sword is visible from pommel to blade tip, pointing straight up, perfectly centered with margin around it. Broader polished plain steel blade with a deep central fuller and fine engraved line work along the fuller, a wide steel crossguard whose ends curve upward toward the blade, dark leather-wrapped grip with two steel rings, faceted steel pommel. All bare polished steel, no gold, no gemstones, no glow. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.

> (f2, +20 명장) Photorealistic ornate fantasy greatsword, product photograph. The whole sword is visible from pommel to blade tip, pointing straight up, perfectly centered with margin around it. Wide polished plain steel blade with a double fuller, the blade flares slightly just above the guard with two small parrying hooks, an elaborate layered steel crossguard shaped like swept-back wings, long two-handed dark leather-wrapped grip with steel bands, large sculpted steel pommel. All bare polished steel, no gold, no gemstones, no glow. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.

> (f3, +30 전설) Photorealistic legendary fantasy greatsword, product photograph. The whole sword is visible from pommel to blade tip, pointing straight up, perfectly centered with margin around it. Massive majestic polished plain steel blade that widens into a leaf shape toward the tip, with a long hollow cut-out channel down the center and a serrated section just above the guard, a monumental steel crossguard shaped like spread dragon wings made of layered feather plates, long grip wrapped in dark leather with a steel spiral, crown-shaped spiked steel pommel. Entirely bare polished steel, no gold, no gemstones, no glow, no magic effects. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.

**item_spear_f1~f3 / item_bow_f1~f3 / item_staff_f1~f3** — 9:16. 생성 후 배경 제거 → 무기만 잘라 높이 720으로 축소. 공통 끝 문구:
`All bare polished steel, no gold, no gemstones, no glow. Soft even studio lighting, plain solid light gray background, no cast shadow, no hands, no text, no watermark, no logos.` (지팡이는 `no colored gemstones, no glow effects`)
- 창 공통 앞 문구: `…, product photograph. The whole spear is visible from butt cap to spear tip, pointing straight up, perfectly vertical and centered with margin around it.`
  - f1(단련): Photorealistic fantasy war spear … Longer and broader polished plain steel spearhead with a raised central ridge and fine engraved line work, two small upward-curving steel lugs at the base of the spearhead, steel socket with a collar ring, shaft wrapped in dark leather with steel bands, faceted steel butt spike.
  - f2(명장): Photorealistic ornate fantasy partisan polearm spear … Wide polished plain steel spearhead with a double fuller, flanked at its base by two crescent-shaped side blades swept back like wings, an elaborate layered steel socket with long langets, shaft wrapped in dark leather with steel bands, large sculpted steel butt cap.
  - f3(전설): Photorealistic legendary fantasy glaive spear … Massive majestic polished plain steel leaf-shaped spearhead with a long hollow cut-out channel down its center and a serrated section near its base, monumental side blades shaped like spread dragon wings made of layered feather plates, shaft wrapped in dark leather with a steel spiral, crown-shaped spiked steel butt cap.
- 활 공통 앞 문구: `…, product photograph. The whole bow stands perfectly vertical, strung, centered with margin around it, the grip bulging to the left and the thin bowstring on the right side.` (끝에 `no arrows`)
  - f1(단련): Photorealistic fantasy recurve war bow … Broader limbs built from two layers of polished plain steel plates with fine engraved line work, limb tips curving sharply forward with small steel hooks, dark leather-wrapped grip with two steel rings and a small steel arrow rest.
  - f2(명장): Photorealistic ornate fantasy great war bow … Limbs built from overlapping polished plain steel plates shaped like swept-back feathers, a pair of short blade-like steel spurs just above and below the grip, elaborate layered steel riser, long dark leather-wrapped grip with steel bands, sculpted steel limb tips.
  - f3(전설): Photorealistic legendary fantasy great war bow … Massive majestic polished plain steel limbs shaped like spread dragon wings made of layered feather plates, with hollow cut-out openings along the limbs, spiked crown-like steel limb tips, a monumental layered steel riser, grip wrapped in dark leather with a steel spiral.
- 지팡이 공통 앞 문구: `…, product photograph. The whole staff is visible from foot cap to head, standing perfectly vertical and centered with margin around it.`
  - f1(단련): Photorealistic fantasy mage staff … Polished plain steel shaft with fine engraved line work and two steel collars, dark leather-wrapped grip, a larger head of four curved steel prongs rising into an open cage around a big clear colorless faceted crystal, faceted steel foot cap.
  - f2(명장): Photorealistic ornate fantasy archmage staff … Polished plain steel shaft with layered steel collars, long dark leather-wrapped grip with steel bands, an elaborate head where a steel crescent flanked by a pair of swept-back steel wings cradles a large clear colorless faceted crystal, a ring of small steel spikes beneath the head, sculpted steel foot cap.
  - f3(전설): Photorealistic legendary fantasy archmage staff … Massive majestic polished plain steel head shaped like spread dragon wings made of layered feather plates, surrounding a tall crown of steel spikes that holds a large clear colorless faceted crystal, hollow cut-out channels in the head, polished steel shaft wrapped in dark leather with a steel spiral, crown-shaped spiked steel foot cap.

**3D 모델 spear / bow / staff _f0~f3** — 검과 같은 방법(아래). 배경을 지우기 전의 그림 12장을 그대로 넣어 만들었다. 모델 1개에 19.75크레딧 × 12 = 237크레딧.

**3D 모델 sword_f0~f3** — 문구 없이 위의 검 그림 4장을 그대로 넣어 Higgsfield "그림 → 3D"(가벼운 게임용, 삼각형 12,000개, 질감 포함)로 생성. 모델 1개에 19.75크레딧.
내려받은 파일(2.5~6.5MB)은 저장소에 올리지 않고, 질감을 1024px webp로 줄인 파일만 `assets/models/`에 둔다:

```bash
npx @gltf-transform/cli optimize 원본.glb sword_f0.glb --compress quantize --texture-compress webp --texture-size 1024
```

**없앤 것(2027-01-01, 기획서 v0.17)** — deco_gems(장식 보석), deco_crests(금장식): 장비 위에 물건을 붙이지 않기로 해서 파일과 코드를 지웠다.

**icons_items** — 3:2. 생성 후 6칸으로 나눠 각 물건을 정사각형으로 잘라 160px씩 한 장으로 합침(배경은 그대로 둠). 순서: 위 왼쪽부터 축복의 가루·축복의 망치·신의 불씨, 아래 왼쪽부터 창세의 불꽃·보호 부적·고정 못
> Photorealistic fantasy game inventory item sheet, six separate blacksmith items arranged in a neat grid of 3 columns and 2 rows with generous empty space between them, each item centered in its cell, all on one plain uniform very dark charcoal brown background. Top row, left to right: a small open leather pouch spilling glittering golden dust; an ornate golden blacksmith hammer with a softly glowing head; a glowing white-gold divine ember burning inside a small black iron brazier. Bottom row, left to right: a swirling rainbow-tinted primordial flame sealed inside a clear crystal orb with a gold base; a jade shield-shaped protective amulet hanging on a red braided cord; a large ornate iron nail spike engraved with faint glowing blue runes. Dramatic warm studio lighting with soft rim light, rich detail, no frames, no borders, no grid lines, no text, no letters, no numbers, no watermark, no logos.

## 배경 음악 생성 문구 (2027-01-02)

- 파일: `assets/audio/bgm_forge.mp3` · Higgsfield 음악 생성(용도 music_bed, 연주곡만, 90초) · 다시 만들기는 요청이 있을 때만

```
Calm medieval fantasy blacksmith workshop background music for a game, instrumental only, no vocals, no spoken words. Warm plucked lute and Celtic harp carry a gentle memorable melody over soft low cello and viola pads, with a subtle frame drum pulse. Slow tempo around 72 BPM, D minor, cozy firelit and slightly mysterious mood. Steady even dynamics with no big climax, no long silent intro and no dramatic ending, so it can loop seamlessly. No sound effects, no hammering, no crowd noise.
```
