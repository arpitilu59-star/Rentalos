import { supabase } from "@/lib/supabase";
import { meterShare } from "@/lib/property-types";
import React, { useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Text } from "@/components/Text";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button, Card, ErrorText } from "@/components/ui";
import { Field } from "@/lib/ui2";
import { useColors, R, inr, dmy } from "@/theme";

type D = {
  room_id:string; is_pg:boolean; meter_count:number; meter_index:number;
  has_advance: boolean;
  paid_advance: { id: string; amount: number } | null;
  additional_charges: { label: string; amount: number }[];
  tenant: { id: string; name: string };
  room: string;
  rent_period_start: string;
  rent_period_end: string;
  elec_period_start: string;
  elec_period_end: string;
  due_date: string;
  rent_amount: number;
  prev_reading: number;
  curr_reading: number;
  electricity_per_unit: number;
  persons: number;
  water_per_person: number;
  cleaning_amount: number;
  previous_dues: number;
};
const d2 = (x: Date) =>
  `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;

/** Same maths as the web "Generate bill"; meter reading starts from the latest APPROVED reading. */
export default function BillNew() {
  const c = useColors();
  const router = useRouter();
  const qc = useQueryClient();
  const { tenant_id } = useLocalSearchParams<{ tenant_id: string }>();
  const q = useQuery({
    queryKey: ["bill-draft", tenant_id],
    queryFn: () => api<D>("l/bill/draft", { tenant_id }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [mode, setMode] = useState<"monthly" | "rent_advance" | "final">("monthly");
  const isAdvance = mode === "rent_advance";
  const isFinal = mode === "final";
  const [f, setF] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    const d = q.data;
    if (!d) return;
    setF({
      rent_period_start: d.rent_period_start,
      rent_period_end: d.rent_period_end,
      elec_period_start: d.elec_period_start,
      elec_period_end: d.elec_period_end,
      due_date: d.due_date,
      rent_amount: String(d.rent_amount),
      prev_reading: String(d.prev_reading),
      curr_reading: String(d.curr_reading),
      electricity_per_unit: String(d.electricity_per_unit),
      persons: String(d.persons),
      water_per_person: String(d.water_per_person),
      cleaning_amount: String(d.cleaning_amount),
      other_charges: "0",
      other_charges_note: "",
      previous_dues: String(d.previous_dues),
    });
  }, [q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const n = (k: string) => Math.max(0, Number(f[k]) || 0);
  const {units,amount:elec}=meterShare(n("curr_reading")-n("prev_reading"),n("electricity_per_unit"),q.data?.meter_count,q.data?.meter_index);
  const group=useMutation({
    mutationFn:async()=>{
      if(!q.data?.room_id) throw new Error("Select a PG room.");
      const args={_room:q.data.room_id,_start:f.rent_period_start,_end:f.rent_period_end,_from:f.elec_period_start,_to:f.elec_period_end,_due:f.due_date,_prev:n("prev_reading"),_curr:n("curr_reading")};
      const {data,error}=await supabase.rpc("pg_monthly_bills",args);
      if(error)throw new Error(error.message);
      const lines=data.lines.map((x:{name:string;rent:number;electricity:number;total:number})=>x.name+" · Rent ₹"+x.rent+" · Power ₹"+x.electricity+" · Total ₹"+x.total);
      const ok=await new Promise<boolean>(resolve=>Alert.alert("Review separate bills", [args._start+" – "+args._end,"Agreed rent and room charges only. Individual edits are excluded.", ...lines].join("\n"),[
        {text:"Cancel",style:"cancel",onPress:()=>resolve(false)},{text:"Create bills",onPress:()=>resolve(true)}
      ],{cancelable:false}));
      if(!ok)return false;
      const result=await supabase.rpc("pg_monthly_bills",{...args,_confirm:data});
      if(result.error)throw new Error(result.error.message);
      return true;
    },
    onSuccess:(created)=>{if(created){for(const key of ["bills","home","tenants"]) qc.invalidateQueries({queryKey:[key]});router.back();}}
  });
  const water = Math.max(1, n("persons")) * n("water_per_person");
  const additionalTotal = (q.data?.additional_charges ?? []).reduce((sum, x) => sum + Number(x.amount), 0);
  const credit = isFinal ? Number(q.data?.paid_advance?.amount ?? 0) : 0;
  const mismatch = isFinal && (!credit || credit !== n("rent_amount"));
  const total = isAdvance ? n("rent_amount") :
    additionalTotal - credit +
    n("rent_amount") +
    elec +
    water +
    n("cleaning_amount") +
    n("other_charges") +
    n("previous_dues");
  const save = useMutation({
    mutationFn: () => api("l/bill/create", {
      tenant_id, ...f,
      bill_kind: isAdvance ? "rent_advance" : "monthly",
      advance_bill_id: isFinal ? q.data?.paid_advance?.id : null,
      ...(isAdvance ? {prev_reading: 0, curr_reading: 0} : {}),
    }),
    onSuccess: () => {
      for (const k of ["bills", "home", "tenants"]) qc.invalidateQueries({ queryKey: [k] });
      router.back();
    },
  });
  const dateBtn = (k: string, label: string) => (
    <Pressable
      key={k}
      onPress={() => setPick(k)}
      style={{
        flex: 1,
        backgroundColor: c.card,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: R.m,
        padding: 11,
      }}
    >
      <Text style={{ color: c.muted, fontSize: 11 }}>{label}</Text>
      <Text style={{ color: c.text, fontWeight: "600" }}>{dmy(f[k])}</Text>
    </Pressable>
  );
  if (!q.data)
    return (
      <Text style={{ color: c.muted, padding: 20 }}>
        {q.error ? (q.error as Error).message : "Loading…"}
      </Text>
    );
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ color: c.text, fontSize: 18, fontWeight: "800" }}>
        {q.data.tenant.name} · Room {q.data.room}
      </Text>
      <Text style={{ color: c.muted, fontSize: 12 }}>Bill type</Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {(["monthly", "rent_advance", "final"] as const).map(kind => {
          if ((kind === "rent_advance" && q.data.has_advance) || (kind === "final" && !q.data.paid_advance)) return null;
          return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: mode === kind }}
            onPress={() => {setMode(kind); set("rent_amount")(String(q.data.rent_amount));}}
            style={{ borderRadius: R.m, padding: 12, borderWidth: 1, borderColor: mode===kind ? c.primary : c.border,
              backgroundColor: mode===kind ? c.soft : c.card }}>
            <Text style={{color: mode===kind ? c.primary : c.text, fontWeight:"700"}}>
              {kind === "monthly" ? "Monthly bill" : kind === "final" ? "Final month" : "Rent advance"}
            </Text>
          </Pressable>;
        })}
      </View>
      <Text style={{color:c.muted}}>{isAdvance ? "Only one month of rent. No utilities or extra charges." :
        isFinal ? "Use the paid advance once against the last month’s rent." : "Previous bills remain payable separately."}</Text>
      <Text style={{ color: c.muted, fontSize: 12 }}>Rent period</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {dateBtn("rent_period_start", "Se")}
        {dateBtn("rent_period_end", "Tak")}
      </View>
      {!isAdvance && <><Text style={{ color: c.muted, fontSize: 12 }}>Electricity period</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {dateBtn("elec_period_start", "Se")}
        {dateBtn("elec_period_end", "Tak")}
      </View></>}
      <View style={{ flexDirection: "row", gap: 8 }}>{dateBtn("due_date", "Last date")}</View>
      {pick ? (
        <DateTimePicker
          value={new Date(f[pick] ?? Date.now())}
          mode="date"
          onChange={(e, v) => {
            setPick(Platform.OS === "ios" ? pick : null);
            if (e.type !== "dismissed" && v) set(pick)(d2(v));
          }}
        />
      ) : null}
      {mode === "monthly" ? <Field
        label="Rent (₹)"
        value={f.rent_amount ?? ""}
        onChange={set("rent_amount")}
        keyboard="numeric"
      /> : <Text style={{ color:c.text, fontWeight:"700" }}>Rent {inr(n("rent_amount"))}</Text>}
      {!isAdvance && <>{(q.data.additional_charges ?? []).map((row, index) => <Text key={index} style={{ color: c.text }}>{row.label}: {inr(row.amount)}</Text>)}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Pichli reading"
            value={f.prev_reading ?? ""}
            onChange={set("prev_reading")}
            keyboard="numeric"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Abhi ki reading"
            value={f.curr_reading ?? ""}
            onChange={set("curr_reading")}
            keyboard="numeric"
          />
        </View>
      </View>
      <Field
        label="Bijli rate (₹ / unit)"
        editable={!q.data?.is_pg} value={f.electricity_per_unit ?? ""}
        onChange={set("electricity_per_unit")}
        keyboard="numeric"
        hint="Reading wahi dikhti hai jo aapne approve ki hai."
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Log" editable={!q.data?.is_pg} value={f.persons ?? ""} onChange={set("persons")} keyboard="numeric" />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Paani / person (₹)"
            editable={!q.data?.is_pg} value={f.water_per_person ?? ""}
            onChange={set("water_per_person")}
            keyboard="numeric"
          />
        </View>
      </View>
      <Field
        label="Safai (₹)"
        value={f.cleaning_amount ?? ""}
        onChange={set("cleaning_amount")}
        keyboard="numeric"
      />
      <Field
        label="Pichla baaki (₹)"
        value={f.previous_dues ?? ""}
        onChange={set("previous_dues")}
        keyboard="numeric"
      />
      <Field
        label="Extra charges (₹)"
        value={f.other_charges ?? ""}
        onChange={set("other_charges")}
        keyboard="numeric"
      />
      <Field
        label="Extra charges ka note"
        value={f.other_charges_note ?? ""}
        onChange={set("other_charges_note")}
      />
      </>}
      {mismatch && <Text style={{color:c.warn}}>The rent has changed. Review the advance before settlement.</Text>}
      <Card style={{ gap: 3 }}>
        {isFinal && <Text style={{color:c.primary}}>Advance applied {inr(-credit)}</Text>}
        {!isAdvance && <>
        <Text style={{ color: c.muted, fontSize: 13 }}>
          Bijli: {units} unit × {inr(n("electricity_per_unit"))} = {inr(elec)}
        </Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>Paani: {inr(water)}</Text></>}
        <Text style={{ color: c.text, fontSize: 20, fontWeight: "800" }}>Total {inr(total)}</Text>
      </Card>
      {!isAdvance && !isFinal && (q.data?.meter_count??0)>1 && <>
        <Text style={{color:c.text}}>Shared meter · {q.data?.meter_count} tenants</Text>
        <Button title="Review separate bills for all tenants" busy={group.isPending} disabled={save.isPending} onPress={()=>group.mutate()}/>
      </>}
      <ErrorText error={group.error ?? save.error} />
      {!mismatch && !!f.rent_period_start && <Button title="Bill banayein" busy={save.isPending} disabled={group.isPending} onPress={() => save.mutate()} />}
    </ScrollView>
  );
}
