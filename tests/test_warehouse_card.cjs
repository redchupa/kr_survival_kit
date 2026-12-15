"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../custom_components/kr_survival_kit/www/kr-survival-kit-card.js"), "utf8");
const elements = Object.fromEntries([".hero", "#local-clock", "#local-weather"].map((key) => [key, { dataset: {}, textContent: "" }]));
class MockElement {
  attachShadow() { this.shadowRoot = { querySelector: (selector) => elements[selector] }; }
}
const context = { HTMLElement: MockElement, customElements: { define() {}, get() {} }, window: { customCards: [], requestAnimationFrame: (callback) => callback() }, Intl, Date };
vm.runInNewContext(source + "\nglobalThis.TestCard = KrSurvivalKitInventoryCard; globalThis.testGrid = krReadyGrid; globalThis.stockScore = krStockScore; globalThis.stockRank = krStockRankView; globalThis.readyItems = krReadyItems; globalThis.pictograms = KR_READY_PICTOGRAMS; globalThis.stockFormat = krStockFormat; globalThis.stockParse = krStockParse; globalThis.daysUntil = krDaysUntil; globalThis.addMonths = krAddMonths; globalThis.survivalDays = krSurvivalDays; globalThis.urgentQuests = krUrgentQuests; globalThis.expiringStrip = krExpiringStrip; globalThis.quickPlan = krQuickPlan; globalThis.quickStep = krQuickStep; globalThis.lotTotal = krLotTotal; globalThis.dateLabel = krDateLabel; globalThis.expiryPresets = krExpiryPresets; globalThis.cleanText = krCleanText; globalThis.cleanLocation = krCleanLocation; globalThis.customIcon = KR_CUSTOM_PICTOGRAM; globalThis.optCats = KR_OPTIONAL_CATEGORIES; globalThis.displayOf = krDisplay; globalThis.boundedInt = krBoundedInt;", context);

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const item = { id: "drinking-water", name: "생수", tier: "rotation", unit: "ml", date_kind: "expiry" };
const record = { applicable: true };
const snapshot = (status) => ({ catalog: [item], items: { [item.id]: record }, summary: { items: { [item.id]: status } } });
const base = { target: 24000, usable: 24000, confirmed: true, verified_on: "2026-11-16", stale: false, state: "sufficient", expiring_quantity: 0, expired_quantity: 0, unknown_date_quantity: 0 };
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../custom_components/kr_survival_kit/content/catalog.ko.json"), "utf8")).items;
assert.equal(catalog.filter((entry) => !context.pictograms[entry.id]).length, 0, "every item has its own pictogram");
assert.equal(new Set(Object.values(context.pictograms)).size, catalog.length, "pictograms are unique");
assert.equal(catalog.filter((entry) => !String(context.pictograms[entry.id]).includes("<svg")).length, 0, "every pictogram is custom SVG");
assert.equal(context.daysUntil("2026-11-28", "2026-11-18"), 10);
assert.equal(context.addMonths("2026-11-18", 6), "2027-05-18");

