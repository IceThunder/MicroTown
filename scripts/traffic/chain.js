// body of an async function (C, D, plan): dump of vehicles standing > 150 s (heads, chains, pairs); used by soak.mjs at the end of every soak
const l = D.stuckList(150), bk = {};
for (const s of l) {
  const o = D.get(s.i, {}), rr = plan.roads[s.road];
  const node = s.turn ? o.sn : (o.cd > 0 ? rr.to : rr.from);
  const k = ((s.why & 8) ? 'follower' : 'head') + ':' + (s.turn ? 'turn' : 'appr') + ':' + (plan.intersections[node].kind || 'grid');
  bk[k] = (bk[k] || 0) + 1;
}
const chain = (s) => {
  const out = []; let i = s.i; const seen = new Set();
  for (let k = 0; k < 12 && i >= 0 && !seen.has(i); k++) {
    seen.add(i); const o = D.get(i, {});
    out.push(`${i}[r${o.road}${plan.roads[o.road].kind[0]}${o.turn ? 'T' : ''}${o.cd < 0 ? '-' : '+'}L${o.cl} s${o.s.toFixed(0)}/${o.len.toFixed(0)} w${o.why} hs${o.hitS > 1e8 ? "-" : o.hitS.toFixed(0)} @${o.x.toFixed(0)},${o.z.toFixed(0)}]`);
    i = o.bj >= 0 ? o.bj : o.gb >= 0 ? o.gb : o.hit;
  }
  return out.join(' > ');
};
return { n: l.length, bk, chains: l.filter(s => !(s.why & 8)).slice(0, 10).map(chain) };
