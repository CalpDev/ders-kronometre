/** İlerlemeyi n slayta getirir: artış şimdiye yazılır, azalış en son kayıtlardan düşülür. */
export function setProgress(log, n, now) {
  const next = log.map(e => [...e]);
  let sum = next.reduce((a, [, k]) => a + k, 0);
  if (n > sum) next.push([now, n - sum]);
  while (sum > n) {
    const last = next.at(-1), cut = Math.min(last[1], sum - n);
    last[1] -= cut; sum -= cut;
    if (!last[1]) next.pop();
  }
  return next;
}
/** Oturumun parçalarını yeni başlangıç ve bitişe uydurur; aradaki molalar korunur. */
export function fit(segments, from, to) {
  const kept = segments.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
  if (!kept.length) return [[from, to]];
  kept[0][0] = from; kept.at(-1)[1] = to;
  return kept;
}
