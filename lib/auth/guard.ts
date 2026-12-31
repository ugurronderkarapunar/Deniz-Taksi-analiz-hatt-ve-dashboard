import { redirect } from "next/navigation";
import { oturumAl, type Oturum } from "./session";

export async function zorunluOturum(): Promise<Oturum> {
  const oturum = await oturumAl();
  if (!oturum) redirect("/giris");
  return oturum;
}
