import { redirect } from "next/navigation";
import { Logo } from "@/components/shell/Logo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { signIn } from "@/lib/auth/config";
import { establishDevSession, isDevBypassEnabled } from "@/lib/auth/dev-bypass";
import { getCurrentUser } from "@/lib/auth/guard";
import { env } from "@/lib/env";

// Literal descriptions for the NextAuth error query-param states.
const ERROR_COPY: Record<string, string> = {
  AccessDenied: "Access denied. This account is not permitted to sign in.",
  Configuration: "Sign-in is misconfigured. Contact an administrator.",
  Verification: "The sign-in request is no longer valid. Start again.",
  OAuthCallback: "Microsoft sign-in did not complete. Start again.",
  OAuthSignin: "Microsoft sign-in could not be started. Try again.",
};
const DEFAULT_ERROR = "Sign-in failed. Try again.";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  // Already signed in → go straight to the app.
  if (await getCurrentUser()) {
    redirect("/today");
  }

  const errorMessage = searchParams.error
    ? (ERROR_COPY[searchParams.error] ?? DEFAULT_ERROR)
    : null;

  async function signInAction() {
    "use server";
    await signIn("microsoft-entra-id", { redirectTo: "/today" });
  }

  const devBypass = isDevBypassEnabled();

  async function devSignInAdmin() {
    "use server";
    await establishDevSession("admin");
    redirect("/today");
  }

  async function devSignInEmployee() {
    "use server";
    await establishDevSession("employee");
    redirect("/today");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo companyName={env.COMPANY_NAME} />
        </div>
        <Card>
          <div className="flex flex-col gap-4">
            <div>
              <h1 className="text-heading font-semibold text-primary">Sign in</h1>
              <p className="mt-1 text-body text-secondary">
                {env.COMPANY_NAME} uses your organization&apos;s Microsoft account.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded border border-status-critical bg-surface-raised px-3 py-2 text-body text-status-critical"
              >
                {errorMessage}
              </div>
            )}

            <form action={signInAction}>
              <Button type="submit" className="w-full">
                Sign in with Microsoft
              </Button>
            </form>

            {devBypass && (
              <div className="flex flex-col gap-2 border-t border-default pt-4">
                <p className="text-caption text-secondary">
                  Local-only dev sign-in (bypasses Microsoft):
                </p>
                <form action={devSignInAdmin}>
                  <Button type="submit" variant="secondary" className="w-full">
                    Sign in as Admin
                  </Button>
                </form>
                <form action={devSignInEmployee}>
                  <Button type="submit" variant="secondary" className="w-full">
                    Sign in as Employee
                  </Button>
                </form>
              </div>
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}
