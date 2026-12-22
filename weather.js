/* Forecast from open-meteo.com. Optional: nothing is sent until you tap "Use my weather". */
const Weather = (() => {
  const API = 'https://api.open-meteo.com/v1/forecast?';
  async function pull(lat, lon) {
    const r = await fetch(`${API}latitude=${lat}&longitude=${lon}&current=apparent_temperature&daily=apparent_temperature_max,apparent_temperature_min,precipitation_probability_max&timezone=auto&forecast_days=16`);
    if (!r.ok) throw new Error('forecast ' + r.status);
    const j = await r.json(), days = {};
    j.daily.time.forEach((d, i) => { const hi = j.daily.apparent_temperature_max[i], lo = j.daily.apparent_temperature_min[i]; if (hi != null && lo != null) days[d] = { hi: Math.round(hi), lo: Math.round(lo), rain: Math.round(j.daily.precipitation_probability_max[i] || 0) }; });
    return { at: Date.now(), now: Math.round(j.current.apparent_temperature), days };
  }
  /* one decimal is about 10 km: near enough for weather, not for an address */
  async function locate() {
    const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 12000, maximumAge: 36e5 }));
    pref.set('spot', [p.coords.latitude.toFixed(1), p.coords.longitude.toFixed(1)]); return refresh(true);
  }
  async function refresh(force) {
    const s = pref.get('spot', null), old = pref.get('wx', null); if (!s) return null;
    if (!force && old && Date.now() - old.at < 3 * 36e5) return old;
    const w = await pull(...s); pref.set('wx', w); return w;
  }
  const saved = () => { const w = pref.get('wx', null); return w && Date.now() - w.at < 24 * 36e5 ? w : null; };
  const day = (d, w = saved()) => w?.days?.[d] || null;
  /* dress for the part of the day you are out in */
  const feels = x => Math.round(x.lo + (x.hi - x.lo) * .7);
  async function place(name) {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(name)}`); if (!r.ok) throw new Error('place search ' + r.status);
    const p = (await r.json()).results?.[0]; if (!p) return null;
    return { name: [p.name, p.admin1, p.country].filter(Boolean).slice(0, 3).join(', '), wx: await pull(p.latitude.toFixed(1), p.longitude.toFixed(1)) };
  }
  const forget = () => { pref.set('spot', null); pref.set('wx', null); };
  return { locate, refresh, saved, day, feels, place, forget };
})();
