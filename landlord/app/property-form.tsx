import { LOCATION_FIELDS, addressParts, addressIssue } from "@/lib/property-types";
import { PropertyFields } from "@/components/PropertyFields";
import { detailsFor, propertyPayload, type ListingDetails } from "@/lib/property-types";
import React, { useEffect, useState } from "react";
import { ScrollView } from "react-native";
import * as Location from "expo-location";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button, ErrorText } from "@/components/ui";
import { Field, useUnsavedGuard } from "@/lib/ui2";
import { Text } from "@/components/Text";
import { useColors } from "@/theme";

type P = {
  property_type: string|null;
  listing_details?: unknown;
  location_details?: unknown;
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
};

export default function PropertyForm() {
  const c = useColors();
  const router = useRouter();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const guard = useUnsavedGuard();
  const props = useQuery({
    queryKey: ["props"],
    queryFn: () => api<{ properties: P[] }>("l/properties"),
  });
  const initial = props.data?.properties.find((p) => p.id === id);
  const [type,setType] = useState("");
  const [details,setDetails] = useState<ListingDetails>({});
  const [name, setName] = useState("");
  const [parts,setParts]=useState(()=>addressParts(null));
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [locErr, setLocErr] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    if (initial) {
      setType(initial.property_type??"");
      setDetails(detailsFor(initial.property_type,initial.listing_details));
      setParts(addressParts(initial.location_details));
      setName(initial.name);
      setCity(initial.city ?? "");
      setAddress(initial.address ?? "");
      if (initial.latitude != null && initial.longitude != null)
        setGeo({ lat: initial.latitude, lng: initial.longitude });
    }
  }, [initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = async () => {
    setLocErr(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted")
        throw new Error(
          "Location permission chahiye. Property par jaakar 'Use current location' dabayein.",
        );
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      guard.mark();
      setGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      const [r] = await Location.reverseGeocodeAsync(pos.coords).catch(() => []);
      if (r) {
        if (!city) setCity(r.city ?? r.subregion ?? "");
        if (!address)
          setAddress(
            [r.name, r.street, r.district, r.city ?? r.subregion, r.postalCode]
              .filter(Boolean)
              .join(", "),
          );
      }
    } catch (e) {
      setLocErr(e instanceof Error ? e.message : "Location nahi mili.");
    } finally {
      setLocating(false);
    }
  };
  const save = useMutation({
    mutationFn: () =>
      api<{ id: string }>("l/property/save", {
        id,
        name,
        ...propertyPayload(type,details),
        location_details: addressParts(parts),
        city,
        address,
        latitude: geo?.lat ?? null,
        longitude: geo?.lng ?? null,
      }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["props"] });
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["listing"] });
      guard.clear();
      if (id) router.back();
      else router.replace({ pathname: "/room-form", params: { property_id: result.id } } as never);
    },
  });
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ color: c.text, fontSize: 25, fontWeight: "800" }}>
        Pehle property ki details
      </Text>
      <Text style={{ color: c.muted, lineHeight: 21 }}>
        Step 1 of 3 · Iske baad room, rent aur photos add karenge. Details save hone par draft ban
        jayega.
      </Text>
      <PropertyFields type={type} details={details} shared={!!id} change={(next,values)=>{
        guard.mark();setType(next);setDetails(values);save.reset();
      }}/>
      <Field
        label="Property ka naam"
        value={name}
        onChange={guard.wrap(setName)}
        required
        placeholder="Sharma PG"
      />
      <Button
        kind="ghost"
        title={
          locating
            ? "Location dhoondh raha hai…"
            : geo
              ? "📍 Location mil gayi — dobara lein"
              : "📍 Use current location (property par khade hokar)"
        }
        onPress={here}
        busy={locating}
      />
      {geo ? (
        <Text style={{ color: c.ok, fontSize: 12 }}>
          Map location save hogi ({geo.lat.toFixed(4)}, {geo.lng.toFixed(4)}). Isi se tenants 'near
          me' mein aapko dekhte hain.
        </Text>
      ) : (
        <Text style={{ color: c.muted, fontSize: 12 }}>
          Room list karne ke liye map location zaroori hai.
        </Text>
      )}
      {locErr ? <Text style={{ color: c.danger, fontSize: 13 }}>{locErr}</Text> : null}
      {LOCATION_FIELDS.map(([k,label])=><Field key={k} label={label} required value={parts[k]}
        keyboard={k==="pincode"?"numeric":undefined} onChange={guard.wrap((v:string)=>setParts(prev=>({...prev,[k]:v})))}/>)}
      <Field
        label="City"
        value={city}
        onChange={guard.wrap(setCity)}
        required
        placeholder="Jaipur"
      />
      <Field
        label="Poora address"
        value={address}
        onChange={guard.wrap(setAddress)}
        required
        multiline
      />
      <Text style={{color:c.muted}}>{addressIssue(parts,city,address,geo?.lat,geo?.lng)}</Text>
      <ErrorText error={save.error} />
      <Button
        title={id ? "Save changes" : "Save & add a room"}
        busy={save.isPending}
        disabled={name.trim().length < 2 || !!addressIssue(parts,city,address,geo?.lat,geo?.lng)}
        onPress={() => save.mutate()}
      />
    </ScrollView>
  );
}
