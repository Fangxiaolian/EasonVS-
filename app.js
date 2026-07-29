/*
THESIS: Two complete artist leagues create ranked top hundreds before one shared crossover ladder.
OWN-WORLD: Neutral control-desk surfaces, album artwork, cobalt playback, signal-red decisions.
STORY: Resolve versions once, complete a balanced four-choice league, then compare matching ranks.
FIRST VIEWPORT: Both artist entrances and the locked crossover gate make the full journey legible.
FORM: Operate-mode dual board with persistent league state, variable song grids, and a result ledger.
*/

"use strict";

const STORAGE_KEY = "duo-artist-balanced-league-v5";
const ARTISTS = {
  eason: { key: "eason", name: "陈奕迅", file: "eason-catalog.json", rounds: 2 },
  tao: { key: "tao", name: "陶喆", file: "tao-zhe-catalog.json", rounds: 3 }
};
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
let catalogs = {};
let state = null;
let activeArtist = null;
let selectedSongId = null;
let activePreviewId = null;
let libraryFilter = "all";
let toastTimer = null;

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
function escapeAttr(value) { return escapeHtml(value); }
function editionLabel(song) { return ({ live: "现场版", special: "特别版", single: "单曲", studio: "录音室版" }[song.edition] || song.edition || "曲目"); }
function songById(artist, id) { return catalogs[artist]?.byId.get(String(id)); }
function showToast(message) { const toast = $("#toast"); toast.textContent = message; toast.classList.add("visible"); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600); }
function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { showToast("当前浏览器无法保存进度"); } }
function loadState() { try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); return saved?.schema === 5 ? saved : null; } catch { return null; } }
function newState() { return { schema: 5, selections: { eason: null, tao: null }, crossover: null }; }

function isMedley(title) { return /串烧|串燒|组曲|組曲|medley|\/.*\//i.test(String(title)); }
function stripVersionDetails(title) {
  const detailWords = /live|concert|remix|reimagined|remaster|version|bonus|acoustic|demo|air|night|现场|現場|演唱会|演唱會|重制|重製|混音|重唱|重新演绎|重新演繹|电影|電影|主题曲|主題曲|动画|動畫|电视剧|電視劇|from/i;
  const languageWords = /国语|國語|粤语|粵語|mandarin|cantonese/i;
  let value = String(title || "").normalize("NFKC").toLowerCase();
  value = value.replace(/\(([^)]*)\)/g, (full, inner) => detailWords.test(inner) && !languageWords.test(inner) ? "" : full);
  value = value.replace(/\[([^\]]*)\]/g, (full, inner) => detailWords.test(inner) && !languageWords.test(inner) ? "" : full);
  value = value
    .replace(/\s+(?:live|remix|reimagined|remastered?|acoustic|demo|air)(?:\s+version)?\s*$/gi, "")
    .replace(/\s+(?:现场版|現場版|重制版|重製版|混音版|重唱版)\s*$/gi, "")
    .replace(/\s*[-–—]\s*(?:live|remix|reimagined|remastered?|version).*$/gi, "")
    .replace(/\s*\d{4}\s*(?:重唱|重制|重製)版\s*$/gi, "");
  return value.trim();
}
function familyKey(title) {
  const medley = isMedley(title);
  const stripped = stripVersionDetails(title).replace(/[^\p{L}\p{N}]+/gu, "");
  if (medley) return `medley:${stripped}`;
  return stripped;
}
function displayBaseTitle(title) { return stripVersionDetails(title).replace(/^\s+|\s+$/g, "") || title; }
function liveTitleKey(title) {
  return String(title || "").normalize("NFKC").toLowerCase()
    .replace(/\s*\([^)]*live[^)]*\)\s*$/i, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}
function isDuoDuplicateSource(track, allTracks) {
  if (!/^Eason Chan Duo Concert 2010, Vol\./i.test(String(track.album || ""))) return false;
  const key = liveTitleKey(track.title);
  return allTracks.some(candidate => candidate.album === "陳奕迅2010 Duo演唱會" && liveTitleKey(candidate.title) === key);
}
function isPlainSingleDuplicate(track, allTracks) {
  if (track.edition !== "single") return false;
  if (/(live|remix|reimagined|remaster|acoustic|demo|air|version|现场|現場|混音|重制|重製|重唱|重新演绎|重新演繹|国语|國語|粤语|粵語)/i.test(String(track.title || ""))) return false;
  const key = liveTitleKey(track.title);
  return allTracks.some(candidate => candidate.edition === "studio" && liveTitleKey(candidate.title) === key);
}
function isPureMusicTrack(track) { return /纯音乐|純音樂/i.test(String(track.title || "")); }
function eligibleTracks(data) {
  return data.tracks
    .filter(track => !isDuoDuplicateSource(track, data.tracks))
    .filter(track => !isPlainSingleDuplicate(track, data.tracks))
    .filter(track => !isPureMusicTrack(track))
    .filter(track => !/Overture|Talking/i.test(track.title))
    .map((track, index) => ({ ...track, id: String(track.trackId), seed: index, family: familyKey(track.title) }));
}