const complete = context.testGrid(snapshot(base), escape);
assert.equal((complete.match(/class="ready-item"/g) || []).length, 1);
assert.equal((complete.match(/class="ready-art"/g) || []).length, 1);
assert.match(complete, /24 L \/ 24 L/);
for (const changed of [
  { usable: 0, state: "shortage" }, { usable: 2000, state: "shortage" },
  { confirmed: false, state: "needs_check" }, { stale: true, state: "needs_check" },
  { expired_quantity: 1000 }, { expiring_quantity: 1000 }, { unknown_date_quantity: 1000 },
  { target: 0 }, { state: "needs_check" },
]) assert.equal(context.readyItems(snapshot({ ...base, ...changed })).length, 0, JSON.stringify(changed));
assert.equal(context.readyItems({ ...snapshot(base), items: { [item.id]: { applicable: false } } }).length, 0);
assert.match(context.testGrid(snapshot({ ...base, usable: 0, state: "shortage" }), escape), /0 L \/ 24 L/);
assert.equal(context.stockScore(snapshot({ ...base, usable: 12000 })), 50);
assert.equal(context.stockScore(snapshot({ ...base, expiring_quantity: 6000 })), 75);
assert.equal(context.stockScore(snapshot({ ...base, stale: true })), 0);
assert.equal(context.stockScore(snapshot({ ...base, target: null })), 0);
assert.equal(context.stockScore(snapshot({ ...base, usable: 48000 })), 100);
const withOptional = snapshot(base);
withOptional.catalog.push({ id: "radio", tier: "optional" });
assert.equal(context.stockScore(withOptional), 100);
for (const [index, rank] of ["아이언", "브론즈", "실버", "골드", "플레티넘", "에메랄드", "다이아", "마스터", "그랜드마스터", "챌린저"].entries()) {
  assert.match(context.stockRank(snapshot({ ...base, target: 100, usable: index * 10 })), new RegExp(`<strong class="rank-badge"[^>]*>${rank}</strong>`));
}
const disabled = { ...snapshot(base), items: { [item.id]: { applicable: false } } };
assert.match(context.testGrid(disabled, escape), /생수 설정.*미사용/);
assert.equal(context.stockFormat(item, 1001), "1.001");
assert.equal(context.stockParse(item, "1.001"), 1001);
assert.equal(context.stockFormat(item, 1), "0.001");
assert.equal(context.stockParse(item, "0.001"), 1);
assert.equal(context.stockParse({ id: "water-container", unit: "개" }, "2"), 2);
assert.equal(context.stockParse({ id: "water-container", unit: "개" }, "2.5"), NaN);
assert.equal(context.stockParse(item, "1.0001"), NaN);
assert.equal(context.stockParse(item, "-1"), NaN);
assert.equal(context.stockParse(item, "1000000.001"), NaN);
const suspicious = { ...item, id: "unknown-item", name: '<img src=x onerror="alert(1)">' };
const malicious = context.testGrid({ catalog: [suspicious], items: { [suspicious.id]: record }, summary: { items: { [suspicious.id]: base } } }, escape);
assert.doesNotMatch(malicious, /<img/);
assert.match(malicious, /&lt;img/);

const card = new context.TestCard();
card._config = { weather_entity: "weather.known" };
card._hass = { config: { time_zone: "Asia/Seoul", unit_system: { temperature: "°C" } }, states: {
  "weather.known": { state: "rainy", last_updated: new Date().toISOString(), attributes: { temperature: 12 } },
} };
card._updateAtmosphere();
assert.match(elements["#local-weather"].textContent, /비 · 12°C/);
assert.equal(elements[".hero"].dataset.weather, "rain");

card._hass.states["weather.known"].last_updated = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
card._updateAtmosphere();
assert.match(elements["#local-weather"].textContent, /날씨 갱신 지연/);
assert.equal(elements[".hero"].dataset.weather, "normal");
card._config.weather_entity = undefined;
card._updateAtmosphere();
assert.equal(elements["#local-weather"].hidden, true);

let changeStatus;
let focused = false;
const statusButton = { dataset: { status: "shortage" }, addEventListener: (_type, handler) => { changeStatus = handler; } };
card.shadowRoot = {
  innerHTML: "",
  querySelector: (selector) => selector === '[data-status="shortage"]'
    ? { focus: () => { focused = true; } } : elements[selector] || null,
  querySelectorAll: (selector) => selector === "[data-status]" ? [statusButton] : [],
};
card._snapshot = snapshot(base);
card._render();
changeStatus();
assert.equal(card._statusFilter, "shortage");
assert.equal(focused, true);
assert.doesNotMatch(card.shadowRoot.innerHTML, /data-item="drinking-water"/);
assert.doesNotMatch(card.shadowRoot.innerHTML, /id="inventory-list"/);
assert.match(card.shadowRoot.innerHTML, /data-view-mode="3d"/);

