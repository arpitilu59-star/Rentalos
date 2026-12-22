import React, { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { showAlert } from "@/lib/localized-alert";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "@/components/Text";
import { api } from "@/lib/api";
import { Button, Card, ErrorText } from "@/components/ui";
import { SkeletonList } from "@/components/Skeleton";
import { Field, Pill, Row } from "@/lib/ui2";
import { useRouter } from "expo-router";
import { useColors, inr, dmy } from "@/theme";

type Detail = {
  bill: {
    id: string;
    status: string;
    total_amount: number;
    amount_paid: number;
    due_date: string | null;
    rent_period_start: string | null;
    rent_period_end: string | null;
    bill_kind?: string;
    advance_credit?: number;
    rent_amount: number;
    electricity_amount: number;
    units_consumed: number;
    prev_reading: number;
    curr_reading: number;
    water_amount: number;
    cleaning_amount: number;
    other_charges: number;
    other_charges_note: string | null;
    previous_dues: number;
    tenants: { name: string; phone: string } | null;
    rooms: { room_number: string } | null;
  };
  payments: Array<{
    id: string;
    amount: number;
    method: string | null;
    paid_on: string | null;
    created_at: string;
    verification_status: string | null;
  }>;
  whatsapp_ready: boolean;
  has_upi: boolean;
};

export default function BillDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["bill", id],
    queryFn: () => api<Detail>("l/bill", { bill_id: id }),
  });
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [amt, setAmt] = useState("");
  const [pauseTo, setPauseTo] = useState("");

  const openLink = async (url: string, what: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      showAlert(what, "Link khul nahi paya. Phone mein WhatsApp / browser check karein.");
    }
  };

  // PDF: server builds it → opens in the phone's PDF viewer/browser where Download / Share is available.
  const pdf = useMutation({
    mutationFn: () => api<{ pdf_url: string }>("l/bill/pdf", { bill_id: id }),
    onSuccess: (r) => openLink(r.pdf_url, "PDF"),
  });
  const autoSend = useMutation({
    mutationFn: (kind: "pdf" | "reminder" | "receipt") =>
      api<{message: string}>("l/bill/auto-send", {bill_id:id, kind}),
    retry: false,
    onSuccess: (result) => {
      setNote(result.message);
      void qc.invalidateQueries({queryKey:["bill", id]});
    },
  });
  const paid = useMutation({
    mutationFn: (p: { method: string; amount?: number }) =>
      api<{ status: string; receipt: string }>("l/bill/paid", { bill_id: id, ...p }),
    onSuccess: (r) => {
      setAmt("");
      const msg: Record<string, string> = {
        sent: "Receipt tenant ko email kar di gayi ✓",
        no_email:
          "Tenant ka email nahi hai, isliye receipt email nahi gayi. WhatsApp receipt bhej sakte hain.",
        not_configured: "Email service set nahi hai. WhatsApp receipt bhej sakte hain.",
        failed: "Receipt email nahi ja saki. WhatsApp receipt bhej sakte hain.",
      };
      if (msg[r.receipt]) showAlert("Payment save ho gaya", msg[r.receipt]);
      for (const k of ["bills", "home", "tenants", "bill"]) qc.invalidateQueries({ queryKey: [k] });
    },
  });

  const pause = useMutation({
    mutationFn: (until: string) => api("l/bill/pause", { bill_id: id, until }),
    onSuccess: () => setNote("Reminders ruk gaye ✓"),
  });
  const del = useMutation({
    mutationFn: () => api("l/bill/delete", { bill_id: id }),
    onSuccess: () => {
      for (const k of ["bills", "home", "tenants"]) qc.invalidateQueries({ queryKey: [k] });
      router.back();
    },
  });

  if (q.isLoading) return <SkeletonList n={3} height={120} />;
  const d = q.data;
  if (!d)
    return (
      <View style={{ padding: 16 }}>
        <ErrorText error={q.error} />
      </View>
    );
  const b = d.bill;
  const left = Number(b.total_amount) - Number(b.amount_paid ?? 0);
  const today = new Date().toISOString().slice(0, 10);
  const late = b.status !== "paid" && !!b.due_date && b.due_date < today;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: c.text, fontWeight: "800", fontSize: 17, flex: 1 }}>
            {b.tenants?.name ?? "Tenant"} · Room {b.rooms?.room_number ?? "—"}
          </Text>
          <Pill
            text={
              b.status === "paid"
                ? "Paid"
                : late
                  ? "Overdue"
                  : b.status === "partial"
                    ? "Partial"
                    : "Pending"
            }
            tone={b.status === "paid" ? "ok" : late ? "danger" : "warn"}
          />
        </View>
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {dmy(b.rent_period_start)} – {dmy(b.rent_period_end)} · Due {dmy(b.due_date)}
        </Text>
      </Card>

      <Card style={{ gap: 4 }}>
        <Row k={b.bill_kind === "rent_advance" ? "Rent advance" : "Rent"} v={inr(b.rent_amount)} />
        {Number(b.advance_credit) > 0 && <Row k="Advance applied" v={inr(-Number(b.advance_credit))} />}
        <Row
          k={`Bijli (${b.units_consumed} units)`}
          v={`${inr(b.electricity_amount)}  ·  ${b.prev_reading}→${b.curr_reading}`}
        />
        <Row k="Water" v={inr(b.water_amount)} />
        <Row k="Cleaning" v={inr(b.cleaning_amount)} />
        {Number(b.other_charges) > 0 ? (
          <Row k={b.other_charges_note || "Other"} v={inr(b.other_charges)} />
        ) : null}
        {Number(b.previous_dues) > 0 ? <Row k="Pichla baaki" v={inr(b.previous_dues)} /> : null}
        <Row k="Total" v={inr(b.total_amount)} />
        <Row k="Mila" v={inr(b.amount_paid ?? 0)} />
        {b.status !== "paid" ? <Row k="Baaki" v={inr(left)} /> : null}
      </Card>

      <ErrorText error={autoSend.error ?? pdf.error ?? paid.error ?? pause.error ?? del.error} />
      <Card style={{gap:10}}>
        <Text style={{color:c.text,fontWeight:"700"}}>RentalOS WhatsApp</Text>
        <Button title="Auto-send PDF" busy={autoSend.isPending && autoSend.variables==="pdf"}
          disabled={autoSend.isPending} onPress={() => {setNote(null); autoSend.mutate("pdf");}} />
        {b.status !== "paid" && left > 0 && (
          <Button kind="ghost" title="🔔 Payment reminder bhejein (WhatsApp)" busy={autoSend.isPending && autoSend.variables==="reminder"}
            disabled={autoSend.isPending} onPress={() => {setNote(null); autoSend.mutate("reminder");}} />
        )}
        {Number(b.amount_paid ?? 0)>0 && (
          <Button kind="ghost" title="✅ Payment receipt bhejein (WhatsApp)" busy={autoSend.isPending && autoSend.variables==="receipt"}
            disabled={autoSend.isPending} onPress={() => {setNote(null); autoSend.mutate("receipt");}} />
        )}
        {note ? <Text accessibilityLiveRegion="polite" style={{color:c.text,fontSize:14}}>{note}</Text> : null}
      </Card>
      <Button kind="ghost" title="PDF download / share" busy={pdf.isPending} onPress={() => pdf.mutate()} />

      {b.status !== "paid" ? (
        <Card style={{ gap: 8 }}>
          <Field
            label="Kitne mile? (partial payment)"
            value={amt}
            onChange={setAmt}
            keyboard="numeric"
            hint={`Baaki ${inr(left)} — khaali chhodein to poora`}
          />
          <Button
            kind="ghost"
            title="Ye amount record karein"
            disabled={!amt || Number(amt) <= 0 || Number(amt) > left}
            onPress={() =>
              showAlert(`${inr(Number(amt))} mile?`, "Payment record ho jayegi.", [
                { text: "Nahi" },
                {
                  text: "Cash",
                  onPress: () => paid.mutate({ method: "cash", amount: Number(amt) }),
                },
                {
                  text: "UPI/Bank",
                  onPress: () => paid.mutate({ method: "upi", amount: Number(amt) }),
                },
              ])
            }
          />
          <Field
            label="Reminders band karein (YYYY-MM-DD tak)"
            value={pauseTo}
            onChange={setPauseTo}
            placeholder="2026-11-30"
          />
          <Button
            kind="ghost"
            title="Reminders roken"
            disabled={!/^\d{4}-\d{2}-\d{2}$/.test(pauseTo)}
            busy={pause.isPending}
            onPress={() => pause.mutate(pauseTo)}
          />
        </Card>
      ) : null}
      {b.status !== "paid" ? (
        <Button
          title="Poora paid mark karein"
          onPress={() =>
            showAlert(`${inr(left)} mil gaye?`, "Bill 'paid' mark ho jayega.", [
              { text: "Nahi" },
              { text: "Cash mila", onPress: () => paid.mutate({ method: "cash" }) },
              { text: "UPI/Bank mila", onPress: () => paid.mutate({ method: "upi" }) },
            ])
          }
        />
      ) : null}

      {!d.payments.length && Number(b.amount_paid ?? 0) === 0 ? (
        <Button
          kind="danger"
          title="Bill delete karein"
          busy={del.isPending}
          onPress={() =>
            showAlert("Bill delete karein?", "Ye wapas nahi aayega.", [
              { text: "Nahi" },
              { text: "Delete", style: "destructive", onPress: () => del.mutate() },
            ])
          }
        />
      ) : null}

      {d.payments.length ? (
        <Card style={{ gap: 4 }}>
          <Text style={{ color: c.text, fontWeight: "800" }}>Payments</Text>
          {d.payments.map((p) => (
            <Row
              key={p.id}
              k={`${dmy(p.paid_on ?? p.created_at)} · ${p.method ?? "—"}${
                p.verification_status && p.verification_status !== "verified"
                  ? ` (${p.verification_status})`
                  : ""
              }`}
              v={inr(p.amount)}
            />
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}