async function init() {
  try {
    for (const key of Object.keys(ARTISTS)) {
      const response = await fetch(ARTISTS[key].file, { cache: "no-store" });
      if (!response.ok) throw new Error(`${ARTISTS[key].name}曲库加载失败`);
      const data = await response.json();
      const tracks = eligibleTracks(data);
      catalogs[key] = { tracks, byId: new Map(tracks.map(song => [song.id, song])) };
    }
    state = loadState() || newState();
    renderArtWall();
    bindEvents();
    $("#loadingScreen").classList.add("hidden");
    showView("home");
  } catch (error) {
    $("#loadingScreen").innerHTML = `<div class="loading-copy"><h2>曲库加载失败</h2><p>${escapeHtml(error.message)}。请通过本地服务器打开页面。</p></div>`;
  }
}

function renderArtWall() {
  for (const key of Object.keys(ARTISTS)) {
    const covers = catalogs[key].tracks.filter(song => song.cover).slice(0, 6);
    $(`#${key}Art`).innerHTML = covers.map(song => `<img src="${escapeAttr(song.cover)}" alt="" loading="lazy">`).join("");
    $(`#${key}PoolCount`).textContent = catalogs[key].tracks.length;
  }
}

function createSelection(key) {
  const groups = new Map();
  const draw = shuffle(catalogs[key].tracks);
  draw.forEach(song => {
    if (!groups.has(song.family)) groups.set(song.family, []);
    groups.get(song.family).push(song.id);
  });
  const versionPlans = [];
  const representatives = [];
  groups.forEach(ids => {
    if (ids.length === 1) representatives.push(ids[0]);
    else versionPlans.push({ family: songById(key, ids[0]).family, label: displayBaseTitle(songById(key, ids[0]).title), ids });
  });
  versionPlans.sort((a, b) => Math.min(...a.ids.map(id => songById(key, id).seed)) - Math.min(...b.ids.map(id => songById(key, id).seed)));
  return {
    artist: key,
    phase: versionPlans.length ? "version" : "league",
    versionPlans,
    versionIndex: 0,
    representatives,
    league: null,
    ranked: [],
    decisions: []
  };
}
function ensureSelection(key) {
  if (!state.selections[key]) {
    state.selections[key] = createSelection(key);
    if (state.selections[key].phase === "league") setupLeague(state.selections[key]);
    saveState();
  }
  return state.selections[key];
}
function selectionComplete(key) { return state.selections[key]?.phase === "complete"; }