const days = context.survivalDays({ household_size: 4, summary: { items: { "drinking-water": { usable: 24000 }, "instant-rice": { usable: 12 }, "spam-canned-ham": { usable: 6 } } } });
assert.equal(days.waterDays, 3);
assert.equal(days.foodDays, 2);
const quests = context.urgentQuests({ catalog: [item], items: { "drinking-water": { applicable: true } }, summary: { items: { "drinking-water": { ...base, usable: 0, state: "shortage" } } } });
assert.equal(quests.length, 1);
assert.equal(quests[0].itemId, "drinking-water");
const expHtml = context.expiringStrip({ today: "2026-11-18", catalog: [item], items: { "drinking-water": { applicable: true } }, summary: { items: { "drinking-water": { ...base, expiring_quantity: 2000, next_expiry_on: "2026-11-25" } } } }, escape);
assert.match(expHtml, /D-7/);

// Storage locations: per-lot free text, shown on tiles, grouped in the "보관 위치별 보기" panel.
assert.equal(context.krCleanLocation("  주방   팬트리\n3층  "), "주방 팬트리 3층");
assert.equal(context.krCleanLocation("가".repeat(70)).length, 60);
assert.equal(context.krCleanLocation(null), "");
const placed = {
  ...snapshot(base),
  items: { [item.id]: { applicable: true, lots: [
    { lot_id: "a", quantity: 4000, location: "주방 팬트리 3층 선반" },
    { lot_id: "b", quantity: 20000, location: "현관 팬트리" },
    { lot_id: "c", quantity: 0, location: "" },
  ] } },
};
assert.deepEqual([...context.krItemLocations(placed.items[item.id])], ["현관 팬트리", "주방 팬트리 3층 선반"]);
const placedTile = context.testGrid(placed, escape);
assert.match(placedTile, /class="ready-loc"[^>]*>.*<span>현관 팬트리<\/span><b class="loc-more">\+1곳<\/b>/, "extra places stay outside the clamped name");
assert.match(placedTile, /보관 위치 현관 팬트리, 주방 팬트리 3층 선반/);
assert.doesNotMatch(context.testGrid(snapshot(base), escape), /ready-loc/, "no tag without a location");
const hostile = { ...placed, items: { [item.id]: { applicable: true, lots: [{ lot_id: "x", quantity: 1, location: '<img src=x onerror="alert(1)">' }] } } };
assert.doesNotMatch(context.testGrid(hostile, escape), /<img/, "location text is escaped on tiles");
assert.doesNotMatch(context.krLocationPanel(hostile, escape), /<img/, "location text is escaped in the panel");
const panel = context.krLocationPanel(placed, escape, true);
assert.match(panel, /보관 위치별 보기 <span>2곳<\/span>/);
assert.match(panel, /<details id="location-panel" open>/);
assert.match(panel, /현관 팬트리 <span>1종<\/span>.*data-edit="drinking-water"[^>]*>생수<b>20 L<\/b>/s);
assert.match(context.krLocationPanel(snapshot(base), escape), /아직 보관 위치를 적은 물품이 없습니다/);
assert.deepEqual([...context.krAllLocations(placed)], ["주방 팬트리 3층 선반", "현관 팬트리"]);

console.log("Inventory grid, catalog pictograms, L units, escaping, weather freshness, survival days, quests, keyboard focus, and storage locations passed");

