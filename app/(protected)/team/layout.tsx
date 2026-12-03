import { redirect } from "next/navigation";

/**
 * The team channels (team area with setups) were removed from the app.
 * Old links land on the dashboard; the saved setups stay in the database.
 */
export default function TeamAreaLayout(): never {
  redirect("/dashboard");
}