function groupSizes(total) {
  const sizes = [];
  const remainder = total % 4;
  let fours = Math.floor(total / 4);
  if (remainder === 0) return Array(fours).fill(4);
  if (remainder === 1 && total >= 9) { fours -= 2; sizes.push(...Array(fours).fill(4), 3, 3, 3); return sizes; }
  if (remainder === 2 && total >= 6) { fours -= 1; sizes.push(...Array(fours).fill(4), 3, 3); return sizes; }
  sizes.push(...Array(fours).fill(4));
  if (remainder) sizes.push(remainder);
  return sizes;
}
function rankingBlocks(order, targetSize = 40) {
  const blocks = [];
  for (let index = 0; index < order.length; index += targetSize) blocks.push(order.slice(index, index + targetSize));
  if (blocks.length > 1 && blocks.at(-1).length < 3) blocks.at(-2).push(...blocks.pop());
  return blocks;
}
function emptyStats(ids) {
  return Object.fromEntries(ids.map(id => [id, { points: 0, wins: 0, appearances: 0, rating: 1500, opponents: [], scheduleSum: 0, scheduleCount: 0, lastFacedTop3: false }]));
}
function opponentStrength(selection, id) {
  const stats = selection.league.stats[id];
  if (!stats.opponents.length) return 1500;
  return stats.opponents.reduce((sum, opponentId) => sum + selection.league.stats[opponentId].rating, 0) / stats.opponents.length;
}
function rankingOrder(selection) {
  return [...selection.representatives].sort((a, b) => {
    const left = selection.league.stats[a]; const right = selection.league.stats[b];
    return right.points - left.points || right.rating - left.rating || right.wins - left.wins || opponentStrength(selection, b) - opponentStrength(selection, a) || songById(selection.artist, a).seed - songById(selection.artist, b).seed;
  });
}
function pairCost(selection, group, top3, top10) {
  let cost = 0;
  let top10Count = 0;
  group.forEach(id => { if (top10.has(id)) top10Count += 1; });
  if (top10Count > 2) cost += (top10Count - 2) * 10000000;
  for (let i = 0; i < group.length; i += 1) {
    for (let j = i + 1; j < group.length; j += 1) {
      const a = group[i]; const b = group[j];
      const aStats = selection.league.stats[a]; const bStats = selection.league.stats[b];
      if (aStats.opponents.includes(b)) cost += 1000000000;
      if (top3.has(a) && top3.has(b)) cost += 100000000;
      if ((aStats.lastFacedTop3 && top3.has(b)) || (bStats.lastFacedTop3 && top3.has(a))) cost += 50000000;
      const aDebt = aStats.scheduleCount ? aStats.scheduleSum / aStats.scheduleCount - 1500 : 0;
      const bDebt = bStats.scheduleCount ? bStats.scheduleSum / bStats.scheduleCount - 1500 : 0;
      cost += Math.abs(aDebt + bDebt) * 0.05;
    }
  }
  return cost;
}
function hardGroupValid(selection, group, top3, top10) {
  if (group.filter(id => top3.has(id)).length > 1 || group.filter(id => top10.has(id)).length > 2) return false;
  for (let i = 0; i < group.length; i += 1) {
    for (let j = i + 1; j < group.length; j += 1) {
      if (selection.league.stats[group[i]].opponents.includes(group[j])) return false;
    }
  }
  return true;
}
function repairRematches(selection, groups, top3, top10) {
  const result = groups.map(group => [...group]);
  for (let pass = 0; pass < 100; pass += 1) {
    let repaired = false;
    for (let leftIndex = 0; leftIndex < result.length && !repaired; leftIndex += 1) {
      const left = result[leftIndex];
      for (let songIndex = 0; songIndex < left.length && !repaired; songIndex += 1) {
        const song = left[songIndex];
        const hasRematch = left.some(other => other !== song && selection.league.stats[song].opponents.includes(other));
        if (!hasRematch) continue;
        for (let rightIndex = 0; rightIndex < result.length && !repaired; rightIndex += 1) {
          if (rightIndex === leftIndex) continue;
          const right = result[rightIndex];
          for (let candidateIndex = 0; candidateIndex < right.length; candidateIndex += 1) {
            const candidate = right[candidateIndex];
            const nextLeft = [...left]; const nextRight = [...right];
            nextLeft[songIndex] = candidate; nextRight[candidateIndex] = song;
            if (hardGroupValid(selection, nextLeft, top3, top10) && hardGroupValid(selection, nextRight, top3, top10)) {
              result[leftIndex] = nextLeft; result[rightIndex] = nextRight; repaired = true; break;
            }
          }
        }
      }
    }
    if (!repaired) break;
    if (result.every(group => hardGroupValid(selection, group, top3, top10))) break;
  }
  return result;
}
function exactNoRematchBlock(selection, block, sizes, top3, top10) {
  const groups = sizes.map(() => []);
  const remaining = new Set(block);
  let visits = 0;
  function eligibleGroups(id) {
    const choices = [];
    let firstEmpty = -1;
    groups.forEach((group, index) => {
      if (group.length >= sizes[index]) return;
      if (!group.length) {
        if (firstEmpty < 0) firstEmpty = index;
        else return;
      }
      if (hardGroupValid(selection, [...group, id], top3, top10)) choices.push(index);
    });
    return choices.sort((a, b) => pairCost(selection, [...groups[a], id], top3, top10) - pairCost(selection, [...groups[b], id], top3, top10));
  }
  function place() {
    visits += 1;
    if (visits > 5000000) return false;
    if (!remaining.size) return true;
    let chosen = null; let choices = null;
    for (const id of remaining) {
      const available = eligibleGroups(id);
      if (!available.length) return false;
      if (!choices || available.length < choices.length) { chosen = id; choices = available; }
    }
    remaining.delete(chosen);
    for (const groupIndex of choices) {
      groups[groupIndex].push(chosen);
      if (place()) return true;
      groups[groupIndex].pop();
    }
    remaining.add(chosen);
    return false;
  }
  return place() ? groups : null;
}
function bestBalancedBlock(selection, block, round, top3, top10) {
  const sizes = groupSizes(block.length);
  if (sizes.length === 1) return [block];
  const groupCount = sizes.length;
  let best = null;
  let bestCost = Infinity;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const pots = [];
    let cursor = 0;
    const maxSize = Math.max(...sizes);
    for (let potIndex = 0; potIndex < maxSize; potIndex += 1) {
      const remaining = block.length - cursor;
      const slots = sizes.filter(size => size > potIndex).length;
      const take = Math.min(slots, remaining);
      const pot = block.slice(cursor, cursor + take);
      cursor += take;
      pots.push(attempt === 0 ? pot : shuffle(pot));
    }
    const groups = sizes.map(() => []);
    pots.forEach((pot, potIndex) => {
      const direction = (potIndex + round + attempt) % 2 === 0 ? 1 : -1;
      pot.forEach((id, index) => {
        const groupIndex = direction === 1 ? index : groupCount - 1 - index;
        if (groupIndex >= 0 && groups[groupIndex].length < sizes[groupIndex]) groups[groupIndex].push(id);
      });
    });
    const assigned = new Set(groups.flat());
    block.filter(id => !assigned.has(id)).forEach(id => {
      const target = groups.findIndex((group, index) => group.length < sizes[index]);
      groups[target].push(id);
    });
    const cost = groups.reduce((sum, group) => sum + pairCost(selection, group, top3, top10), 0);
    if (cost < bestCost) { best = groups; bestCost = cost; }
    if (cost === 0) break;
  }
  const repaired = repairRematches(selection, best, top3, top10);
  if (repaired.every(group => hardGroupValid(selection, group, top3, top10))) return repaired;
  return exactNoRematchBlock(selection, block, sizes, top3, top10) || repaired;
}
function buildLeagueRoundAttempt(selection, round) {
  if (round === 1) {
    const draw = shuffle(selection.representatives);
    const sizes = groupSizes(draw.length);
    const groups = [];
    let cursor = 0;
    sizes.forEach(size => { groups.push(draw.slice(cursor, cursor + size)); cursor += size; });
    return groups;
  }
  const order = rankingOrder(selection);
  const top3 = new Set(order.slice(0, 3));
  const top10 = new Set(order.slice(0, 10));
  const groups = [];
  rankingBlocks(order).forEach(block => groups.push(...bestBalancedBlock(selection, block, round, top3, top10)));
  return repairRematches(selection, groups, top3, top10);
}
function buildLeagueRound(selection, round) {
  if (round === 1) return buildLeagueRoundAttempt(selection, round);
  const order = rankingOrder(selection);
  const top3 = new Set(order.slice(0, 3));
  const top10 = new Set(order.slice(0, 10));
  let fallback = null;
  let fallbackViolations = Infinity;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const groups = buildLeagueRoundAttempt(selection, round);
    const violations = groups.filter(group => !hardGroupValid(selection, group, top3, top10)).length;
    if (!violations) return groups;
    if (violations < fallbackViolations) { fallback = groups; fallbackViolations = violations; }
  }
  return fallback;
}
function setupLeague(selection) {
  selection.phase = "league";
  selection.league = {
    round: 1,
    totalRounds: ARTISTS[selection.artist].rounds,
    stats: emptyStats(selection.representatives),
    groups: [],
    groupIndex: 0
  };
  selection.league.groups = buildLeagueRound(selection, 1);
}
function currentContest(selection) {
  if (selection.phase === "version") {
    const plan = selection.versionPlans[selection.versionIndex];
    return plan ? { type: "version", ids: plan.ids, label: `${plan.label} · 版本代表赛` } : null;
  }
  if (selection.phase === "league") {
    const ids = selection.league.groups[selection.league.groupIndex];
    return ids ? { type: "league", ids, label: `第 ${selection.league.round} 轮 · 第 ${selection.league.groupIndex + 1} 组` } : null;
  }
  return null;
}