// Quick ±1 scenarios: bottles move one bottle, −1 consumes the lot that expires first, nothing is claimed when nothing changes.
{
  const water = { id: "drinking-water", name: "생수", unit: "ml", date_kind: "expiry" };
  const bottles = { lots: [{ lot_id: "lot-1", quantity: 24000, bottle_ml: 2000, bottle_count: 12, expires_on: "2027-11-18", location: "현관 팬트리" }] };
  assert.equal(context.quickStep(water, bottles).short, "1병");
  assert.equal(context.quickStep(water, { lots: [{ lot_id: "lot-1", quantity: 5000, expires_on: null }] }).short, "1L");
  let plan = context.quickPlan(water, bottles, -1);
  assert.equal(plan.changed, -2000, "−1 removes a whole 2 L bottle instead of rounding back to 12 bottles");
  assert.equal(plan.lots[0].bottle_count, 11);
  assert.equal(plan.lots[0].quantity, 22000);
  assert.equal(bottles.lots[0].bottle_count, 12, "the saved record is not mutated");
  plan = context.quickPlan(water, bottles, 1);
  assert.deepEqual([plan.changed, plan.lots[0].bottle_count, plan.lots[0].quantity], [2000, 13, 26000]);
  const loose = context.quickPlan(water, { lots: [{ lot_id: "lot-1", quantity: 500, expires_on: null }] }, -1);
  assert.deepEqual([loose.changed, loose.lots[0].quantity], [-500, 0], "loose water never goes negative");

  const spam = { id: "spam-canned-ham", name: "스팸", unit: "개", date_kind: "expiry" };
  const split = { lots: [
    { lot_id: "lot-1", quantity: 0, expires_on: null, location: "현관 팬트리" },
    { lot_id: "lot-2", quantity: 3, expires_on: "2027-11-18", location: "주방 팬트리" },
    { lot_id: "lot-3", quantity: 2, expires_on: "2027-01-01", location: "베란다 창고" },
    { lot_id: "lot-4", quantity: 4, expires_on: null, location: "차량 트렁크" },
  ] };
  plan = context.quickPlan(spam, split, -1);
  assert.deepEqual([plan.changed, plan.place, plan.lots.map((lot) => lot.quantity).join(",")], [-1, "베란다 창고", "0,3,1,4"], "−1 takes the soonest expiry first");
  plan = context.quickPlan(spam, { lots: [split.lots[0], split.lots[3]] }, -1);
  assert.deepEqual([plan.place, plan.lots[1].quantity], ["차량 트렁크", 3], "unknown dates are used after dated stock, but still used");
  plan = context.quickPlan(spam, split, 1);
  assert.deepEqual([plan.changed, plan.lots[0].quantity], [1, 1], "+1 restocks the first lot");
  plan = context.quickPlan(spam, { lots: [{ lot_id: "lot-1", quantity: 0, expires_on: null }] }, -1);
  assert.equal(plan.changed, 0, "−1 on empty stock reports no change");
  plan = context.quickPlan(spam, undefined, 1);
  assert.deepEqual([plan.changed, plan.lots.length, plan.lots[0].lot_id], [1, 1, "lot-1"], "first +1 creates a lot");
  assert.equal(context.quickPlan(spam, { lots: [{ lot_id: "lot-1", quantity: 1_000_000_000, expires_on: null }] }, 1).changed, 0, "never exceeds the server limit");
  assert.equal(context.lotTotal(split), 9);

  const tile = context.testGrid({ catalog: [spam], today: "2026-11-18", items: { [spam.id]: { applicable: true, lots: [{ lot_id: "lot-1", quantity: 0, expires_on: null }, { lot_id: "lot-2", quantity: 6, expires_on: null }] } },
    summary: { items: { [spam.id]: { ...base, target: null, usable: 0, unknown_date_quantity: 6, state: "needs_check" } } } }, escape, undefined, false, true);
  assert.match(tile, /6 개 \/ 목표 미설정/, "stock without a package date is still shown on the tile");
  assert.doesNotMatch(tile, /data-quick="spam-canned-ham:-1"[^>]*disabled/, "−1 is enabled while any lot holds stock");
}
console.log("quick ±1 scenarios passed");

