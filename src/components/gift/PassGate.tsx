"use client";

/** The passcode, where the sender set one. */
import { useState } from "react";
import { Button } from "@/components/ui/Button";

export function PassGate({ token }: { token: string }) {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWrong(null);
    const body = new FormData();
    body.set("passcode", pass);
    const res = await fetch(`/api/gift/${encodeURIComponent(token)}/unlock`, {
      method: "POST",
      body,
    });
    if (res.ok) {
      window.location.reload();
      return;
    }
    // An hour or a day, depending on the gift. The server knows which.
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    setWrong(
      res.status === 429
        ? (error ?? "That is a lot of tries. Give it an hour.")
        : "That is not the passcode.",
    );
  };

  return (
    <div className="page gift-closed">
      <form className="gift-closed-card" onSubmit={submit}>
        <h1>There is a letter for you.</h1>
        <p>It is locked. The person who sent it will have given you the code.</p>
        <label className="label" htmlFor="gift-pass">
          Passcode
        </label>
        <input
          id="gift-pass"
          className="field"
          value={pass}
          onChange={(e) => setPass(e.target.value.slice(0, 32))}
          autoComplete="off"
          inputMode="text"
        />
        {wrong ? <p className="gift-closed-quiet">{wrong}</p> : null}
        <Button variant="primary" type="submit" disabled={busy || pass.length === 0}>
          {busy ? "Opening…" : "Open the letter"}
        </Button>
      </form>
    </div>
  );
}
