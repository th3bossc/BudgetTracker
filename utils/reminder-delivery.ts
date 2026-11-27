export const reminderManager = "budget-tracker-managed";
export function enabledForDelivery(
  uid: string | undefined,
  paused: boolean,
  anyEnabled: boolean,
  permissionGranted: boolean,
) {
  return Boolean(uid && !paused && anyEnabled && permissionGranted);
}
export function reminderDestination(
  uid: string | undefined,
  data: Record<string, unknown> | undefined,
) {
  if (
    !uid ||
    data?.managedBy !== reminderManager ||
    uid !== data.uid ||
    typeof data.route !== "string"
  )
    return;
  const route = data.route;
  if (
    ["/ious", "/accounts", "/plan"].includes(route) ||
    /^\/accounts\?card=[\w-]+$/.test(route) ||
    /^\/payment-method\/[\w-]+$/.test(route)
  )
    return route;
}
