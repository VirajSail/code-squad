const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; CodeSquad/1.0)' };
const j = async (u, o = {}) => {
  const r = await fetch(u, { headers: UA, ...o });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const gql = (query) => j('https://leetcode.com/graphql', {
  method: 'POST',
  headers: { ...UA, 'Content-Type': 'application/json', Referer: 'https://leetcode.com' },
  body: JSON.stringify({ query }),
}).then((r) => r.data);

module.exports = async (req, res) => {
  const out = [], now = Date.now() / 1000;
  await Promise.all([
    (async () => {
      const d = await j('https://codeforces.com/api/contest.list');
      d.result.filter((c) => c.phase !== 'FINISHED' || c.startTimeSeconds > now - 60 * 86400)
        .forEach((c) => out.push({ p: 'cf', name: c.name, start: c.startTimeSeconds, dur: c.durationSeconds, url: 'https://codeforces.com/contest/' + c.id }));
    })(),
    (async () => {
      const d = await j('https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all');
      [].concat(d.future_contests || [], d.present_contests || [], (d.past_contests || []).slice(0, 30)).forEach((c) =>
        out.push({ p: 'cc', name: c.contest_name, start: Date.parse(c.contest_start_date_iso) / 1000, dur: (+c.contest_duration || 0) * 60, url: 'https://www.codechef.com/' + c.contest_code }));
    })(),
    (async () => {
      const d = await gql('{ upcomingContests { title titleSlug startTime duration } }');
      (d.upcomingContests || []).forEach((c) => out.push({ p: 'lc', name: c.title, start: c.startTime, dur: c.duration, url: 'https://leetcode.com/contest/' + c.titleSlug }));
    })(),
    (async () => {
      const d = await gql('{ pastContests(pageNo:1, numPerPage:20) { data { title titleSlug startTime duration } } }');
      ((d.pastContests || {}).data || []).forEach((c) => out.push({ p: 'lc', name: c.title, start: c.startTime, dur: c.duration, url: 'https://leetcode.com/contest/' + c.titleSlug }));
    })(),
    (async () => {
      const d = await j('https://kenkoooo.com/atcoder/resources/contests.json');
      d.filter((c) => c.start_epoch_second > now - 60 * 86400).forEach((c) =>
        out.push({ p: 'at', name: c.title, start: c.start_epoch_second, dur: c.duration_second, url: 'https://atcoder.jp/contests/' + c.id }));
    })(),
    // AtCoder has no official API, so upcoming contests are read from the public contests page.
    (async () => {
      const r = await fetch('https://atcoder.jp/contests/', { headers: UA });
      const html = await r.text();
      const sec = (html.split('id="contest-table-upcoming"')[1] || '').split('</table>')[0];
      (sec.match(/<tr>[\s\S]*?<\/tr>/g) || []).forEach((row) => {
        const t = (row.match(/<time[^>]*>([^<]+)<\/time>/) || [])[1];
        const a = row.match(/href="\/contests\/([\w-]+)"[^>]*>([^<]+)</);
        const du = row.match(/<td class="text-center">(\d+):(\d+)<\/td>/);
        if (!t || !a) return;
        const start = Date.parse(t.replace(' ', 'T').replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) / 1000;
        if (start) out.push({ p: 'at', name: a[2].trim(), start, dur: du ? +du[1] * 3600 + +du[2] * 60 : 6000, url: 'https://atcoder.jp/contests/' + a[1] });
      });
    })(),
  ].map((p) => p.catch(() => {})));
  res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');
  res.status(200).json(out);
};
