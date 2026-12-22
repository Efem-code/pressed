/* Optional AI ironing with the person's own Google Gemini key. The key stays in
   this browser. Only the cut-out garment on a plain background is sent. */
const AI = (() => {
  const MODEL = 'gemini-nano-banana-2.1';
  const key = () => pref.get('gemini', '');
  const PLAIN = [['#3f6b52', 41, -21, 9], ['#d8d8d8', 86, 0, 0], ['#6a4a8c', 37, 26, -32]];
  function backdrop(labs) { return PLAIN.map(p => [Math.min(...labs.map(l => Math.hypot(.7 * (p[1] - l[0]), p[2] - l[1], p[3] - l[2]))), p[0]]).sort((a, b) => b[0] - a[0])[0][1]; }
  const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  async function iron(cutout, labs, what) {
    const m = Math.round(Math.max(cutout.width, cutout.height) * .1), c = Studio.canvas(cutout.width + 2 * m, cutout.height + 2 * m), g = c.getContext('2d'), bg = backdrop(labs);
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(cutout, m, m);
    const text = `Edit this product photo of one piece of clothing (${what}). Remove every wrinkle, crease and fold so it looks freshly ironed and laid perfectly flat, seen straight from above, symmetrical, with clean edges. Keep it the same garment: same colours, print, logos, lettering, buttons, seams, collar, pockets, fabric texture and proportions. Add nothing: no person, mannequin, hanger or props. Keep the whole background one flat solid colour, ${bg}, with no shadow. Show the entire garment with space around it.`;
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() }, signal: AbortSignal.timeout(120000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text }, { inlineData: { mimeType: 'image/jpeg', data: await b64(await Studio.blob(c, 'image/jpeg', .92)) } }] }], generationConfig: { responseModalities: ['IMAGE'] } }) });
    } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'Google took too long. Try again.' : 'Google could not be reached. Check your connection.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const m = String(j.error?.message || ''); throw new Error(r.status === 429 ? 'Google refused: the limit is reached, or billing is not turned on for this key.' : /api key/i.test(m) || r.status === 401 || r.status === 403 ? 'Google did not accept the key. Check it under AI ironing.' : r.status === 404 ? 'Google no longer offers this image model. The app needs an update.' : 'Google returned an error: ' + (m.slice(0, 140) || r.status)); }
    const d = j.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.inlineData).find(Boolean); if (!d?.data) throw new Error('Google sent no picture back. Try again, or use the normal iron.');
    return new Blob([Uint8Array.from(atob(d.data), x => x.charCodeAt(0))], { type: /^image\/(png|jpeg|webp)$/.test(d.mimeType) ? d.mimeType : 'image/png' });
  }
  return { key, setKey: k => pref.set('gemini', k), iron };
})();
