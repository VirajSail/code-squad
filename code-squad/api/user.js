const users = require('../users.json');
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; CodeSquad/1.0)' };
const j = async (u, o = {}) => {
  const r = await fetch(u, { headers: UA, ...o });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const day = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);

async function cf(h) {
  const e = encodeURIComponent(h);
  const [info, hist, subs] = await Promise.all([
    j(`https://codeforces.com/api/user.info?handles=${e}`),
    j(`https://codeforces.com/api/user.rating?handle=${e}`),
    j(`https://codeforces.com/api/user.status?handle=${e}`),
  ]);
  const ok = subs.result.filter((s) => s.verdict === 'OK');
  const activity = {};
  ok.forEach((s) => { const d = day(s.creationTimeSeconds); activity[d] = (activity[d] || 0) + 1; });
  const uniq = new Map();
  ok.forEach((s) => uniq.set(s.problem.contestId + '-' + s.problem.index, s.problem));
  const tags = {}, byRating = {};
  uniq.forEach((p) => {
    (p.tags || []).forEach((t) => { tags[t] = (tags[t] || 0) + 1; });
    if (p.rating) byRating[p.rating] = (byRating[p.rating] || 0) + 1;
  });
  const u = info.result[0];
  return {
    solved: uniq.size, tags, byRating,
    rating: u.rating || 0, rank: u.rank || '',
    history: hist.result.map((x) => [x.ratingUpdateTimeSeconds, x.newRating]),
    activity,
  };
}

async function lc(h) {
  const q = `query($u:String!){matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}} tagProblemCounts{advanced{tagName problemsSolved} intermediate{tagName problemsSolved} fundamental{tagName problemsSolved}} submissionCalendar}
    userContestRanking(username:$u){rating} userContestRankingHistory(username:$u){attended rating contest{startTime}}}`;
  const d = (await j('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/json', Referer: 'https://leetcode.com' },
    body: JSON.stringify({ query: q, variables: { u: h } }),
  })).data;
  if (!d || !d.matchedUser) throw new Error('user not found');
  const activity = {};
  const cal = JSON.parse(d.matchedUser.submissionCalendar || '{}');
  Object.keys(cal).forEach((k) => { activity[day(+k)] = cal[k]; });
  const tags = {}, tc = d.matchedUser.tagProblemCounts || {};
  ['advanced', 'intermediate', 'fundamental'].forEach((l) => (tc[l] || []).forEach((t) => { tags[t.tagName] = (tags[t.tagName] || 0) + t.problemsSolved; }));
  return {
    tags,
    solved: d.matchedUser.submitStatsGlobal.acSubmissionNum.find((x) => x.difficulty === 'All').count,
    diff: Object.fromEntries(d.matchedUser.submitStatsGlobal.acSubmissionNum.map((x) => [x.difficulty, x.count])),
    rating: d.userContestRanking ? Math.round(d.userContestRanking.rating) : 0,
    history: (d.userContestRankingHistory || []).filter((x) => x.attended).map((x) => [x.contest.startTime, Math.round(x.rating)]),
    activity,
  };
}

// CodeChef has no official API, so this reads the public profile page. It can break if CodeChef changes the page.
async function cc(h) {
  const r = await fetch(`https://www.codechef.com/users/${encodeURIComponent(h)}`, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text();
  const solved = (t.match(/Total Problems Solved:\s*(\d+)/) || [])[1];
  const rating = (t.match(/class="rating-number"[^>]*>\s*(\d+)/) || [])[1];
  const raw = (t.match(/var all_rating = (\[.*?\]);/s) || [])[1];
  let history = [];
  try { history = JSON.parse(raw).map((x) => [Date.parse(String(x.end_date).replace(' ', 'T') + 'Z') / 1000, +x.rating]); } catch (e) {}
  if (!solved && !rating) throw new Error('could not read profile');
  return { solved: +solved || 0, rating: +rating || 0, history, activity: {} };
}

async function at(h) {
  const e = encodeURIComponent(h);
  const [hist, subs] = await Promise.all([
    j(`https://atcoder.jp/users/${e}/history/json`),
    j(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${e}&from_second=0`),
  ]);
  const ac = subs.filter((s) => s.result === 'AC');
  const activity = {};
  ac.forEach((s) => { const d = day(s.epoch_second); activity[d] = (activity[d] || 0) + 1; });
  return {
    solved: new Set(ac.map((s) => s.problem_id)).size,
    rating: hist.length ? hist[hist.length - 1].NewRating : 0,
    history: hist.map((x) => [Date.parse(x.EndTime) / 1000, x.NewRating]),
    activity,
  };
}

module.exports = async (req, res) => {
  const u = users[+req.query.i];
  if (!u) return res.status(404).json({ error: 'no such user' });
  const out = { name: u.name, year: u.year || '' };
  await Promise.all([['cf', cf], ['cc', cc], ['lc', lc], ['at', at]].map(async ([k, f]) => {
    if (!u[k]) return;
    try { out[k] = await f(u[k]); out[k].handle = u[k]; }
    catch (e) { out[k] = { handle: u[k], error: String(e.message || e) }; }
  }));
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
  res.status(200).json(out);
};
