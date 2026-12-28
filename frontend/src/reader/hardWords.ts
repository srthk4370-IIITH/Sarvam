/** The words on a page a reader is likeliest to stop at. A plain rule, no model: rare-looking literary words, then long ones. */
const LITERARY = new Set("vexing vexed circumspect solicitude entailed chaise countenance felicity propriety diffidence alacrity ardent approbation beseech bestow obliged insolent ennui countenanced wherein thereof hitherto perchance languor tremulous resplendent industry frugality temperance".split(" "));
const PLAIN = new Set("everything themselves themself understand understood particular something sometimes yesterday afterwards beautiful important interested delightful impossible necessary possession altogether information".split(" "));

export function hardWords(text: string, most = 3): Set<string> {
  // lowercase words only, so names are left to the name links
  const found = [...new Set(text.match(/(?<![\p{L}'’-])\p{Ll}{5,}(?![\p{L}'’-])/gu) ?? [])];
  const score = (w: string) => (LITERARY.has(w) ? 100 : w.length >= 10 && !PLAIN.has(w) ? w.length : 0);
  return new Set(found.filter(score).sort((a, b) => score(b) - score(a)).slice(0, most));
}