function enterSelection(key) {
  stopPreview();
  const selection = ensureSelection(key);
  activeArtist = key;
  selectedSongId = null;
  showView("selection");
}
function selectedChoiceId() {
  const [artist, id] = String(selectedSongId || "").split(":");
  return artist === activeArtist ? id : null;
}
function updateLeagueResult(selection, group, winnerId) {
  const stats = selection.league.stats;
  const preRatings = Object.fromEntries(group.map(id => [id, stats[id].rating]));
  const orderBefore = rankingOrder(selection);
  const top3 = new Set(orderBefore.slice(0, 3));
  group.forEach(id => {
    const opponents = group.filter(otherId => otherId !== id);
    stats[id].appearances += 1;
    stats[id].opponents.push(...opponents);
    stats[id].scheduleSum += opponents.reduce((sum, opponentId) => sum + preRatings[opponentId], 0) / opponents.length;
    stats[id].scheduleCount += 1;
    stats[id].lastFacedTop3 = opponents.some(opponentId => top3.has(opponentId));
  });
  stats[winnerId].wins += 1;
  stats[winnerId].points += 3;
  group.filter(id => id !== winnerId).forEach(loserId => {
    const expected = 1 / (1 + 10 ** ((preRatings[loserId] - preRatings[winnerId]) / 400));
    const delta = (48 / (group.length - 1)) * (1 - expected);
    stats[winnerId].rating += delta;
    stats[loserId].rating -= delta;
  });
}
function finishSelection(selection) {
  selection.ranked = rankingOrder(selection).slice(0, 100);
  selection.phase = "complete";
  activeArtist = null;
  selectedSongId = null;
  saveState();
  showView("home");
  showToast(`${ARTISTS[selection.artist].name}前百已完成`);
}
function confirmSelection() {
  const selection = state.selections[activeArtist];
  const contest = currentContest(selection);
  const winnerId = selectedChoiceId();
  if (!contest || !winnerId || !contest.ids.includes(winnerId)) return;
  if (contest.type === "version") {
    const plan = selection.versionPlans[selection.versionIndex];
    selection.representatives.push(winnerId);
    selection.decisions.push({ type: "version", label: plan.label, candidateIds: [...plan.ids], winnerId });
    selection.versionIndex += 1;
    if (selection.versionIndex >= selection.versionPlans.length) setupLeague(selection);
  } else {
    updateLeagueResult(selection, contest.ids, winnerId);
    selection.decisions.push({ type: "league", round: selection.league.round, group: selection.league.groupIndex + 1, candidateIds: [...contest.ids], winnerId });
    selection.league.groupIndex += 1;
    if (selection.league.groupIndex >= selection.league.groups.length) {
      if (selection.league.round >= selection.league.totalRounds) { finishSelection(selection); return; }
      selection.league.round += 1;
      selection.league.groupIndex = 0;
      selection.league.groups = buildLeagueRound(selection, selection.league.round);
    }
  }
  selectedSongId = null;
  saveState();
  renderSelection();
}

