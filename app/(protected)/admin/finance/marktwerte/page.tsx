import { redirect } from "next/navigation";

/** Marktwerte gehören jetzt zum Transfermarkt: /admin/transfers?tab=marktwerte */
export default function LegacyMarketValueRedirect() {
  redirect("/admin/transfers?tab=marktwerte");
}
