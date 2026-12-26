import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/signup-form";
import { getPageUser } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/http/next-path";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const next = safeNextPath((await searchParams).next);
  if (await getPageUser()) redirect(next ?? "/restaurants");
  return (
    <>
      <h1 className="mt-6 text-3xl font-bold">Create an account</h1>
      <p className="text-muted mt-2 mb-5">
        Already have one?{" "}
        <Link href={next ? `/login?next=${next}` : "/login"} className="link">
          Log in
        </Link>
      </p>
      <SignupForm next={next} />
    </>
  );
}
