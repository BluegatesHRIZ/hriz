/**
 * The code a branch is shown by: `location.loc_code`, set under Masterfile >
 * Locations, or the location id while no code has been entered.
 */
export function branchCode(location: { loc_id: string; loc_code?: string | null }): string {
  return location.loc_code?.trim() || location.loc_id;
}
