// NOAA solar position algorithm (same as the NOAA Solar Calculator spreadsheet).
// Accurate to well under a degree — plenty to know which window gets sun and when.
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Is Eastern daylight time in effect on this (local) date? (2nd Sun of March → 1st Sun of Nov) */
export function isEasternDST(y, m, d) {
  const nthSunday = (month, n) => {
    const first = new Date(Date.UTC(y, month, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  };
  const start = nthSunday(2, 2), end = nthSunday(10, 1);
  if (m < 2 || m > 10) return false;
  if (m > 2 && m < 10) return true;
  if (m === 2) return d >= start;
  return d < end;
}

/**
 * @param {{y:number,m:number,d:number}} date  local calendar date (m = 0..11)
 * @param {number} hours  local clock time (0–24)
 * @returns {{az:number, alt:number}} azimuth (° clockwise from north) and elevation (°, refraction-corrected)
 */
export function sunPosition(date, hours, lat, lon, utcOffset) {
  const utcMinutes = (hours - utcOffset) * 60;
  const jd0 = Date.UTC(date.y, date.m, date.d) / 86400000 + 2440587.5;
  const jd = jd0 + utcMinutes / 1440;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289;
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda)));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eot = 4 * deg(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)));
  const tst = (((utcMinutes + eot + 4 * lon) % 1440) + 1440) % 1440;
  const ha = tst / 4 < 0 ? tst / 4 + 180 : tst / 4 - 180;
  const latR = rad(lat);
  const cosZ = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(rad(ha));
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZ)));
  let az;
  const den = Math.cos(latR) * Math.sin(zen);
  if (Math.abs(den) < 1e-9) az = 180;
  else {
    const a = deg(Math.acos(Math.max(-1, Math.min(1, (Math.sin(latR) * Math.cos(zen) - Math.sin(decl)) / den))));
    az = ha > 0 ? (a + 180) % 360 : (540 - a) % 360;
  }
  let alt = 90 - deg(zen);
  // atmospheric refraction (NOAA)
  let refr = 0;
  if (alt <= 85) {
    const te = Math.tan(rad(alt));
    if (alt > 5) refr = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5;
    else if (alt > -0.575) refr = 1735 + alt * (-518.2 + alt * (103.4 + alt * (-12.79 + alt * 0.711)));
    else refr = -20.772 / te;
    refr /= 3600;
  }
  alt += refr;
  return { az, alt };
}

/** Sunrise / sunset / solar noon for a day, by scanning minute by minute. */
export function sunDay(date, lat, lon, utcOffset) {
  let prev = sunPosition(date, 0, lat, lon, utcOffset);
  let rise = null, set = null, noon = { h: 12, alt: -90, az: 180 };
  for (let i = 1; i <= 1440; i++) {
    const h = i / 60;
    const p = sunPosition(date, h, lat, lon, utcOffset);
    if (prev.alt < -0.833 && p.alt >= -0.833) rise = { h, az: p.az };
    if (prev.alt >= -0.833 && p.alt < -0.833) set = { h, az: p.az };
    if (p.alt > noon.alt) noon = { h, alt: p.alt, az: p.az };
    prev = p;
  }
  return { rise, set, noon };
}

/**
 * Hours of direct sun on a façade whose outward normal points to `facing` (° from north).
 * Ignores neighbouring buildings. Returns [{from, to}] ranges in local hours.
 */
export function directSunRanges(date, lat, lon, utcOffset, facing) {
  const out = [];
  let cur = null;
  for (let i = 0; i <= 1440; i += 5) {
    const h = i / 60;
    const p = sunPosition(date, h, lat, lon, utcOffset);
    const diff = Math.abs(((p.az - facing + 540) % 360) - 180);
    const lit = p.alt > 0.5 && diff < 85;
    if (lit && !cur) cur = { from: h };
    if (!lit && cur) { cur.to = h; out.push(cur); cur = null; }
  }
  if (cur) { cur.to = 24; out.push(cur); }
  return out;
}

export const fmtH = (h) => {
  const H = Math.floor(h), M = Math.round((h - H) * 60);
  return M === 60 ? `${H + 1}h00` : `${H}h${String(M).padStart(2, '0')}`;
};
export const cardinal = (az) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'][Math.round(az / 22.5) % 16];
