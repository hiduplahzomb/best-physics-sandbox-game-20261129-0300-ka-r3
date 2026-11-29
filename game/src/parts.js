// The build catalogue, thin on purpose: every placement goes through the
// world's own node/span helpers, so staged screenshots and the player's
// mouse build the exact same structure the same way.
export function placeAnchor(world, x, y) {
  return world.placeAnchor(x, y);
}

export function placeSpan(world, kind, x0, y0, x1, y1) {
  return world.placeSpan(kind, x0, y0, x1, y1);
}

export function placeBarrel(world, x, y) {
  return world.placeBarrelAt(x, y);
}
