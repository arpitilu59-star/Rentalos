import { unitNumber } from "@/lib/property-types";
import { pgRent, addressIssue, bedSummary } from "@/lib/property-types";
import { fullHome, homeSize, nonResidential, propertyName, propertySummary, propertyIssue } from "@/lib/property-types";
import { useLandlordOwner } from "@/lib/landlord-owner";
import { AdditionalCharges } from "@/components/AdditionalCharges";
import {
  AdditionalCharges as ChargesSchema,
  type AdditionalCharge,
} from "@/lib/additional-charges";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatINR, type Property, type Room } from "@/lib/db";
import { publishRoom } from "@/lib/bookings.functions";
import { RoomOfferSettings } from "@/components/RoomOfferSettings";
import { Plus, Pencil, Trash2, X, Globe2, EyeOff, Loader2, Video } from "lucide-react";
import { LiveFeedManager } from "@/components/LiveFeedManager";
import {
  OCCUPANT_TYPES,
  OCCUPANT_LABEL,
  ROOM_SIZES,
  ROOM_SIZE_LABEL,
  roomProfileMissing,
  roomProfileLabel,
} from "@/lib/room-profile";

type RoomWithMyr = Room & {
  is_public?: boolean;
  myr_available?: boolean;
  has_verified_video?: boolean;
  capacity?: number;
  auto_unpublished?: boolean;
  occupant_type?: string | null;
  room_size?: string | null;
};

export const Route = createFileRoute("/_authenticated/rooms")({ component: RoomsPage });