function beginCrossover() {
  if (!selectionComplete("eason") || !selectionComplete("tao")) return;
  if (!state.crossover) state.crossover = { rank: 100, decisions: [], scores: { eason: 0, tao: 0 } };
  selectedSongId = null;
  showView(state.crossover.rank < 1 ? "result" : "crossover");
}
function currentCrossPair() {
  const rank = state.crossover.rank;
  return { eason: state.selections.eason.ranked[rank - 1], tao: state.selections.tao.ranked[rank - 1] };
}
function confirmCrossover() {
  if (!selectedSongId || !state.crossover) return;
  const [winner] = selectedSongId.split(":");
  if (!ARTISTS[winner]) return;
  const pair = currentCrossPair();
  state.crossover.decisions.push({ rank: state.crossover.rank, easonId: pair.eason, taoId: pair.tao, winner });
  state.crossover.scores[winner] += 1;
  state.crossover.rank -= 1;
  selectedSongId = null;
  saveState();
  showView(state.crossover.rank < 1 ? "result" : "crossover");
}

function songCard(artist, song, extra = "") {
  const selected = selectedSongId === `${artist}:${song.id}`;
  return `<article class="song-card ${selected ? "selected" : ""}"><button class="card-select" type="button" data-song-id="${escapeAttr(song.id)}" data-artist="${artist}" aria-pressed="${selected}"><div class="cover-frame">${song.cover ? `<img class="cover-art" src="${escapeAttr(song.cover)}" alt="${escapeAttr(song.title)}封面" loading="lazy">` : ""}<span class="selection-badge">✓</span></div><div class="card-copy"><div class="edition-line"><span>${escapeHtml(ARTISTS[artist].name)} · ${escapeHtml(editionLabel(song))}</span><span>${escapeHtml(extra)}</span></div><h3>${escapeHtml(song.title)}</h3><p>${escapeHtml(song.album || "未标注专辑")} · ${song.year || ""}</p></div></button><div class="card-actions"><button class="preview-button" type="button" data-preview-id="${escapeAttr(song.id)}" data-preview-artist="${artist}" ${song.preview ? "" : "disabled"}>${song.preview ? "▶ 试听" : "暂无试听"}</button>${song.storeUrl ? `<a class="store-link" href="${escapeAttr(song.storeUrl)}" target="_blank" rel="noreferrer" aria-label="打开 Apple Music">↗</a>` : ""}</div></article>`;
}
function bindCards(root) {
  root.querySelectorAll(".card-select").forEach(button => button.addEventListener("click", () => {
    selectedSongId = `${button.dataset.artist}:${button.dataset.songId}`;
    renderActiveStage();
  }));
  root.querySelectorAll(".preview-button").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); togglePreview(button.dataset.previewArtist, button.dataset.previewId); }));
  root.querySelectorAll("img.cover-art").forEach(img => img.addEventListener("error", () => img.closest(".cover-frame")?.classList.add("cover-missing"), { once: true }));
}

