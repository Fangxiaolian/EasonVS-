"use strict";

const fs = require("fs");
const vm = require("vm");
const path = require("path");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app.js"), "utf8")
  .replace(/init\(\);\s*$/, "globalThis.__league = { ARTISTS, eligibleTracks, familyKey, isDuoDuplicateSource, isPlainSingleDuplicate, isPureMusicTrack, createSelection, setupLeague, buildLeagueRound, updateLeagueResult, groupSizes, rankingBlocks };\n");
const sandbox = { console, Math, Map, Set, Object, String, Array, JSON };
vm.createContext(sandbox);
vm.runInContext(source, sandbox);

const api = sandbox.__league;
const languagePairs = [["十年", "明年今日"], ["爱情转移", "富士山下"], ["好久不见", "不如不见"], ["兄妹", "岁月如歌"], ["烟味", "裙下之臣"], ["红玫瑰", "白玫瑰"], ["白色球鞋", "粤语残片"], ["K歌之王", "K歌之王 (國)"]];
languagePairs.forEach(([mandarin, cantonese]) => {
  if (api.familyKey(mandarin) === api.familyKey(cantonese)) throw new Error(`language adaptations merged: ${mandarin} / ${cantonese}`);
});
if (api.familyKey("测试歌 (国语版)") === api.familyKey("测试歌 (粤语版)")) throw new Error("language suffixes merged");
const catalogs = {};
for (const key of Object.keys(api.ARTISTS)) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, api.ARTISTS[key].file), "utf8"));
  if (key === "eason") {
    const duplicateSourceCount = raw.tracks.filter(track => api.isDuoDuplicateSource(track, raw.tracks)).length;
    if (duplicateSourceCount !== 25) throw new Error(`expected 25 duplicate Duo tracks, got ${duplicateSourceCount}`);
    const plainSingleDuplicateCount = raw.tracks.filter(track => api.isPlainSingleDuplicate(track, raw.tracks)).length;
    if (plainSingleDuplicateCount < 1) throw new Error("expected duplicate plain single versions");
  }
  const tracks = api.eligibleTracks(raw);
  if (tracks.some(track => api.isPureMusicTrack(track))) throw new Error(`${key}: pure music track remained eligible`);
  catalogs[key] = { tracks, byId: new Map(tracks.map(song => [song.id, song])) };
}
vm.runInContext("catalogs = globalThis.__catalogs", sandbox, { filename: "catalog-fixture" });
sandbox.__catalogs = catalogs;

for (const key of Object.keys(api.ARTISTS)) {
  vm.runInContext("catalogs = globalThis.__catalogs", sandbox);
  const selection = api.createSelection(key);
  selection.versionPlans.forEach(plan => selection.representatives.push(plan.ids[0]));
  api.setupLeague(selection);
  const groupCounts = [];
  let repeatedPairs = 0;
  for (let round = 1; round <= selection.league.totalRounds; round += 1) {
    if (round > 1) selection.league.groups = api.buildLeagueRound(selection, round);
    const groups = selection.league.groups;
    const flat = groups.flat();
    if (flat.length !== selection.representatives.length || new Set(flat).size !== flat.length) throw new Error(`${key}: round ${round} assignment mismatch`);
    if (groups.some(group => group.length < 3 || group.length > 4)) throw new Error(`${key}: round ${round} contains a non 3/4-song group`);
    groups.forEach(group => {
      for (let i = 0; i < group.length; i += 1) for (let j = i + 1; j < group.length; j += 1) {
        if (selection.league.stats[group[i]].opponents.includes(group[j])) repeatedPairs += 1;
      }
      api.updateLeagueResult(selection, group, group[0]);
    });
    groupCounts.push(groups.length);
  }
  const appearances = Object.values(selection.league.stats).map(item => item.appearances);
  if (appearances.some(count => count !== selection.league.totalRounds)) throw new Error(`${key}: unequal appearances`);
  const largestVersionGroups = [...selection.versionPlans].sort((a, b) => b.ids.length - a.ids.length).slice(0, 8).map(plan => ({ label: plan.label, versions: plan.ids.length }));
  console.log(JSON.stringify({ artist: key, versions: catalogs[key].tracks.length, representatives: selection.representatives.length, versionBattles: selection.versionPlans.length, rounds: selection.league.totalRounds, groupsPerRound: groupCounts, repeatedPairs, largestVersionGroups }));
}
