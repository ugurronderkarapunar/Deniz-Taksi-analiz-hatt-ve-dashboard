import type { Rol } from "./types";

export function veriGorebilir(oturumVar: boolean, rol: Rol | null): boolean {
  return oturumVar && (rol === "planlayici" || rol === "izleyici");
}

export function degistirebilir(oturumVar: boolean, rol: Rol | null): boolean {
  return oturumVar && rol === "planlayici";
}