function renderSelection() {
  const selection = state.selections[activeArtist];
  if (selection?.phase === "complete") return renderCompletedSelection(selection);
  const contest = currentContest(selection);
  if (!contest) return;
  const isVersion = contest.type === "version";
  const completed = isVersion ? selection.versionIndex : (selection.league.round - 1) * selection.league.groups.length + selection.league.groupIndex;
  const total = isVersion ? selection.versionPlans.length : selection.league.totalRounds * selection.league.groups.length;
  $("#selectionArtist").textContent = ARTISTS[activeArtist].name;
  $("#selectionStatus").textContent = isVersion ? "同名版本代表赛" : "均衡积分赛";
  $("#selectionCount").textContent = completed;
  $("#selectionCount").nextElementSibling.textContent = `/ ${total}`;
  $("#selectionPhase").textContent = isVersion ? "版本定胜负" : `第 ${selection.league.round} / ${selection.league.totalRounds} 轮`;
  $("#selectionKicker").textContent = isVersion ? "ONE MATCH / ONE VERSION" : "BALANCED SWISS LEAGUE";
  $("#selectionTitle").textContent = isVersion ? `${contest.ids.length} 个版本，一次选定代表` : "四首一组，只选本场最想留下的歌";
  $("#selectionRule").textContent = isVersion
    ? "只比较同一首歌的现场、Remix、Reimagined、Remastered 等正式版本；国语与粤语改编各自独立参赛。"
    : "每首歌每轮恰好出场一次；不重复对手，前三分开，前十每组最多两首，赛程强度自动补偿。";
  $("#selectionNumber").textContent = String(completed + 1).padStart(3, "0");
  $("#selectionTotal").textContent = ` / ${total}`;
  $("#selectionProgress").style.transform = `scaleX(${total ? completed / total : 0})`;
  $("#selectionGrid").className = `song-grid ${isVersion ? "version-grid" : contest.ids.length === 3 ? "size-3" : "league-grid"}`;
  $("#selectionGrid").innerHTML = contest.ids.map(id => songCard(activeArtist, songById(activeArtist, id), isVersion ? "版本候选" : contest.label)).join("");
  bindCards($("#selectionGrid"));
  $("#selectionHint").textContent = selectedSongId ? "已选择，确认后进入下一场" : isVersion ? "选择唯一代表版本" : "选择本组胜者";
  $("#selectionConfirm").textContent = isVersion ? "确认代表版本" : "确认本场胜者";
  $("#selectionConfirm").disabled = !selectedSongId;
}

function renderCompletedSelection(selection) {
  $("#selectionArtist").textContent = ARTISTS[activeArtist].name;
  $("#selectionStatus").textContent = "个人前百已完成";
  $("#selectionCount").textContent = "100";
  $("#selectionCount").nextElementSibling.textContent = "/ 100";
  $("#selectionPhase").textContent = "最终排名";
  $("#selectionKicker").textContent = "YOUR TOP 100";
  $("#selectionTitle").textContent = `${ARTISTS[activeArtist].name}个人前百`;
  $("#selectionRule").textContent = "排名由积分表现、胜场、对手强度和初始顺序依次决定。完成另一位歌手后，即可开始同名次对位赛。";
  $("#selectionNumber").textContent = "100";
  $("#selectionTotal").textContent = " 首";
  $("#selectionProgress").style.transform = "scaleX(1)";
  $("#selectionGrid").className = "ranking-list";
  $("#selectionGrid").innerHTML = selection.ranked.map((id, index) => {
    const song = songById(activeArtist, id);
    return `<article class="ranking-row"><strong>${String(index + 1).padStart(3, "0")}</strong><div class="ranking-cover">${song.cover ? `<img src="${escapeAttr(song.cover)}" alt="" loading="lazy">` : ""}</div><div><h3>${escapeHtml(song.title)}</h3><p>${escapeHtml(song.album || "未标注专辑")} · ${escapeHtml(editionLabel(song))}</p></div><button class="preview-button" type="button" data-preview-id="${escapeAttr(song.id)}" data-preview-artist="${activeArtist}" ${song.preview ? "" : "disabled"}>${song.preview ? "▶ 试听" : "暂无试听"}</button></article>`;
  }).join("");
  bindCards($("#selectionGrid"));
  $("#selectionHint").textContent = "这张前百榜已锁定";
  $("#selectionConfirm").textContent = "已完成";
  $("#selectionConfirm").disabled = true;
}

