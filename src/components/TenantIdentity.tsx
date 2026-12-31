import { reviewTime } from "@/lib/review-time";
import { useAuth } from "@/lib/auth";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const labels: Record<string, string> = {
  pan: "PAN card",
  driving_license: "Driving licence",
  voter_id: "Voter ID",
  passport: "Passport",
  college_id: "College or office ID",
  aadhaar: "Aadhaar",
  photo: "Selfie",
};
type Doc = { id: string; doc_type: string; status: string; admin_note: string | null };
type Info = { docs: Doc[]; verified: boolean };

async function documentsApi<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to verify your documents.");
  const response = await fetch("/api/app/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + session.access_token,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Could not reach document verification.");
  }
  return response.json();
}
function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
}

export function TenantIdentity() {
  const { user } = useAuth();
  return user ? <TenantIdentityForm key={user.id} userId={user.id} /> : null;
}

function TenantIdentityForm({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState("pan");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const q = useQuery({
    queryKey: ["tenant-identity-documents", userId],
    queryFn: () => documentsApi<Info>("kyc"),
  });
  const sending = useRef(false);
  const pending = q.data?.docs.some((doc) => doc.doc_type !== "photo" && doc.status === "pending");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || busy || pending || sending.current || !q.data || q.data.verified) return;
    if (file.size > 3 * 1024 * 1024 || !file.size) {
      setNotice("Choose a file up to 3 MB.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setNotice("");
    try {
      await documentsApi("kyc/upload", {
        doc_type: kind,
        image_base64: await fileData(file),
        mime: file.type,
      });
      setFile(null);
      if (input.current) input.current.value = "";
      setNotice("");
      await qc.invalidateQueries({ queryKey: ["tenant-identity-documents", userId] });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not submit the document.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="max-w-xl space-y-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">Tenant identity verification</h2>
      {q.isPending && <p role="status">Loading your documents…</p>}
      {q.isError && (
        <p role="alert">
          {q.error.message}{" "}
          <button onClick={() => void q.refetch()} className="underline">
            Retry
          </button>
        </p>
      )}
      {q.data?.verified && <p className="font-medium text-success">Tenant identity verified</p>}
      {pending && !q.data?.verified && (
        <p role="status" className="rounded-xl bg-muted p-4">
          Under review. {reviewTime}
        </p>
      )}
      {q.data && !pending && !q.data.verified && (
        <form onSubmit={submit} className="space-y-3">
          <h3 className="font-semibold">Upload an identity document</h3>
          <p className="text-sm text-muted-foreground">
            Your file goes to the RentalOS review team. You can check their decision here.
          </p>
          <label className="block text-sm">
            Document type
            <select
              className="mt-1 block w-full rounded-lg border bg-background p-2"
              disabled={busy}
              value={kind}
              onChange={(e) => {
                setFile(null);
                setKind(e.target.value);
                if (input.current) input.current.value = "";
              }}
            >
              {Object.entries(labels)
                .filter(([key]) => key !== "photo")
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-sm">
            Choose a JPG, PNG, WebP or PDF · max 3 MB
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="mt-2 block w-full text-sm"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            disabled={!file || busy}
            className="min-h-11 rounded-lg bg-primary px-4 text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Submitting…" : "Submit for review"}
          </button>
        </form>
      )}
      {notice && !pending && !q.data?.verified && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {!!q.data?.docs.length && (
        <ul className="divide-y border-t">
          {q.data.docs.map((doc) => (
            <li className="py-3 text-sm" key={doc.id}>
              <strong>{labels[doc.doc_type] ?? doc.doc_type}</strong> ·{" "}
              {doc.status === "pending"
                ? "Pending review"
                : doc.status === "verified"
                  ? "Approved"
                  : "Rejected"}
              {doc.status === "rejected" && doc.admin_note && <p>{doc.admin_note}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
