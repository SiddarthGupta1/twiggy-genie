import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getPageUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage() {
  if (await getPageUser()) redirect("/restaurants");
  return (
    <>
      <h1 className="mt-6 mb-5 text-3xl font-bold">Log in</h1>
      <LoginForm />
      <p className="text-muted mt-5 text-sm">
        New to Twiggy?{" "}
        <Link href="/signup" className="link">
          Create an account
        </Link>
      </p>
    </>
  );
}
