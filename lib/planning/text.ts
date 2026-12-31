export function trUpper(value: string): string {
  return value.trim().toLocaleUpperCase("tr-TR");
}

export function normalizeName(value: string): string {
  return trUpper(value).replace(/\s+/g, " ");
}

export function foldName(value: string): string {
  return normalizeName(value)
    .replace(/İ/g, "I")
    .replace(/Ş/g, "S")
    .replace(/Ğ/g, "G")
    .replace(/Ü/g, "U")
    .replace(/Ö/g, "O")
    .replace(/Ç/g, "C");
}

export function isHalic(shipName: string): boolean {
  const folded = foldName(shipName);
  return folded.startsWith("HALIC");
}

export function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

/** Hücredeki ad, başka bir adın parçası değilse eşleşir. Uzun ad kısa adın önüne geçer. */
export function hucreAdiEslesir(hucre: string, ad: string, digerAdlar: string[]): boolean {
  const h = normalizeName(hucre);
  const a = normalizeName(ad);
  if (!h || !a) return false;
  const gecer = (aday: string) => {
    if (h === aday) return true;
    const kacis = aday.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}])${kacis}([^\\p{L}]|$)`, "u").test(h);
  };
  if (!gecer(a)) return false;
  return !digerAdlar.some((diger) => {
    const d = normalizeName(diger);
    return d.length > a.length && gecer(d) && gecerIcinde(d, a);
  });
}

function gecerIcinde(uzun: string, kisa: string): boolean {
  if (uzun === kisa) return true;
  const kacis = kisa.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${kacis}([^\\p{L}]|$)`, "u").test(uzun);
}

export function similarNames(a: string, b: string): boolean {
  const left = foldName(a);
  const right = foldName(b);
  if (!left || !right || left === right) return left === right && normalizeName(a) !== normalizeName(b);
  const distance = levenshtein(left, right);
  const limit = Math.max(left.length, right.length) <= 6 ? 1 : 2;
  return distance > 0 && distance <= limit;
}