function renderCrossover() {
  if (!state.crossover || state.crossover.rank < 1) return renderResult();
  const pair = currentCrossPair();
  const cross = state.crossover;
  $("#crossEasonScore").textContent = cross.scores.eason;
  $("#crossTaoScore").textContent = cross.scores.tao;
  $("#crossRankLabel").textContent = `RANK ${cross.rank}`;
  $("#crossNumber").textContent = `${String(101 - cross.rank).padStart(2, "0")} / 100`;
  $("#crossProgress").style.transform = `scaleX(${(100 - cross.rank) / 100})`;
  $("#crossoverGrid").innerHTML = songCard("eason", songById("eason", pair.eason), `第 ${cross.rank} 名`) + songCard("tao", songById("tao", pair.tao), `第 ${cross.rank} 名`);
  bindCards($("#crossoverGrid"));
  $("#crossHint").textContent = selectedSongId ? "已选择本场胜者" : "选择本场胜者";
  $("#crossConfirm").disabled = !selectedSongId;
}
function renderResult() {
  const cross = state.crossover;
  if (!cross) return;
  const winner = cross.scores.eason === cross.scores.tao ? "平局" : cross.scores.eason > cross.scores.tao ? "陈奕迅" : "陶喆";
  $("#resultTitle").textContent = winner;
  $("#resultMeta").textContent = winner === "平局" ? "100 场对位后，两张榜单各赢 50 场。" : `赢下 ${Math.max(cross.scores.eason, cross.scores.tao)} 场对位，成为双歌手杯冠军。`;
  $("#resultEasonScore").textContent = cross.scores.eason;
  $("#resultTaoScore").textContent = cross.scores.tao;
  const winnerKey = winner === "陈奕迅" ? "eason" : "tao";
  const cover = winner === "平局" ? null : songById(winnerKey, state.selections[winnerKey].ranked[0])?.cover;
  $("#resultArt").style.backgroundImage = cover ? `url("${cover}")` : "none";
  $("#resultTable").innerHTML = [...cross.decisions].sort((a, b) => a.rank - b.rank).map(item => `<div class="result-row"><span>第 ${item.rank} 名</span><strong>${escapeHtml(songById("eason", item.easonId)?.title)}</strong><b class="${item.winner === "eason" ? "winner-eason" : "winner-tao"}">${item.winner === "eason" ? "陈奕迅胜" : "陶喆胜"}</b><strong>${escapeHtml(songById("tao", item.taoId)?.title)}</strong></div>`).join("");
}
function renderHome() {
  for (const key of Object.keys(ARTISTS)) {
    const selection = state.selections[key];
    const button = $(`#enter${key[0].toUpperCase()}${key.slice(1)}`);
    button.innerHTML = selectionComplete(key) ? "查看个人前百 <span>→</span>" : selection ? `继续${ARTISTS[key].name}赛程 <span>→</span>` : `进入${ARTISTS[key].name}榜单 <span>→</span>`;
  }
  const easonDone = selectionComplete("eason"); const taoDone = selectionComplete("tao");
  $("#homeProgress").textContent = `${easonDone ? "陈奕迅前百已完成" : "陈奕迅待完成"} · ${taoDone ? "陶喆前百已完成" : "陶喆待完成"}`;
  $("#crossoverButton").disabled = !(easonDone && taoDone);
  $("#crossoverButton").textContent = easonDone && taoDone ? "进入 100 场对决 →" : "前百未完成";
}

