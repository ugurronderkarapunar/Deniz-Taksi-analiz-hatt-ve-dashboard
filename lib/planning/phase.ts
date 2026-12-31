import { addDays } from "./dates";

export interface FazGorunumu {
  tarih: string;
  vardiya: "SABAH" | "GECE";
}

/**
 * Faz yalnız iki günlük vardiya bloğunun başı görüldüğünde yazılır.
 * Tek bir sabah veya gece günü 1. mi 2. mi olduğunu göstermez; o durumda faz boş kalır.
 */
export function fazBaslangici(gorulen: FazGorunumu[]): string | null {
  const byDate = new Map<string, "SABAH" | "GECE">();
  for (const satir of gorulen) byDate.set(satir.tarih, satir.vardiya);
  const tarihler = [...byDate.keys()].sort();
  for (const tarih of tarihler) {
    const vardiya = byDate.get(tarih);
    const sonraki = byDate.get(addDays(tarih, 1));
    if (vardiya === "SABAH" && sonraki === "SABAH") return tarih;
    if (vardiya === "GECE" && sonraki === "GECE") return addDays(tarih, -2);
  }
  return null;
}
