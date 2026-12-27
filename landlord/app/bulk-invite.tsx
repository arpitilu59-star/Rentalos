import React, { useState } from "react";
import { Alert, Image, Linking, Pressable, ScrollView, View } from "react-native";
import { useLocalSearchParams, useRouter, useIsFocused } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, WEB } from "@/lib/api";
import { Text, TextInput } from "@/components/Text";
import { Button, Card, ErrorText } from "@/components/ui";
import { useColors } from "@/theme";

type Resident = {
  id: string;
  name: string;
  mobile: string;
  room: string;
  bed: string;
  status: string;
  issue?: string;
};
type Room = { room: string; capacity: number; beds: string[] | null; occupied: number };
type Preview = {
  rows: { idx: number; issue: string; ready: boolean }[];
  fingerprint: string;
  valid: number;
  ready: number;
  joined: number;
  assigned: number;
  blocked: number;
};
const header = "tenant_name,mobile,room,bed,move_in_date";
const pageSize = 15;
export default function BulkInvite() {
  const { property } = useLocalSearchParams<{ property: string }>();
  const enabled = process.env.EXPO_PUBLIC_PG_INVITES === "true";
  const router = useRouter(),
    qc = useQueryClient(),
    c = useColors(),
    focused = useIsFocused();
  const [numbers, setNumbers] = useState(""),
    [labels, setLabels] = useState("A,B,C,D,E"),
    [rent, setRent] = useState("");
  const [csv, setCsv] = useState(""),
    [preview, setPreview] = useState<Preview>(),
    [validOnly, setValid] = useState(false);
  const [error, setError] = useState<unknown>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0),
    [reviewPage, setReviewPage] = useState(0),
    [filter, setFilter] = useState("All");
  const [qr, setQr] = useState<{ qr: string; url: string }>();
  const [edit, setEdit] = useState<{ idx: number; line: string }>();
  const q = useQuery({
    queryKey: ["pg-roster", property],
    queryFn: () => api<{ people: Resident[]; rooms: Room[] }>("pg/progress", { property }),
    enabled: enabled && !!property && focused,
    refetchInterval: focused ? 12000 : false,
  });
  const people = q.data?.people || [],
    rooms = q.data?.rooms || [],
    visible = people.filter((p) => filter === "All" || p.status === filter);
  const title = { color: c.text, fontSize: 19, fontWeight: "700" as const };
  const note = { color: c.muted, lineHeight: 21 };
  const input = {
    borderWidth: 1,
    borderColor: c.border,
    color: c.text,
    backgroundColor: c.bg,
    padding: 12,
    borderRadius: 14,
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["pg-roster", property] });
    void qc.invalidateQueries({ queryKey: ["properties"] });
  };
  const invalidate = (value: string) => {
    setCsv(value);
    setPreview(undefined);
    setEdit(undefined);
    setReviewPage(0);
    setValid(false);
  };
  const create = () =>
    void run(async () => {
      const beds = labels.split(",").map((b) => b.trim());
      const list = numbers
        .split(/[,\n]/)
        .map((r) => r.trim())
        .flatMap((r) => {
          const span = r.match(/^(\d+)\.\.(\d+)$/);
          if (!span) return [r];
          const size = Number(span[2]) - Number(span[1]) + 1;
          if (size < 1 || size > 500) throw Error("Check room range");
          return Array.from({ length: size }, (_, i) =>
            String(Number(span[1]) + i).padStart(span[1].length, "0"),
          );
        });
      if (
        !numbers.trim() ||
        !/^\d{1,8}(\.\d{1,2})?$/.test(rent.trim()) ||
        Number(rent) < 0 ||
        !beds.every(Boolean) ||
        list.length * beds.length > 500
      )
        throw Error("Enter room labels, up to 500 beds and rent per bed.");
      await api("pg/beds", {
        property,
        rooms: list.map((room) => ({ room, beds, rent: Number(rent) })),
      });
      invalidate(csv);
      setMessage("Rooms saved. New rooms are private until you publish them.");
      await refresh();
    });
  const check = () =>
    void run(async () => {
      setPreview(undefined);
      setValid(false);
      setEdit(undefined);
      setReviewPage(0);
      setPreview(await api<Preview>("pg/preview", { property, csv }));
    });
  const approve = () =>
    void run(async () => {
      if (!preview) return;
      const res = await api<{ saved: number; queued: number }>("pg/approve", {
        property,
        csv,
        validOnly,
        fingerprint: preview.fingerprint,
      });
      setMessage(
        res.saved +
          " residents saved · " +
          res.queued +
          " invitations queued. Check progress below.",
      );
      invalidate("");
      await refresh();
    });
  if (!enabled) return <Text style={note}>PG onboarding is unavailable.</Text>;
  const rows = csv
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const offset = [header, header + ",gender"].includes(rows[0].replace(/\t/g, ",")) ? 1 : 0;
  function pages(size: number, current: number, change: (page: number) => void) {
    return size > pageSize ? (
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Button
          title="Previous"
          kind="ghost"
          disabled={current === 0}
          onPress={() => change(current - 1)}
        />
        <Text style={note}>
          {current + 1} / {Math.ceil(size / pageSize)}
        </Text>
        <Button
          title="Next"
          kind="ghost"
          disabled={(current + 1) * pageSize >= size}
          onPress={() => change(current + 1)}
        />
      </View>
    ) : null;
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, backgroundColor: c.bg }}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={{ gap: 10 }}>
        <Text style={title}>Rooms & beds</Text>
        <Text style={note}>
          {rooms.length} rooms · {rooms.reduce((n, r) => n + r.capacity - r.occupied, 0)} vacant
          beds · {rooms.reduce((n, r) => n + r.occupied, 0)} assigned ·{" "}
          {people.filter((p) => p.status === "Joined").length} joined
        </Text>
        <ScrollView horizontal>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {rooms.map((r) => (
              <Pressable
                key={r.room}
                disabled={!!r.occupied}
                style={input}
                onPress={() => {
                  setNumbers(r.room);
                  setLabels(
                    (r.beds?.length
                      ? r.beds
                      : Array.from({ length: r.capacity }, (_, i) => String(i + 1))
                    ).join(","),
                  );
                  setRent("0");
                }}
              >
                <Text style={{ color: c.text }}>
                  {r.room} · {r.occupied}/{r.capacity}
                </Text>
                <Text style={note}>{r.beds?.join(" · ") || "Set labels"}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
        <Text style={note}>
          Select a vacant room to edit its beds, or add rooms with the same layout. Existing rent
          stays unchanged.
        </Text>
        <TextInput
          style={input}
          placeholder="Rooms · 001, 002 or 101..110"
          placeholderTextColor={c.muted}
          value={numbers}
          onChangeText={setNumbers}
        />
        <Text style={note}>Bed labels · {labels.split(",").filter(Boolean).length} per room</Text>
        <TextInput style={input} value={labels} onChangeText={setLabels} />
        <TextInput
          style={input}
          placeholder="New room rent per bed (₹)"
          placeholderTextColor={c.muted}
          keyboardType="numeric"
          value={rent}
          onChangeText={setRent}
        />
        <Button
          title="Save rooms & bed labels"
          busy={busy}
          onPress={() =>
            Alert.alert("Save this layout?", numbers + " · " + labels, [
              { text: "Cancel" },
              { text: "Save", onPress: create },
            ])
          }
        />
        <Button
          kind="ghost"
          title="Assign one tenant manually"
          onPress={() => router.push("/tenant-form" as never)}
        />
        <ErrorText error={q.error || error} />
      </Card>
      <Card style={{ gap: 12 }}>
        <Text style={title}>Bulk assign & invite</Text>
        <Text style={note}>
          Paste current residents from Excel or CSV. Keep room labels as text. Use YYYY-MM-DD for
          move-in. For boys or girls rooms, add gender as column six (male or female).
        </Text>
        <Button
          title="Download CSV template"
          kind="ghost"
          onPress={() => void Linking.openURL(WEB + "/pg-invite-template.csv").catch(setError)}
        />
        <Text selectable style={note}>
          {header}
        </Text>
        <TextInput
          style={[input, { minHeight: 124, maxHeight: 220, textAlignVertical: "top" }]}
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          value={csv}
          onChangeText={invalidate}
          editable={!busy}
          placeholder="Paste up to 500 rows"
          placeholderTextColor={c.muted}
        />
        <Button title="Preview assignments" busy={busy} onPress={check} />
        {preview && (
          <>
            <Text style={note}>
              {preview.valid} new · {preview.ready} ready · {preview.valid - preview.ready} need
              permission · {preview.blocked} blocked · {preview.assigned} already assigned ·{" "}
              {preview.joined} already joined
            </Text>
            {preview.rows.slice(reviewPage * pageSize, (reviewPage + 1) * pageSize).map((r) => {
              const line = rows[r.idx - 1 + offset] || "";
              return edit?.idx === r.idx ? (
                <View key={r.idx}>
                  <TextInput
                    style={input}
                    value={edit.line}
                    onChangeText={(line) => setEdit({ ...edit, line })}
                  />
                  <Button
                    title="Save edit & review again"
                    onPress={() => {
                      rows[r.idx - 1 + offset] = edit.line;
                      invalidate(rows.join("\n"));
                    }}
                  />
                </View>
              ) : (
                <Pressable
                  key={r.idx}
                  disabled={busy}
                  onPress={() => setEdit({ idx: r.idx, line })}
                >
                  <Text style={{ color: c.text }}>
                    Row {r.idx} · {r.issue || (r.ready ? "Ready" : "Needs permission")} · Edit
                  </Text>
                  <Text verbatim style={note}>
                    {line.replace(/\d(?=(?:[ -]*\d){4})/g, "•")}
                  </Text>
                </Pressable>
              );
            })}
            {pages(preview.rows.length, reviewPage, setReviewPage)}
            {preview.blocked > 0 && (
              <Button
                kind="ghost"
                title={(validOnly ? "☑ " : "☐ ") + "Skip blocked rows and save only valid rows"}
                onPress={() => setValid(!validOnly)}
              />
            )}
            <Text style={note}>
              Only residents with documented permission will receive a private WhatsApp invitation.
              This saves current occupancy. No bills are issued.
            </Text>
            <Button
              title={"Save & invite " + preview.ready + " tenants"}
              busy={busy}
              disabled={!preview.valid || !!edit || (preview.blocked > 0 && !validOnly)}
              onPress={approve}
            />
          </>
        )}
        <ErrorText error={error} />
        {!!message && <Text style={{ color: c.primary }}>{message}</Text>}
      </Card>
      <Card style={{ gap: 10 }}>
        <Text style={title}>Reception QR</Text>
        <Text style={note}>
          Display this shared code for residents to request an invitation themselves. It contains no
          personal details.
        </Text>
        <Button
          kind="ghost"
          title="Show property QR"
          onPress={() => void run(async () => setQr(await api("pg/qr", { property })))}
        />
        {qr && (
          <>
            <Image
              style={{ width: 238, height: 238, alignSelf: "center" }}
              source={{ uri: qr.qr }}
            />
            <Text selectable style={note}>
              {qr.url}
            </Text>
          </>
        )}
      </Card>
      <Card style={{ gap: 12 }}>
        <Text style={title}>Joining progress · {visible.length}</Text>
        <ScrollView horizontal>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {["All", ...new Set(people.map((p) => p.status))].map((s) => (
              <Button
                key={s}
                kind={filter === s ? "primary" : "ghost"}
                title={s}
                onPress={() => {
                  setFilter(s);
                  setPage(0);
                }}
              />
            ))}
          </View>
        </ScrollView>
        {visible.slice(page * pageSize, (page + 1) * pageSize).map((p) => (
          <View key={p.id} style={{ gap: 5 }}>
            <Text verbatim style={{ color: c.text }}>
              {p.name} · {p.mobile}
            </Text>
            <Text style={note}>
              {p.room} / {p.bed} · {p.status} {p.issue}
            </Text>
            {["Failed", "Expired"].includes(p.status) && (
              <Button
                kind="ghost"
                title="Review invitation"
                onPress={() =>
                  Alert.alert(
                    "Have you checked this number and occupancy?",
                    "The old invitation will be replaced.",
                    [
                      { text: "Cancel" },
                      {
                        text: "Confirm & retry",
                        onPress: () =>
                          void run(async () => {
                            await api("pg/review", { property, id: p.id, confirmed: true });
                            await refresh();
                          }),
                      },
                    ],
                  )
                }
              />
            )}
          </View>
        ))}
        {pages(visible.length, page, setPage)}
      </Card>
    </ScrollView>
  );
}
