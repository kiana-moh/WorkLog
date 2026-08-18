import type { DefaultSession } from "next-auth";
import type { Role } from "@/generated/prisma/enums";

/**
 * Module augmentations so `session.user.id` and `session.user.role` are
 * type-safe end to end. role is the authorization boundary — it is sourced
 * from the database User row in the session callback, never from the client.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
    } & DefaultSession["user"];
  }

  // The application User (as seen by callbacks/adapter) carries a role.
  interface User {
    role: Role;
  }
}

declare module "@auth/core/adapters" {
  interface AdapterUser {
    role: Role;
  }
}
