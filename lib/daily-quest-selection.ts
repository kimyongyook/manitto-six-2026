import { randomInt } from "node:crypto";
import type { DailyQuestMetadata, DailyQuestMission } from "./daily-quest-catalog";
import type { ParticipantName } from "./shared";

// History resolves metadata by stable mission ID. Once an ID has been issued,
// keep its difficulty/mechanic classification stable; new classifications need
// a new versioned ID rather than silently changing the variety history.
export type DailyQuestMetadataMap = Readonly<Record<string, DailyQuestMetadata>>;
export interface DailyQuestEligibility {
  recipientNames?: readonly ParticipantName[];
  notBefore?: string;
  notAfter?: string;
  equivalenceKey: string;
  occasion?: string;
  paid?: boolean;
  photo?: boolean;
}
export type DailyQuestEligibilityMap = Readonly<Record<string, DailyQuestEligibility>>;
export interface DailyQuestSelectionContext {
  day: string;
  recipients: ReadonlyMap<ParticipantName, ParticipantName>;
  eligibility: DailyQuestEligibilityMap;
}
export interface DailyQuestHistory {
  name: ParticipantName;
  missionId: string;
  category: string;
  day: string;
  completed: boolean;
}
interface DailyQuestVariety {
  latestDifficulty?: DailyQuestMetadata["difficulty"];
  recentCategories: readonly string[];
  recentMechanics: readonly DailyQuestMetadata["mechanic"][];
}

/** Assignment history varies the next draw; completion never gates difficulty. */
function dailyQuestVariety(history: readonly DailyQuestHistory[], metadata: DailyQuestMetadataMap): DailyQuestVariety {
  const ordered = [...history].sort((a, b) => a.day.localeCompare(b.day));
  return {
    latestDifficulty: metadata[ordered.at(-1)?.missionId ?? ""]?.difficulty,
    recentCategories: ordered.slice(-2).reverse().map(entry => entry.category),
    recentMechanics: ordered.slice(-2).reverse().flatMap(entry => metadata[entry.missionId] ? [metadata[entry.missionId].mechanic] : []),
  };
}

function mixedDifficulty(
  available: ReadonlySet<DailyQuestMetadata["difficulty"]>,
  latest: DailyQuestMetadata["difficulty"] | undefined,
  draw: (maxExclusive: number) => number,
): DailyQuestMetadata["difficulty"] {
  const tickets: DailyQuestMetadata["difficulty"][] = [];
  for (const level of [1, 2, 3] as const) {
    if (!available.has(level)) continue;
    // Every available level remains possible, including on day one. Repeats
    // get fewer tickets, particularly consecutive high-effort assignments.
    const weight = latest === level ? (level === 3 ? 1 : 2) : 4;
    for (let index = 0; index < weight; index++) tickets.push(level);
  }
  return tickets[draw(tickets.length)];
}

