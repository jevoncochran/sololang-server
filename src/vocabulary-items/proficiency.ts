// Proficiency is stored as a number from 0.0 to 1.0. "Red / yellow / green" is
// just a way of grouping that number, and these two boundaries are the single
// place the server defines it. The client uses the same two numbers to pick
// colors, so keep them in sync (client: src/utils/proficiency.ts).
//
//   red:    proficiency <  RED_MAX
//   yellow: RED_MAX <= proficiency < GREEN_MIN
//   green:  proficiency >= GREEN_MIN
export const RED_MAX = 0.4;
export const GREEN_MIN = 0.75;

export const PROFICIENCY_BANDS = ['RED', 'YELLOW', 'GREEN'] as const;
export type ProficiencyBand = (typeof PROFICIENCY_BANDS)[number];

// Prisma `where` filter on the proficiency column for a given band.
export function proficiencyFilter(band: ProficiencyBand) {
  switch (band) {
    case 'RED':
      return { lt: RED_MAX };
    case 'YELLOW':
      return { gte: RED_MAX, lt: GREEN_MIN };
    case 'GREEN':
      return { gte: GREEN_MIN };
  }
}
