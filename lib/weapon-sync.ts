import type { AdventureState } from "./adventure";
import type { ProgressionState, PublicAppearance } from "./progression-catalog";
import type { ParticipantName } from "./shared";

/** A poll started before an invalidation/mutation must not replace its result. */
export class InventoryReadBarrier {
  private revision = 0;
  capture(): number { return this.revision; }
  invalidate(): void { this.revision += 1; }
  accepts(ticket: number): boolean { return ticket === this.revision; }
}

/** Also compare the render's identity before passive-effect cleanup has run. */
export function isCurrentInventoryRequest(requestViewer: ParticipantName, requestGeneration: number, activeViewer: ParticipantName, activeGeneration: number): boolean {
  return requestViewer === activeViewer && requestGeneration === activeGeneration;
}

/** Weapon revisions belong to one participant, never to the shared room. */
export function mergeAdventureState(previous: AdventureState | null, next: AdventureState, viewer: ParticipantName): AdventureState | null {
  if (next.viewer !== viewer) return null;
  if (!previous || previous.viewer !== viewer) return next;
  const oldWeapon = previous.weapon, newWeapon = next.weapon;
  // A timestamp can be newer even when a read snapshot predates a commit.
  if (oldWeapon && (!newWeapon || newWeapon.revision < oldWeapon.revision
    || (newWeapon.revision === oldWeapon.revision && (newWeapon.id !== oldWeapon.id || newWeapon.level !== oldWeapon.level)))) return previous;
  if (Date.parse(next.serverNow) < Date.parse(previous.serverNow)) {
    if (newWeapon && (!oldWeapon || newWeapon.revision > oldWeapon.revision)) {
      // A mutation's clock is sampled before commit. A concurrent read can
      // therefore have a later clock but still contain the previous weapon.
      // Keep newer room events, while accepting the committed personal weapon.
      return { ...previous, weapon: newWeapon, collection: next.collection,
        ...(next.day === previous.day ? { draws: next.draws, enhancement: next.enhancement }
          : { enhancement: { ...previous.enhancement, successRate: next.enhancement.successRate } }) };
    }
    return previous;
  }
  return next;
}

function weaponRevision(appearance: PublicAppearance): number | null {
  return Number.isSafeInteger(appearance.weaponRevision) && (appearance.weaponRevision ?? -1) >= 0 ? appearance.weaponRevision! : null;
}

function mergeAppearanceWeapon(previous: PublicAppearance | undefined, next: PublicAppearance): PublicAppearance {
  if (!previous?.weaponId) return next;
  const oldRevision = weaponRevision(previous), nextRevision = weaponRevision(next);
  const stale = !next.weaponId || (oldRevision !== null && (nextRevision === null || nextRevision < oldRevision
    || (nextRevision === oldRevision && next.weaponId !== previous.weaponId)));
  return stale ? { ...next, weaponId: previous.weaponId, weaponRevision: previous.weaponRevision } : next;
}

/** Preserve each resident's newest weapon, regardless of response array order. */
export function mergeProgressionWeaponAppearances(previous: ProgressionState | null, next: ProgressionState, viewer: ParticipantName): ProgressionState | null {
  if (next.viewer !== viewer) return null;
  if (!previous || previous.viewer !== viewer) return next;
  const byName = new Map(previous.appearances.map(appearance => [appearance.name, appearance]));
  return { ...next, appearances: next.appearances.map(appearance => mergeAppearanceWeapon(byName.get(appearance.name), appearance)) };
}

/** Immediately reconcile the private mutation result with only my public sprite. */
export function withViewerWeapon(state: ProgressionState, viewer: ParticipantName, weapon: AdventureState["weapon"]): ProgressionState {
  if (state.viewer !== viewer || !weapon) return state;
  return { ...state, appearances: state.appearances.map(appearance => appearance.name === viewer
    ? mergeAppearanceWeapon(appearance, { ...appearance, weaponId: weapon.id, weaponRevision: weapon.revision }) : appearance) };
}
