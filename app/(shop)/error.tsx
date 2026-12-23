"use client";

export default function ShopError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="card mx-auto max-w-md p-6 text-center">
      <h1 className="text-xl font-bold">This page didn&apos;t load</h1>
      <p className="text-muted mt-2">Your cart and orders are safe. Try loading it again.</p>
      <button type="button" className="btn btn-primary mt-5" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
