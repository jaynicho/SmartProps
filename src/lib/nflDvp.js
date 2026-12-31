export function nflDvpTier(rank, total) {
  const value = Number(rank);
  const count = Number(total);
  if (!Number.isInteger(value) || !Number.isInteger(count) || count !== 32 || value < 1 || value > 32) {
    return "UNRANKED";
  }
  if (value <= 10) return "TOUGH";
  if (value <= 20) return "NEUTRAL";
  return "SOFT";
}