function shuffled<T>(values: readonly T[], draw: (maxExclusive: number) => number): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = draw(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

/**
 * Private, bounded allocation over the remaining catalogue. All participants
 * can draw all difficulties; there is no unlock, cycle or completion threshold.
 * Random participant priority and shuffled ties avoid roster-order preference.
 */
export function selectDailyQuests(
  catalog: readonly DailyQuestMission[],
  metadata: DailyQuestMetadataMap,
  history: readonly DailyQuestHistory[],
  names: readonly ParticipantName[],
  draw: (maxExclusive: number) => number = randomInt,
  context?: DailyQuestSelectionContext,
): Map<ParticipantName, DailyQuestMission> | null {
  if (context) return selectRecipientQuests(catalog, metadata, history, names, draw, context);
  const used = new Set(history.map(entry => entry.missionId));
  const candidates = shuffled(catalog.filter(mission => !used.has(mission.id) && metadata[mission.id]), draw);
  if (candidates.length < names.length || new Set(names).size !== names.length) return null;
  const selected = new Map<ParticipantName, DailyQuestMission>();
  const taken = new Set<string>(), categories = new Set<string>(), mechanics = new Set<string>();
  for (const name of shuffled(names, draw)) {
    const variety = dailyQuestVariety(history.filter(entry => entry.name === name), metadata);
    const remaining = candidates.filter(mission => !taken.has(mission.id));
    const preferredDifficulty = mixedDifficulty(new Set(remaining.map(mission => metadata[mission.id].difficulty)), variety.latestDifficulty, draw);
    let best: DailyQuestMission | undefined, bestScore = -Infinity;
    for (const mission of remaining) {
      const details = metadata[mission.id];
      if (details.difficulty !== preferredDifficulty) continue;
      // After the hidden difficulty draw, vary the activity and category.
      let score = 0;
      if (categories.has(mission.category)) score -= 200;
      if (mechanics.has(details.mechanic)) score -= 35;
      if (variety.recentCategories[0] === mission.category) score -= 120;
      if (variety.recentCategories[1] === mission.category) score -= 60;
      if (variety.recentMechanics[0] === details.mechanic) score -= 80;
      if (variety.recentMechanics[1] === details.mechanic) score -= 40;
      if (score > bestScore) { best = mission; bestScore = score; }
    }
    if (!best) return null;
    selected.set(name, best); taken.add(best.id); categories.add(best.category); mechanics.add(metadata[best.id].mechanic);
  }
  return selected;
}

/**
 * Match people to distinct activity families before committing any draw. The
 * feasibility check uses augmenting paths, so a broadly eligible person cannot
 * consume the only activity available to another recipient. No private context
 * is attached to the returned mission or serialized by the store.
 */
function selectRecipientQuests(
  catalog: readonly DailyQuestMission[], metadata: DailyQuestMetadataMap,
  history: readonly DailyQuestHistory[], names: readonly ParticipantName[],
  draw: (maxExclusive: number) => number, context: DailyQuestSelectionContext,
): Map<ParticipantName, DailyQuestMission> | null {
  if (new Set(names).size !== names.length || names.some(name => !context.recipients.has(name))) return null;
  const used = new Set(history.map(entry => entry.missionId));
  const available = shuffled(catalog.filter(mission => !used.has(mission.id) && metadata[mission.id] && context.eligibility[mission.id]), draw);
  const priority = shuffled(names, draw);
  const options = new Map<ParticipantName, DailyQuestMission[]>();
  const scores = new Map<ParticipantName, Map<string, number>>();
  const family = (mission: DailyQuestMission) => context.eligibility[mission.id].equivalenceKey;
  for (const name of priority) {
    const ownHistory = history.filter(entry => entry.name === name).sort((a, b) => a.day.localeCompare(b.day));
    const recent = ownHistory.slice(-4).map(entry => context.eligibility[entry.missionId]);
    const recentFamilies = new Set(ownHistory.slice(-5).map(entry => context.eligibility[entry.missionId]?.equivalenceKey));
    const pastOccasions = new Set(ownHistory.map(entry => context.eligibility[entry.missionId]?.occasion).filter(Boolean));
    const variety = dailyQuestVariety(ownHistory, metadata);
    const missions = available.filter(mission => {
      const rule = context.eligibility[mission.id];
      return Boolean(rule.equivalenceKey)
        // A differently worded version of the same action still feels like a
        // repeat. Leave five assigned quests before returning to that family.
        && !recentFamilies.has(rule.equivalenceKey)
        // Birthdays and performances are occasions, not a whole week's chores.
        && (!rule.occasion || !pastOccasions.has(rule.occasion))
        && (!rule.recipientNames || rule.recipientNames.includes(context.recipients.get(name)!))
        && (!rule.notBefore || context.day >= rule.notBefore)
        && (!rule.notAfter || context.day <= rule.notAfter)
        // At most two spending suggestions and one optional photo activity in
        // any five assigned quests. Free/remote alternatives still stay in copy.
        && (!rule.paid || recent.filter(entry => entry?.paid).length < 2)
        && (!rule.photo || !recent.some(entry => entry?.photo));
    });
    if (!missions.length) return null;
    const preferred = mixedDifficulty(new Set(missions.map(mission => metadata[mission.id].difficulty)), variety.latestDifficulty, draw);
    options.set(name, missions);
    scores.set(name, new Map(missions.map(mission => {
      const detail = metadata[mission.id], rule = context.eligibility[mission.id];
      let score = detail.difficulty === preferred ? 1000 : 0;
      if (variety.recentCategories[0] === mission.category) score -= 120;
      if (variety.recentCategories[1] === mission.category) score -= 60;
      if (variety.recentMechanics[0] === detail.mechanic) score -= 80;
      if (variety.recentMechanics[1] === detail.mechanic) score -= 40;
      if (rule.recipientNames) score += 30;
      // Time-limited ideas are a gentle preference within the random effort
      // mix. They must not turn every person's day into the same event task.
      if (rule.occasion && rule.notBefore && rule.notAfter && Date.parse(rule.notAfter) - Date.parse(rule.notBefore) <= 6 * 86_400_000) score += 100;
      if (rule.notAfter === context.day) score += 140;
      return [mission.id, score];
    })));
  }
  const takenFamilies = new Set<string>();
  const selected = new Map<ParticipantName, DailyQuestMission>();
  const canMatch = (remaining: readonly ParticipantName[]): boolean => {
    const owner = new Map<string, ParticipantName>();
    function augment(name: ParticipantName, seen: Set<string>): boolean {
      for (const mission of options.get(name)!) {
        const key = family(mission);
        if (takenFamilies.has(key) || seen.has(key)) continue;
        seen.add(key);
        const previous = owner.get(key);
        if (!previous || augment(previous, seen)) { owner.set(key, name); return true; }
      }
      return false;
    }
    return remaining.every(name => augment(name, new Set()));
  };
  if (!canMatch(priority)) return null;
  while (selected.size < names.length) {
    const remaining = priority.filter(name => !selected.has(name));
    // Stable sort preserves randomized tie priority. Most constrained goes first.
    remaining.sort((a, b) => new Set(options.get(a)!.filter(mission => !takenFamilies.has(family(mission))).map(family)).size
      - new Set(options.get(b)!.filter(mission => !takenFamilies.has(family(mission))).map(family)).size);
    const name = remaining[0], others = remaining.slice(1);
    const categories = new Set([...selected.values()].map(mission => mission.category));
    const mechanics = new Set([...selected.values()].map(mission => metadata[mission.id].mechanic));
    const occasions = new Set([...selected.values()].map(mission => context.eligibility[mission.id].occasion).filter(Boolean));
    const score = (mission: DailyQuestMission) => scores.get(name)!.get(mission.id)!
      - (categories.has(mission.category) ? 200 : 0) - (mechanics.has(metadata[mission.id].mechanic) ? 35 : 0)
      - (context.eligibility[mission.id].occasion && occasions.has(context.eligibility[mission.id].occasion) ? 700 : 0);
    const ranked = options.get(name)!.filter(mission => !takenFamilies.has(family(mission))).sort((a, b) => score(b) - score(a));
    let chosen: DailyQuestMission | undefined;
    for (const mission of ranked) {
      takenFamilies.add(family(mission));
      if (canMatch(others)) { chosen = mission; break; }
      takenFamilies.delete(family(mission));
    }
    if (!chosen) return null;
    selected.set(name, chosen);
  }
  return selected;
}
