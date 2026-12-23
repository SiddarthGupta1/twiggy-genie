import Link from "next/link";

export function Logo({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="font-display text-leaf-deep text-2xl font-extrabold tracking-tight"
    >
      Twiggy
    </Link>
  );
}