function renderLibrary() {
  const query = $("#librarySearch").value.trim().toLowerCase();
  let entries = Object.keys(ARTISTS).filter(key => libraryFilter === "all" || libraryFilter === key).flatMap(key => catalogs[key].tracks.map(song => ({ key, song })));
  entries = entries.filter(({ key, song }) => !query || `${ARTISTS[key].name} ${song.title} ${song.album}`.toLowerCase().includes(query));
  $("#libraryCount").textContent = `显示 ${entries.length} 首正式发行曲目`;
  $("#libraryGrid").innerHTML = entries.slice(0, 240).map(({ key, song }) => `<article class="library-item"><div class="cover-frame">${song.cover ? `<img class="cover-art" src="${escapeAttr(song.cover)}" alt="${escapeAttr(song.title)}封面" loading="lazy">` : ""}</div><span>${escapeHtml(ARTISTS[key].name)} · ${escapeHtml(editionLabel(song))}</span><h3>${escapeHtml(song.title)}</h3><p>${escapeHtml(song.album || "")}</p><button class="preview-button" type="button" data-preview-id="${escapeAttr(song.id)}" data-preview-artist="${key}" ${song.preview ? "" : "disabled"}>${song.preview ? "▶ 试听" : "暂无试听"}</button></article>`).join("");
  bindCards($("#libraryGrid"));
}
function renderActiveStage() { if (activeArtist) renderSelection(); else if (state.crossover?.rank >= 1) renderCrossover(); }
function showView(view) {
  stopPreview();
  const views = { home: "#homeView", selection: "#selectionView", crossover: "#crossoverView", result: "#resultView", library: "#libraryView", rules: "#rulesView" };
  Object.entries(views).forEach(([key, selector]) => $(selector).classList.toggle("hidden", key !== view));
  $$(".tab-button").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  if (view === "home") renderHome();
  if (view === "selection") renderSelection();
  if (view === "crossover") renderCrossover();
  if (view === "result") renderResult();
  if (view === "library") renderLibrary();
}

function togglePreview(artist, id) {
  const song = songById(artist, id); if (!song?.preview) return;
  const audio = $("#audioPlayer");
  if (activePreviewId === `${artist}:${id}` && !audio.paused) { audio.pause(); activePreviewId = null; updatePreviewButtons(); return; }
  audio.src = song.preview; activePreviewId = `${artist}:${id}`;
  audio.play().then(updatePreviewButtons).catch(() => { activePreviewId = null; updatePreviewButtons(); });
  updatePreviewButtons();
}
function stopPreview() { const audio = $("#audioPlayer"); audio.pause(); audio.removeAttribute("src"); activePreviewId = null; updatePreviewButtons(); }
function updatePreviewButtons() { $$(".preview-button").forEach(button => { const playing = `${button.dataset.previewArtist}:${button.dataset.previewId}` === activePreviewId; button.classList.toggle("playing", playing); button.textContent = playing ? "■ 停止" : "▶ 试听"; }); $("#audioStopButton").disabled = !activePreviewId; }
function restartActiveSelection() { if (!activeArtist) return; state.selections[activeArtist] = null; state.crossover = null; saveState(); ensureSelection(activeArtist); selectedSongId = null; renderSelection(); showToast(`${ARTISTS[activeArtist].name}赛程已重新开始`); }
function exportAll() { const payload = { format: "duo-artist-balanced-league-v5", exportedAt: new Date().toISOString(), state }; const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "双歌手杯-完整选择记录.json"; link.click(); URL.revokeObjectURL(link.href); }

function bindEvents() {
  $("#enterEason").addEventListener("click", () => enterSelection("eason"));
  $("#enterTao").addEventListener("click", () => enterSelection("tao"));
  $("#selectionConfirm").addEventListener("click", confirmSelection);
  $("#crossConfirm").addEventListener("click", confirmCrossover);
  $("#crossoverButton").addEventListener("click", beginCrossover);
  $("#selectionRestartButton").addEventListener("click", restartActiveSelection);
  $("#backHomeButton").addEventListener("click", () => { activeArtist = null; selectedSongId = null; showView("home"); });
  $("#homeButton").addEventListener("click", () => { activeArtist = null; selectedSongId = null; showView("home"); });
  $("#resultHomeButton").addEventListener("click", () => showView("home"));
  $("#exportButton").addEventListener("click", exportAll);
  $("#audioStopButton").addEventListener("click", stopPreview);
  $("#audioPlayer").addEventListener("ended", () => { activePreviewId = null; updatePreviewButtons(); });
  $$(".tab-button").forEach(button => button.addEventListener("click", () => showView(button.dataset.view)));
  $("#librarySearch").addEventListener("input", renderLibrary);
  $("#libraryFilters").addEventListener("click", event => { const button = event.target.closest("button"); if (!button) return; libraryFilter = button.dataset.filter; $$("#libraryFilters button").forEach(item => item.classList.toggle("active", item === button)); renderLibrary(); });
}

init();
