import type { Metadata } from "next";
import { draftFrom } from "@/components/profile-draft";
import { ProfileForm } from "@/components/profile-form";
import { requirePageUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { profile, name, email } = await requirePageUser();
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-3xl font-bold">{name}</h1>
      <p className="text-muted mt-1 mb-5">{email}</p>
      <ProfileForm initial={draftFrom(profile)} />
    </div>
  );
}
