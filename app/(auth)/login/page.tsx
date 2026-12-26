import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getPageUser } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/http/next-path";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next);
  if (await getPageUser()) redirect(next ?? "/restaurants");
  return (
    <>
      <h1 className="mt-6 mb-5 text-3xl font-bold">Log in</h1>
      {next && <p className="text-muted -mt-3 mb-5">Log in to join the group order.</p>}
      <LoginForm next={next} />
      <p className="text-muted mt-5 text-sm">
        New to Twiggy?{" "}
        <Link href={next ? `/signup?next=${next}` : "/signup"} className="link">
          Create an account
        </Link>
      </p>
    </>
  );
}
