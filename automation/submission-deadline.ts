export function canFinalizeGrant(permission: { allowed: boolean; deadline_at: number | null }, now = Date.now()): boolean {
  return permission.allowed === true && (permission.deadline_at === null || (Number.isFinite(permission.deadline_at) && now < permission.deadline_at));
}