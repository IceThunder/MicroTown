// =====================================================================
//  Trip purposes and time-of-day schedules for the parking-managed private cars (pure, Node-safe).
//  All times are in GAME hours (absolute, monotonic: gT = day * 24 + hour of day), so the patterns hold at any timeSpeed.
//
//    HOME     return to the home car park
//    COMMUTE  home -> workplace car park; dwell there 6-9 h (leaves around 17:40)
//    SHOP     leisure / shopping -> public car park or a commercial block, dwell 1-3 h
//    ERRAND   10-40 min stop anywhere (chains up to 3, then home)
//    VISIT    outsider: enters at a gateway, parks 0.8-3.5 h, then LEAVE
//    LEAVE    drive to the nearest gateway and leave the city
//    THROUGH  outsider: gateway -> another gateway without parking
//  Night (22:30 - 05:30) is quiet: nothing but HOME / LEAVE departs.
// =====================================================================
export const P_HOME = 0, P_COMMUTE = 1, P_SHOP = 2, P_ERRAND = 3, P_VISIT = 4, P_LEAVE = 5, P_THROUGH = 6;
export const PURPOSE_NAMES = ['home', 'commute', 'shop', 'errand', 'visit', 'leave', 'through'];
/** reference clock for the real-time fallback: seconds of simulation per game hour (default timeSpeed 0.02 h/s) */
export const SIM_PER_H = 50;

const hourOf = (g) => ((g % 24) + 24) % 24;
const dayBase = (g) => Math.floor(g / 24) * 24;

export function createTrips(rng) {
  const gauss = () => (rng() + rng() + rng() - 1.5) * 2;           // ~N(0, 1), bounded to +-3
  const clampH = (x, a, b) => Math.min(b, Math.max(a, x));
  /** push a departure out of the quiet night (only outbound trips) */
  const quiet = (dep, purp) => {
    if (purp === P_HOME || purp === P_LEAVE) return dep;
    const h = hourOf(dep);
    if (h >= 22.5 || h < 5.5) return dayBase(dep + (h >= 22.5 ? 24 : 0)) + 6 + 1.5 * rng();
    return dep;
  };
  /**
   * Next departure after arriving at a car park.  c = { commuter, outsider }, arrived = purpose of the trip just completed,
   * chain = errands in a row.  Returns { dep (absolute game hour), purp (purpose of the next trip) } via the out object.
   */
  function next(c, arrived, gT, chain, out) {
    const h = hourOf(gT);
    let dep, purp = P_HOME;
    switch (arrived) {
      case P_VISIT: dep = gT + 0.8 + 2.7 * rng(); purp = P_LEAVE; break;
      case P_COMMUTE: {
        dep = dayBase(gT) + clampH(17.7 + 0.9 * gauss(), 15.5, 20.5);
        if (dep < gT + 6) dep = gT + 6 + rng();
        if (dep > gT + 9.5) dep = gT + 9.5;
        purp = rng() < 0.72 ? P_HOME : P_SHOP;
        break;
      }
      case P_SHOP: dep = gT + 1 + 2 * rng(); purp = (rng() < 0.78 || h > 19.5) ? P_HOME : P_ERRAND; break;
      case P_ERRAND: {
        dep = gT + (10 + 30 * rng()) / 60;
        purp = (chain >= 2 || rng() < 0.55) ? P_HOME : (rng() < 0.4 ? P_SHOP : P_ERRAND);
        break;
      }
      default: {                                                     // at home
        const tomorrowH = () => dayBase(gT) + 24 + clampH(7.9 + 0.6 * gauss(), 6.2, 9.4);
        if (c.commuter) {
          if (h < 8.6) { dep = dayBase(gT) + clampH(7.9 + 0.6 * gauss(), Math.max(6.2, h + 0.03), 9.4); purp = P_COMMUTE; }
          else if (h < 16.5 && rng() < 0.5) { dep = gT + 0.3 + 2.2 * rng(); purp = rng() < 0.6 ? P_SHOP : P_ERRAND; }
          else if (h >= 16.5 && h < 20.5 && rng() < 0.3) { dep = gT + 0.4 + 1.8 * rng(); purp = P_SHOP; }
          else { dep = tomorrowH(); purp = P_COMMUTE; }
        } else if (h >= 6.3 && h < 19) { dep = gT + 0.3 + 3.2 * rng(); purp = rng() < 0.55 ? P_ERRAND : P_SHOP; }
        else { dep = dayBase(gT) + (h < 6.3 ? 0 : 24) + 7.5 + 2.5 * rng(); purp = rng() < 0.5 ? P_ERRAND : P_SHOP; }
      }
    }
    out.dep = quiet(dep, purp); out.purp = purp;
    return out;
  }
  /** next time an outsider shows up at a gateway (day-time biased) */
  function nextVisit(gT) {
    const h = hourOf(gT);
    if (h >= 7 && h < 20.5) return gT + 0.05 + 4.5 * rng() * rng() * 2;
    return dayBase(gT) + (h < 7 ? 0 : 24) + 7 + 3 * rng();
  }
  return { next, nextVisit, hourOf, gauss };
}