// Use-by dates: batteries, medicine and hygiene items show their own date wording and presets.
{
  const battery = catalog.find((entry) => entry.id === "batteries");
  const medicine = catalog.find((entry) => entry.id === "otc-medicine");
  assert.equal(context.dateLabel(battery), "사용 권장기한");
  assert.equal(context.dateLabel(medicine), "사용기한");
  assert.equal(context.dateLabel({ id: "x", date_label: "<b>" }), "유통기한 또는 소비기한", "unknown labels fall back");
  assert.equal(context.expiryPresets(battery).map(([months]) => months).join(","), "36,60,120");
  assert.equal(context.expiryPresets(medicine).map(([months]) => months).join(","), "12,24,36");
  assert.equal(context.expiryPresets({ id: "spam-canned-ham" }).map(([months]) => months).join(","), "6,12,24");
}
console.log("use-by date labels passed");

// Typed text drops markup characters before it is sent; custom items render with a generic icon.
{
  assert.equal(context.cleanText("<img src=x onerror=" + String.fromCharCode(34) + "alert(1)" + String.fromCharCode(34) + ">현관 & '창고'" + String.fromCharCode(96, 92), 60), "img src=x onerror=alert(1)현관 창고");
  assert.equal(context.cleanLocation("  주방\n팬트리  3층 "), "주방 팬트리 3층");
  assert.equal(context.cleanText("가".repeat(50), 40).length, 40);
  const custom = { id: "custom-1", name: "캠핑용 랜턴", tier: "optional", unit: "개", date_kind: "inspection", custom: true };
  const grid = context.testGrid({ catalog: [custom], today: "2026-11-18", items: { [custom.id]: { applicable: true, lots: [] } },
    summary: { items: { [custom.id]: { ...base, target: null, usable: 0, state: "needs_check" } } } }, escape, [custom]);
  assert.ok(grid.includes(context.customIcon), "custom items use the generic custom icon");
  assert.match(grid, /캠핑용 랜턴/);
  const customCat = context.optCats.find((cat) => cat.id === "custom");
  assert.ok(customCat.match(custom) && !customCat.match({ id: "radio" }), "the 직접 추가 filter selects only custom items");
}
console.log("text filter and custom items passed");

