import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg px-4 pb-16">
      <header className="py-4">
        <Logo href="/" />
      </header>
      <main>{children}</main>
    </div>
  );
}
