import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { blockedLabel } from "@/components/blocked-label";
import { GroupOrder } from "@/components/group-order";
import { ShopFrame } from "@/components/shop-frame";
import { getPageUser } from "@/lib/auth/current-user";
import { CommerceError } from "@/lib/commerce/errors";
import { getGroup } from "@/lib/commerce/groups";
import { getMenu } from "@/lib/commerce/menu";
import { getDb } from "@/lib/db/client";

export const metadata: Metadata = { title: "Group order" };

/** Outside the shop layout, so someone who opens the link logged out comes back here after. */
export default async function GroupPage({ params }: PageProps<"/group/[code]">) {
  const { code } = await params;
  const user = await getPageUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/group/${code}`)}`);

  const db = getDb();
  const group = await getGroup(db, user.profile, code).catch((error: unknown) => {
    if (error instanceof CommerceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const menu = await getMenu(db, user.profile, group.restaurant.id);
  return (
    <ShopFrame user={user.profile}>
      <GroupOrder
        initial={group}
        menu={menu.dishes.map((dish) => ({ ...dish, why: blockedLabel(user.profile, dish) }))}
      />
    </ShopFrame>
  );
}
