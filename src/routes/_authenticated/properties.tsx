import { LOCATION_FIELDS, addressParts, addressIssue } from "@/lib/property-types";
import { PropertyFields } from "@/components/PropertyFields";
import { detailsFor, propertyIssue, propertySummary } from "@/lib/property-types";
import { useLandlordOwner } from "@/lib/landlord-owner";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { type Property } from "@/lib/db";
import { getCurrentAddress } from "@/lib/geolocate";
import { publishProperty } from "@/lib/bookings.functions";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Building2,
  MapPin,
  Globe2,
  Loader2,
  EyeOff,
  Video,
} from "lucide-react";
import { LiveFeedManager } from "@/components/LiveFeedManager";

export const Route = createFileRoute("/_authenticated/properties")({ component: PropertiesPage });

type PropertyWithMyr = Property & {
  is_public_listing?: boolean;
  verification_status?: string;
  has_verified_video?: boolean;
};

function PropertiesPage() {
  const ownerId = useLandlordOwner();
  const nav = useNavigate();
  const [editing, setEditing] = useState<PropertyWithMyr | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [liveFor, setLiveFor] = useState<PropertyWithMyr | null>(null);
  const publish = useServerFn(publishProperty);

  const {data:items=[],isPending,isError,refetch:load} = useQuery({
    queryKey: ["landlord",ownerId,"property-inventory"], enabled:!!ownerId, retry:1, staleTime:0,
    queryFn: async ({signal})=>{
      const { data,error } = await supabase.from("properties").select("*").eq("owner_id", ownerId).order("created_at").abortSignal(signal);
      if(error) throw new Error("Could not load properties");
      return (data ?? []) as PropertyWithMyr[];
    },
  });

  const del = async (id: string) => {
    if (!confirm("Property delete karein? Iske saare rooms, tenants, bills bhi delete ho jayenge."))
      return;
    const { error } = await supabase.from("properties").delete().eq("id", id).eq("owner_id", ownerId).select("id").single();
    if (error) { alert("Could not delete this property. Please refresh and try again."); return; }
    load();
  };

  const togglePublish = async (p: PropertyWithMyr) => {
    setBusy(p.id);
    try {
      await publish({ data: { property_id: p.id, publish: !p.is_public_listing } });
      await load();
    } catch (e) {
      alert("Failed: " + (e instanceof Error ? e.message : "Please try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Properties"
        subtitle="Manage residential and commercial properties."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setShow(true);
            }}
          >
            <Plus className="size-4" /> Add property
          </Button>
        }
      />

      {isPending && <p role="status">Loading your properties…</p>}
      {isError && <p role="alert">Could not refresh your properties. <button onClick={()=>void load()} className="underline">Try again</button></p>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((p) => (
          <div key={p.id} className="rounded-2xl bg-card border border-border p-4 shadow-card">
            <div className="flex items-start gap-3">
              <div className="size-10 rounded-lg bg-primary/15 text-primary grid place-items-center">
                <Building2 className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">{p.name}</div>
                <div className="text-xs text-muted-foreground">{propertySummary(p.property_type,p.listing_details)}</div>
                <div className="text-xs text-muted-foreground">{p.city || "—"}</div>
              </div>
            </div>
            {p.address && <div className="mt-2 text-xs text-muted-foreground">{p.address}</div>}
            <div className="flex gap-2 mt-4 flex-wrap">
              <button
                onClick={() => {
                  setEditing(p);
                  setShow(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-accent"
              >
                <Pencil className="size-3" /> Edit
              </button>
              <button
                onClick={() => setLiveFor(p)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-accent"
                title="Add / manage live verified video"
              >
                <Video className="size-3" /> Live feed{p.has_verified_video ? " ✓" : ""}
              </button>
              <button
                onClick={() => togglePublish(p)}
                disabled={busy === p.id}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium disabled:opacity-60 ${p.is_public_listing ? "border border-border hover:bg-accent" : "bg-primary text-primary-foreground"}`}
              >
                {busy === p.id ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : p.is_public_listing ? (
                  <EyeOff className="size-3" />
                ) : (
                  <Globe2 className="size-3" />
                )}
                {p.is_public_listing ? "Unpublish Rentalos" : "Publish to Rentalos"}
              </button>
              <button
                onClick={() => del(p.id)}
                className="inline-flex items-center justify-center rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          </div>
        ))}
        {!isPending && !isError && items.length === 0 && (
          <div className="col-span-full">
            <EmptyState icon={Building2} title="No properties. Add your first one." />
          </div>
        )}
      </div>

      {show && (
        <PropertyForm
          initial={editing ?? undefined}
          onClose={() => setShow(false)}
          onSaved={() => {
            setShow(false);
            load();
          }}
        />
      )}
      {liveFor && (
        <div
          className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4"
          onClick={() => setLiveFor(null)}
        >
          <div
            className="bg-card border border-border rounded-2xl w-full max-w-md p-4 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">{liveFor.name} — Live feed</div>
              <button onClick={() => setLiveFor(null)} className="p-1 rounded-md hover:bg-accent">
                <X className="size-4" />
              </button>
            </div>
            <LiveFeedManager target={{ kind: "property", id: liveFor.id }} />
          </div>
        </div>
      )}
    </AppShell>
  );
}

function PropertyForm({
  initial,
  onClose,
  onSaved,
}: {
  initial?: Property;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ownerId = useLandlordOwner();
  const [type,setType] = useState(initial?.property_type ?? "");
  const [details,setDetails] = useState(()=>detailsFor(type,initial?.listing_details));
  const [name, setName] = useState(initial?.name ?? "");
  const [parts,setParts] = useState(() => addressParts((initial as {location_details?:unknown}|undefined)?.location_details));
  const [city, setCity] = useState(initial?.city ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [latitude, setLat] = useState<number | null>(initial?.latitude ?? null);
  const [longitude, setLng] = useState<number | null>(initial?.longitude ?? null);
  const [locating, setLocating] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const r = await getCurrentAddress();
      setAddress(r.address);
      setLat(r.lat);
      setLng(r.lng);
      const parts = r.address.split(",").map((s) => s.trim());
      if (parts.length >= 4 && !city) setCity(parts[parts.length - 4]);
    } catch (e) {
      alert("Location nahi mili: " + (e as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = propertyIssue(type,details) || addressIssue(parts,city,address,latitude,longitude);
    if (issue) return setFormError(issue);
    setSaving(true);
    const payload = {
      property_type: type,
      listing_details: detailsFor(type,details),
      location_details: addressParts(parts),
      name: name.trim(),
      city: city || null,
      address: address || null,
      notes: notes || null,
      latitude,
      longitude,
    };
    try {
      const result = initial
        ? await supabase.from("properties").update(payload).eq("id", initial.id).eq("owner_id", ownerId).select("id").single()
        : await supabase.from("properties").insert({ ...payload, owner_id: ownerId });
      if (result.error) throw result.error;
      onSaved();
    } catch (error) {
      setFormError(String((error as Error).message).includes("PROPERTY_TYPE_LIVE")
        ? "Unpublish all units before changing property type."
        : "Property could not save. Your details are still here. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-elevated">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="font-semibold">{initial ? "Edit property" : "Add property"}</h3>
          <button onClick={onClose} className="p-1 rounded-md hover:bg-accent">
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3 max-h-[75dvh] overflow-y-auto">
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <PropertyFields type={type} details={details} shared={!!initial} change={(next,values)=>{
            setType(next); setDetails(values); setFormError("");
          }}/>
          <Field label="Property name *">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={input}
            />
          </Field>
          {LOCATION_FIELDS.map(([k,label])=><Field key={k} label={label+" *"}>
            <input required maxLength={k==="pincode"?6:100} inputMode={k==="pincode"?"numeric":"text"}
              value={parts[k]} onChange={e=>setParts({...parts,[k]:e.target.value})} className={input}/>
          </Field>)}
          <Field label="City *">
            <input required value={city ?? ""} onChange={(e) => setCity(e.target.value)} className={input} />
          </Field>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-muted-foreground">Address</span>
              <button
                type="button"
                onClick={useMyLocation}
                disabled={locating}
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline disabled:opacity-60"
              >
                <MapPin className="size-3" /> {locating ? "Locating…" : "Use current location"}
              </button>
            </div>
            <textarea
              value={address ?? ""}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
              className={input}
            />
            {latitude != null && longitude != null && (
              <a
                href={`https://www.google.com/maps?q=${latitude},${longitude}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
              >
                <MapPin className="size-3" /> View on map ({latitude.toFixed(4)},{" "}
                {longitude.toFixed(4)})
              </a>
            )}
          </div>
          <Field label="Notes">
            <input
              value={notes ?? ""}
              onChange={(e) => setNotes(e.target.value)}
              className={input}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-sm rounded-lg border border-border"
            >
              Cancel
            </button>
            <button
              disabled={saving}
              className="px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const input =
  "w-full px-3 py-2 rounded-lg bg-background border border-input outline-none focus:ring-2 ring-ring/40";
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