function RoomsPage() {
  const ownerId = useLandlordOwner();
  const nav = useNavigate();
  const [editing, setEditing] = useState<RoomWithMyr | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [filterProp, setFilterProp] = useState<string>("all");
  const [busyRoom, setBusyRoom] = useState<string | null>(null);
  const [review, setReview] = useState<RoomWithMyr | null>(null);
  const [liveFor, setLiveFor] = useState<RoomWithMyr | null>(null);
  const doPublishRoom = useServerFn(publishRoom);

  const {data, isPending, isError, refetch:load} = useQuery({
    queryKey: ["landlord",ownerId,"room-inventory"], enabled:!!ownerId, retry:1, staleTime:0,
    queryFn: async ({signal})=>{
      const [{data:r,error:roomError},{data:t,error:tenantError},{data:p,error:propertyError}] = await Promise.all([
        supabase.from("rooms").select("*").eq("owner_id", ownerId).order("room_number").abortSignal(signal),
        supabase.from("tenants").select("room_id,name").eq("owner_id", ownerId).eq("active", true).abortSignal(signal),
        supabase.from("properties").select("*").eq("owner_id", ownerId).order("name").abortSignal(signal),
      ]);
      if(roomError || tenantError || propertyError) throw new Error("Could not load units");
      const ownedProperties = new Set((p ?? []).map(property => property.id));
      return {
        rooms:(r ?? []).filter(room => ownedProperties.has(room.property_id)) as RoomWithMyr[],
        tenants:t ?? [], properties:(p ?? []) as Property[],
      };
    },
  });
  const {rooms=[],tenants=[],properties=[]} = data ?? {};

  const tenantsByRoom = (id: string) => tenants.filter((t) => t.room_id === id);
  const propName = (id: string) => properties.find((p) => p.id === id)?.name ?? "—";

  const propertyOf = (r: RoomWithMyr) => properties.find(p=>p.id===r.property_id);
  const unit = (r: RoomWithMyr) => nonResidential(propertyOf(r)?.property_type);
  const profile = (r: RoomWithMyr) => {
    const p = propertyOf(r);
    return unit(r) ? propertySummary(p?.property_type,p?.listing_details) : roomProfileLabel(r);
  };
  const missingFor = (r: RoomWithMyr) => {
    const p = propertyOf(r);
    if (unit(r)) return [];
    if (fullHome(p?.property_type) && !homeSize(r.room_size) && !propertyIssue(p?.property_type,p?.listing_details))
      return ["apartment layout (1 RK or BHK)"];
    return roomProfileMissing(r);
  };
  const togglePublish = async (r: RoomWithMyr) => {
    if (!r.is_public) {
      const prop=propertyOf(r);
      const issue=addressIssue((prop as {location_details?:unknown})?.location_details,prop?.city,prop?.address,prop?.latitude,prop?.longitude);
      if (issue) { alert(issue+" Open Properties to finish the address."); return; }
      const missing = missingFor(r);
      if (missing.length) {
        alert(`Before publishing, please add: ${missing.join(" and ")}.`);
        setEditing(r);
        setShowForm(true);
        return;
      }
    }
    setBusyRoom(r.id);
    try {
      await doPublishRoom({ data: { room_id: r.id, publish: !r.is_public } });
      await load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Couldn't update this room. Please try again.");
    }
    setBusyRoom(null);
  };
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this room? Tenants & bills will be removed too.")) return;
    const { error } = await supabase.from("rooms").delete().eq("id", id).eq("owner_id", ownerId).select("id").single();
    if (error) { alert("Could not delete this room. Please refresh and try again."); return; }
    load();
  };

  const filtered = filterProp === "all" ? rooms : rooms.filter((r) => r.property_id === filterProp);

  return (
    <AppShell>
      <PageHeader
        title="Rooms"
        subtitle="Manage rooms, shops and other rental units."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
            disabled={properties.length === 0 || isError}
          >
            <Plus className="size-4" /> Add room or unit
          </Button>
        }
      />

      {isPending ? <p role="status">Loading rooms and units…</p> : isError ? (
        <p role="alert">Could not load your units. <button onClick={()=>void load()} className="underline">Try again</button></p>
      ) : properties.length === 0 ? (
        <EmptyState
          title="Add a property first to start creating rooms or units."
          action={
            <Link to="/properties" className="text-primary font-medium text-sm hover:underline">
              Property add karein →
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-4">
            <select
              value={filterProp}
              onChange={(e) => setFilterProp(e.target.value)}
              className="px-3 py-2 rounded-lg bg-card border border-input text-sm"
            >
              <option value="all">All properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {propertyName(p.property_type)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((r) => {
              const occ = tenantsByRoom(r.id);
              const cap = r.capacity ?? 1;
              const full = occ.length >= cap;
              return (
                <div
                  key={r.id}
                  className="rounded-2xl bg-card border border-border p-4 shadow-card"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs text-muted-foreground">{propName(r.property_id)}</div>
                      <div className="text-2xl font-semibold">{unit(r) ? "Unit" : "Room"} {unitNumber(r.room_number)}</div>
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${occ.length ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}
                    >
                      {occ.length
                        ? bedSummary(cap,occ.length)
                        : cap > 1
                          ? `Empty · ${cap} beds`
                          : "Empty"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-medium">
                    {profile(r) ?? (
                      <span className="text-amber-600">
                        Add who it's for + room size to publish
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px]">
                    {full ? (
                      <span className="text-amber-600">
                        Full · hidden from Rentalos
                        {r.auto_unpublished
                          ? " — shows again automatically when a tenant leaves"
                          : ""}
                      </span>
                    ) : r.is_public && !propertyOf(r)?.is_public_listing ? (
                      <Link to="/properties" className="text-primary underline">Hidden · publish the property first</Link>
                    ) : r.is_public ? (
                      <span className="text-success">Live on Rentalos</span>
                    ) : (
                      <span className="text-muted-foreground">Not published</span>
                    )}
                  </div>
                  <div className="mt-3 text-sm space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Rent</span>
                      <span className="font-medium">{formatINR(Number(r.rent_amount))}{propertyOf(r)?.property_type==="pg" && " / bed"}</span>
                    </div>
                    {r.water_per_person != null && (
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Water/person</span>
                        <span className="font-medium">{formatINR(Number(r.water_per_person))}</span>
                      </div>
                    )}
                    {r.cleaning_amount != null && (
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Cleaning</span>
                        <span className="font-medium">{formatINR(Number(r.cleaning_amount))}</span>
                      </div>
                    )}
                    {occ.length > 0 && (
                      <div className="mt-2 text-xs text-muted-foreground">
                        {occ.map((t) => t.name).join(", ")}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 mt-4 flex-wrap">
                    <button
                      onClick={() => {
                        setEditing(r);
                        setShowForm(true);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-accent"
                    >
                      <Pencil className="size-3" /> Edit
                    </button>
                    <button
                      onClick={() => setLiveFor(r)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-accent"
                      title="Live verified video"
                    >
                      <Video className="size-3" />
                      Photos & video {r.has_verified_video ? "✓" : ""}
                    </button>
                    <button
                      onClick={() => (r.is_public ? void togglePublish(r) : setReview(r))}
                      disabled={busyRoom === r.id || (full && !r.is_public)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium disabled:opacity-60 ${r.is_public ? "border border-border" : "bg-primary text-primary-foreground"}`}
                      title={
                        full && !r.is_public
                          ? "Room is full — it is published again automatically when a tenant leaves"
                          : r.is_public
                            ? "Remove from Rentalos"
                            : "Show on Rentalos"
                      }
                    >
                      {busyRoom === r.id ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : r.is_public ? (
                        <EyeOff className="size-3" />
                      ) : (
                        <Globe2 className="size-3" />
                      )}{" "}
                      {r.is_public ? "Unpublish" : "Review & publish"}
                    </button>
                    <button
                      aria-label={"Delete room " + r.room_number}
                      onClick={() => handleDelete(r.id)}
                      className="inline-flex items-center justify-center rounded-lg border border-border px-2 py-1.5 text-xs hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="col-span-full">
                <EmptyState title="No rooms yet. Click Add room." />
              </div>
            )}
          </div>
        </>
      )}

      {review && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Review room listing"
            className="w-full max-w-md rounded-3xl bg-card p-6 shadow-elevated"
          >
            <h2 className="text-xl font-semibold">Review {unit(review) ? "unit" : "room"} {unitNumber(review.room_number)}</h2>
            <p className="mt-2">
              {propName(review.property_id)} · {formatINR(Number(review.rent_amount))}/month ·{" "}
              {unit(review) ? "1 unit" : (review.capacity ?? 1) + " beds"}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {profile(review) ?? "Add room size and who can rent before publishing."}
            </p>
            {!propertyOf(review)?.is_public_listing && (
              <p className="mt-3 rounded-xl bg-muted p-3 text-sm">
                This property is private. Publish {propName(review.property_id)} in Properties, then return here to publish this unit.
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setReview(null)}>
                Back
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setLiveFor(review);
                  setReview(null);
                }}
              >
                Photos & video
              </Button>
              {!propertyOf(review)?.is_public_listing && !missingFor(review).length ? (
                <Button onClick={()=>void nav({to:"/properties"})}>Open properties</Button>
              ) : <Button
                onClick={() => {
                  setReview(null);
                  void togglePublish(review);
                }}
              >
                {missingFor(review).length ? "Complete room details" : unit(review) ? "Publish unit" : "Publish room"}
              </Button>}
            </div>
          </section>
        </div>
      )}
      {showForm && (
        <RoomForm
          properties={properties}
          initial={editing ?? undefined}
          onClose={() => setShowForm(false)}
          onSaved={(created) => {
            setShowForm(false);
            if (created) setReview(created);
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
              <div className="font-semibold text-sm">Room {liveFor.room_number} — Live feed</div>
              <button onClick={() => setLiveFor(null)} className="p-1 rounded-md hover:bg-accent">
                <X className="size-4" />
              </button>
            </div>
            <LiveFeedManager target={{ kind: "room", id: liveFor.id }} />
          </div>
        </div>
      )}
    </AppShell>
  );
}

function RoomForm({
  properties,
  initial,
  onClose,
  onSaved,
}: {
  properties: Property[];
  initial?: Room;
  onClose: () => void;
  onSaved: (created?: RoomWithMyr) => void;
}) {
  const ownerId = useLandlordOwner();
  const [property_id, setProp] = useState(initial?.property_id ?? properties[0]?.id ?? "");
  const property = properties.find(p=>p.id===property_id);
  const commercial = nonResidential(property?.property_type);
  const home = fullHome(property?.property_type) && !propertyIssue(property?.property_type,property?.listing_details);
  const [room_number, setRoomNumber] = useState(initial?.room_number ?? "");
  const pg = property?.property_type==="pg";
  const [rentMode,setRentMode]=useState<"room"|"bed">("bed");
  const [rent_amount, setRent] = useState(initial?.rent_amount?.toString() ?? "");
  const [water_per_person, setWater] = useState(initial?.water_per_person?.toString() ?? "");
  const [cleaning_amount, setCleaning] = useState(initial?.cleaning_amount?.toString() ?? "");
  const [charges, setCharges] = useState<AdditionalCharge[]>(initial?.additional_charges ?? []);
  const [electricity, setElectricity] = useState(String(initial?.electricity_per_unit ?? 0));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [capacity, setCapacity] = useState(
    String((initial as { capacity?: number } | undefined)?.capacity ?? 1),
  );
  const [occupant, setOccupant] = useState<string>(
    (initial as { occupant_type?: string | null } | undefined)?.occupant_type ?? "",
  );
  const [size, setSize] = useState<string>(
    (initial as { room_size?: string | null } | undefined)?.room_size ?? "",
  );
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const price=pgRent(Number(capacity),rent_amount,rentMode);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    if(pg && !price){ setSaving(false); setFormError("Use 1–50 beds and a rent divisible equally in paise."); return; }
    const validated = ChargesSchema.safeParse(charges);
    if (!validated.success) {
      setFormError(validated.error.issues[0].message);
      setSaving(false);
      return;
    }
    const payload = {
      additional_charges: validated.data,
      electricity_per_unit: Number(electricity) || 0,
      property_id,
      room_number: room_number.trim(),
      rent_amount: pg ? price!.bed : Number(rent_amount) || 0,
      water_per_person: water_per_person === "" ? 0 : Number(water_per_person),
      cleaning_amount: cleaning_amount === "" ? 0 : Number(cleaning_amount),
      notes: notes || null,
      capacity: commercial ? 1 : Math.min(50, Math.max(1, Math.round(Number(capacity)) || 1)),
      occupant_type: commercial ? null : occupant || null,
      room_size: commercial || (home && !homeSize(size)) ? null : size || null,
    };
    try {
      const result = initial
        ? await supabase.from("rooms").update(payload).eq("id", initial.id).eq("owner_id", ownerId).select("*").single()
        : await supabase
            .from("rooms")
            .insert({ ...payload, owner_id: ownerId })
            .select("*")
            .single();
      if (result.error) throw result.error;
      onSaved(initial ? undefined : (result.data as RoomWithMyr));
    } catch {
      setFormError("Room could not save. Check the details and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-elevated">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="font-semibold">{initial ? "Edit room" : "Add room"}</h3>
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
          <Field label="Property">
            <select
              required
              value={property_id}
              onChange={(e) => setProp(e.target.value)}
              className={input}
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {propertyName(p.property_type)}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-sm text-muted-foreground">{propertySummary(property?.property_type,property?.listing_details)}</p>
          <Field label={commercial ? "Unit number or name" : "Room number"}>
            <input
              required
              value={room_number}
              onChange={(e) => setRoomNumber(e.target.value)}
              className={input}
            />
          </Field>
          {pg && <>
          <Field label="Number of beds in this room">
            <input required type="number" min="1" max="50" value={capacity} onChange={e=>setCapacity(e.target.value)} className={input}/>
          </Field>
          <Field label="Set monthly rent by">
            <select className={input} value={rentMode} onChange={e=>{
              const next=e.target.value as "bed"|"room"; setRentMode(next); if(price)setRent(String(price[next]));
            }}><option value="bed">Rent per bed</option><option value="room">Total room rent</option></select>
          </Field></>}
          <Field label={pg ? rentMode==="bed"?"Rent per bed (₹)":"Total room rent (₹)" : "Rent amount (₹)"}>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={rent_amount}
              onChange={(e) => setRent(e.target.value)}
              className={input}
            />
          </Field>
          {pg && <p className="rounded-xl bg-muted p-3 text-sm" aria-live="polite">{price
            ? "₹"+price.bed+" per bed · ₹"+price.room+" total per month. Electricity is shared by current tenants."
            : "Enter a bed count and an amount that splits equally in paise."}</p>}
          <AdditionalCharges value={charges} onChange={setCharges} />
          <details className="rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Metered charges & existing rates
            </summary>
            <p className="my-2 text-xs text-muted-foreground">
              These room-specific rates are preserved for existing bills. Set a rate to zero if you
              replace it with a flat additional charge.
            </p>
            <Field label="Electricity (₹ / unit)">
              <input
                type="number"
                min="0"
                step="0.01"
                value={electricity}
                onChange={(e) => setElectricity(e.target.value)}
                className={input}
              />
            </Field>
            <Field label="Water (₹ / person)">
              <input
                type="number"
                min="0"
                step="0.01"
                value={water_per_person}
                onChange={(e) => setWater(e.target.value)}
                className={input}
              />
            </Field>
            <Field label="Existing cleaning charge (₹)">
              <input
                type="number"
                min="0"
                step="0.01"
                value={cleaning_amount}
                onChange={(e) => setCleaning(e.target.value)}
                className={input}
              />
            </Field>
          </details>
          {!commercial && <><Field label="Who will live here? (required to publish)">
            <div className="flex flex-wrap gap-2">
              {OCCUPANT_TYPES.map((o) => (
                <button
                  type="button"
                  key={o}
                  onClick={() => setOccupant(o)}
                  className={`px-3 py-1.5 rounded-full border text-xs ${occupant === o ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}
                >
                  {OCCUPANT_LABEL[o]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Room size (required to publish)">
            <div className="flex flex-wrap gap-2">
              {ROOM_SIZES.filter(z=>!home || homeSize(z)).map((z) => (
                <button
                  type="button"
                  key={z}
                  onClick={() => setSize(z)}
                  className={`px-3 py-1.5 rounded-full border text-xs ${size === z ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}
                >
                  {ROOM_SIZE_LABEL[z]}
                </button>
              ))}
            </div>
          </Field>
          {!pg && <Field label="Tenant slots (beds)">
            <input
              type="number"
              min="1"
              max="50"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className={input}
            />
            <span className="text-[11px] text-muted-foreground">
              1 for a private room. The room is hidden from Rentalos once every slot has an active
              tenant, and shown again when one leaves.
            </span>
          </Field>}
          </>}
          <Field label="Notes">
            <input
              value={notes ?? ""}
              onChange={(e) => setNotes(e.target.value)}
              className={input}
            />
          </Field>
          {initial?.id && <RoomOfferSettings roomId={initial.id} />}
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
