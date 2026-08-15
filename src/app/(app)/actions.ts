"use server";

import { signOut } from "@/lib/auth/config";

/** Sign out and return to the sign-in surface. Used by the user menu. */
export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/signin" });
}
