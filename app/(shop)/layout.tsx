import { ShopFrame } from "@/components/shop-frame";
import { requirePageUser } from "@/lib/auth/current-user";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requirePageUser();
  return <ShopFrame user={profile}>{children}</ShopFrame>;
}
