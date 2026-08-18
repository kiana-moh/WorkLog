import { redirect } from "next/navigation";

/** Root entry: send to the default authenticated destination. The shell layout
 *  redirects to the sign-in surface if there is no session. */
export default function RootPage() {
  redirect("/today");
}