// Dashboard settings (gear): title, nickname, hidden panels, bounded numbers.
{
  const defaults = context.displayOf({});
  assert.equal(defaults.title, "우리 집 비축 관리");
  assert.equal([defaults.show_survival, defaults.show_clock, defaults.show_rank, defaults.show_missions, defaults.show_expiring].join(","), "true,true,true,true,true");
  const repaired = context.displayOf({ display: { title: "<img src=x>민준이네", nickname: "가".repeat(30), show_rank: false, show_clock: "no" } });
  assert.equal(repaired.title, "img src=x민준이네", "markup characters never reach the title");
  assert.equal(repaired.nickname.length, 20);
  assert.equal([repaired.show_rank, repaired.show_clock].join(","), "false,true", "only real false hides a panel");
  assert.equal(context.boundedInt("4", 1, 99), 4);
  for (const bad of ["0", "100", "2.5", "-1", "", "abc", "1e2", " "]) assert.equal(context.boundedInt(bad, 1, 99), null, bad);
  assert.equal(context.boundedInt("7", 7, 365), 7);
  assert.equal(context.boundedInt("366", 7, 365), null);

  const shown = new context.TestCard();
  shown.shadowRoot = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  shown._snapshot = { ...snapshot(base), display: { title: "민준이네 <b>비상창고</b>", nickname: "민준이네", show_survival: false,
    show_clock: false, show_rank: false, show_missions: false, show_expiring: false } };
  shown._render();
  const html = shown.shadowRoot.innerHTML;
  assert.match(html, /<h2>민준이네 b비상창고\/b<\/h2>/);
  assert.match(html, /🏠 민준이네/);
  assert.doesNotMatch(html, /class="survival-chip"/, "water/food days can be hidden");
  assert.match(html, /class="atmosphere no-clock"/);
  assert.doesNotMatch(html, /class="stock-rank/, "rank can be hidden");
  assert.doesNotMatch(html, /mission-panel/, "quests can be hidden");
  assert.match(html, /id="open-settings"/);
  shown._openSettings();
  const dialog = shown.shadowRoot.innerHTML;
  assert.match(dialog, /id="settings-editor"/);
  assert.match(dialog, /id="set-people"[^>]*min="1" max="99"/);
  assert.match(dialog, /id="set-days"[^>]*min="7" max="365"/);
  assert.match(dialog, /data-toggle="show_survival" >/, "a hidden panel starts unchecked");
  shown._settingsDraft = null;

  const plain = new context.TestCard();
  plain.shadowRoot = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  plain._snapshot = snapshot(base);
  plain._render();
  assert.match(plain.shadowRoot.innerHTML, /<h2>우리 집 비축 관리<\/h2>/, "older servers without display settings keep the default title");
  assert.match(plain.shadowRoot.innerHTML, /class="survival-chip"/);
}
console.log("dashboard settings passed");

{
  // Demo mode: every catalog item is shown stocked to target, and nothing can be written.
  const live = {
    catalog, items: {}, revision: 7, today: "2026-11-18", household_size: 4, default_review_interval_days: 90,
    summary: { shortage_count: 1, needs_check_count: catalog.length - 1, expiring_count: 0, items: Object.fromEntries(catalog.map((entry) => [entry.id, {
      state: "needs_check", usable: 0, target: entry.id === "drinking-water" ? 24000 : null,
      recommended_target: entry.id === "drinking-water" ? 24000 : null, confirmed: false, verified_on: null, stale: true,
      expiring_quantity: 0, expired_quantity: 0, unknown_date_quantity: 0,
    }])) },
  };
  const before = JSON.stringify(live);
  const demo = context.krDemoSnapshot(live);
  assert.equal(JSON.stringify(live), before, "the live snapshot is never modified");
  assert.equal(context.readyItems(demo).length, catalog.length, "every item is ready in the demo");
  assert.equal(context.stockScore(demo), 100);
  assert.deepEqual([demo.summary.shortage_count, demo.summary.needs_check_count, demo.summary.expiring_count], [0, 0, 0]);
  assert.equal(demo.items["drinking-water"].lots[0].bottle_count, 12);
  assert.ok(catalog.every((entry) => (entry.date_kind === "expiry") === Boolean(demo.items[entry.id].lots[0].expires_on)));

  const card = new context.TestCard();
  card.shadowRoot = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  card._live = live;
  card._snapshot = live;
  card._render();
  assert.match(card.shadowRoot.innerHTML, /id="toggle-demo" aria-pressed="false"/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /demo-banner"/);
  card._toggleDemo();
  assert.match(card.shadowRoot.innerHTML, /id="toggle-demo" aria-pressed="true"/);
  assert.match(card.shadowRoot.innerHTML, /class="demo-banner"/);
  card._edit(catalog[0], false);
  assert.equal(card._draft, null, "editing is blocked in the demo");
  card._openSettings();
  assert.equal(card._settingsDraft, null, "settings are blocked in the demo");
  assert.rejects(card._call("set_item", {}), /read-only/);
  card._message = "";
  card._toggleDemo();
  assert.equal(card._snapshot, live, "leaving the demo restores the live snapshot");
  assert.doesNotMatch(card.shadowRoot.innerHTML, /demo-banner"/);
}
console.log("demo mode passed");

{
  // Every catalog item has its own 3D model, so none falls back to the plain crate.
  const three = fs.readFileSync(path.join(__dirname, "../custom_components/kr_survival_kit/www/kr-warehouse-3d.js"), "utf8");
  const shapes = three.slice(three.indexOf("const SHAPES = {"), three.indexOf("function batteryTray"));
  const shaped = new Set([...shapes.matchAll(/^ {2}"?([a-z0-9-]+)"?: \(/gm)].map((match) => match[1]));
  assert.deepEqual(catalog.filter((entry) => !shaped.has(entry.id)).map((entry) => entry.id), []);
}
console.log("3D model coverage passed");
