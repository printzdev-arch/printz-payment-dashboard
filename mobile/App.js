import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { getToday, login, logout, messageOf, punch, restoreSession, setSignedOutHandler } from "./src/api";

const REASONS = ["Lunch / tea", "Bank", "Delivery", "Buying material", "Customer visit", "Personal", "Other"];
const LABEL = { CHECK_IN: "Check in", CHECK_OUT: "Check out", GO_OUT: "Going out", COME_BACK: "I'm back" };
const COLOR = { CHECK_IN: "#03ae79", COME_BACK: "#03ae79", GO_OUT: "#d97706", CHECK_OUT: "#1e293b" };

/** One reading of the phone's position, taken only when a button is tapped. */
async function readPosition() {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") {
    throw new Error("Location permission is off. Open the phone's Settings > Apps > PrintZ Attendance > Permissions and allow Location.");
  }
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new Error("Location (GPS) is switched off on this phone. Turn it on and try again.");
  }
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, mocked: Boolean(pos.mocked) };
}

function LoginScreen({ onSignedIn }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await login(username, password);
      onSignedIn();
    } catch (e) {
      setError(messageOf(e, "Could not sign in."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
        <Text style={s.brand}>PrintZ Attendance</Text>
        <Text style={s.sub}>Sign in with the username and password your admin gave you.</Text>
        <TextInput style={s.input} placeholder="Username or email" autoCapitalize="none" autoCorrect={false} value={username} onChangeText={setUsername} />
        <TextInput style={s.input} placeholder="Password" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} onSubmitEditing={submit} />
        {!!error && <Text style={s.error}>{error}</Text>}
        <TouchableOpacity style={[s.btn, { backgroundColor: "#03ae79" }, busy && s.disabled]} disabled={busy} onPress={submit}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Sign in</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function HomeScreen({ onSignedOut }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getToday());
      setResult((r) => (r && !r.ok ? null : r));
    } catch (e) {
      setResult({ ok: false, message: messageOf(e, "Could not load today's status.") });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (action) => {
    setResult(null);
    setBusy(action);
    try {
      const position = await readPosition();
      const done = await punch({ action, ...position, reason: action === "GO_OUT" ? reason : undefined });
      setResult({ ok: true, message: done.message });
      setData((d) => ({ ...d, state: done.state }));
    } catch (e) {
      setResult({ ok: false, message: messageOf(e, "Could not complete that.") });
    } finally {
      setBusy("");
    }
  };

  const signOut = async () => {
    await logout();
    onSignedOut();
  };

  const state = data?.state;
  return (
    <SafeAreaView style={s.flex}>
      <ScrollView
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <View style={s.rowBetween}>
          <Text style={s.brand}>PrintZ Attendance</Text>
          <TouchableOpacity onPress={signOut}><Text style={s.link}>Sign out</Text></TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator size="large" style={{ marginTop: 40 }} />
        ) : data ? (
          <>
            <Text style={s.hello}>Hi {data.employee.name}</Text>
            <Text style={s.sub}>{data.branch.name} - {data.attendanceDate}</Text>
            {data.branch.configured === false && (
              <Text style={s.error}>This branch's location has not been set up yet, so attendance cannot be marked. Please tell your admin.</Text>
            )}

            <View style={s.card}>
              <Text style={s.cardLine}>{state.checkIn ? `Checked in at ${state.checkIn}` : "Not checked in yet"}</Text>
              {!!state.checkOut && <Text style={s.cardLine}>Checked out at {state.checkOut}</Text>}
              {state.isOut && <Text style={[s.cardLine, { color: "#b45309" }]}>Out of the shop since {state.outSince}{state.outReason ? ` (${state.outReason})` : ""}</Text>}
            </View>

            {state.allowedActions.includes("GO_OUT") && (
              <View style={{ marginTop: 14 }}>
                <Text style={s.label}>If you are stepping out, why?</Text>
                <View style={s.chips}>
                  {REASONS.map((r) => (
                    <TouchableOpacity key={r} style={[s.chip, reason === r && s.chipOn]} onPress={() => setReason(r)}>
                      <Text style={[s.chipText, reason === r && { color: "#fff" }]}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {state.allowedActions.map((action) => (
              <TouchableOpacity
                key={action}
                style={[s.btn, { backgroundColor: COLOR[action] }, (busy || data.branch.configured === false) && s.disabled]}
                disabled={Boolean(busy) || data.branch.configured === false}
                onPress={() => act(action)}
              >
                {busy === action ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{LABEL[action]}</Text>}
              </TouchableOpacity>
            ))}
            {state.allowedActions.length === 0 && <Text style={s.okBox}>You are done for today. Thank you!</Text>}
            {!!busy && <Text style={s.sub}>Finding your location... please wait.</Text>}
          </>
        ) : null}

        {result && <Text style={result.ok ? s.okBox : s.errBox}>{result.message}</Text>}
        <Text style={s.privacy}>Your location is read only when you tap a button, to confirm you are at the branch. It is not tracked in between.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setSignedOutHandler(() => setSignedIn(false));
    restoreSession()
      .then(setSignedIn)
      .finally(() => setReady(true));
  }, []);

  return (
    <SafeAreaView style={s.flex}>
      <StatusBar style="dark" />
      {!ready ? (
        <ActivityIndicator size="large" style={{ marginTop: 80 }} />
      ) : signedIn ? (
        <HomeScreen onSignedOut={() => setSignedIn(false)} />
      ) : (
        <LoginScreen onSignedIn={() => setSignedIn(true)} />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#f1f5f9" },
  center: { flexGrow: 1, justifyContent: "center", padding: 24 },
  pad: { padding: 20, paddingBottom: 40 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { fontSize: 18, fontWeight: "700", color: "#059669" },
  hello: { fontSize: 26, fontWeight: "700", color: "#0f172a", marginTop: 18 },
  sub: { color: "#475569", fontSize: 14, marginTop: 4, marginBottom: 8 },
  input: { backgroundColor: "#fff", borderWidth: 1.5, borderColor: "#cbd5e1", borderRadius: 12, padding: 13, fontSize: 16, marginTop: 12 },
  btn: { borderRadius: 14, paddingVertical: 17, alignItems: "center", marginTop: 14, minHeight: 56, justifyContent: "center" },
  btnText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  disabled: { opacity: 0.55 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, marginTop: 10 },
  cardLine: { fontSize: 16, color: "#0f172a", marginVertical: 2 },
  label: { fontSize: 13, fontWeight: "600", color: "#334155" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { borderWidth: 1.5, borderColor: "#cbd5e1", borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#d97706", borderColor: "#d97706" },
  chipText: { fontSize: 14, color: "#334155" },
  link: { color: "#2563eb", fontSize: 15 },
  error: { color: "#b91c1c", marginTop: 10, fontSize: 14 },
  errBox: { backgroundColor: "#fef2f2", color: "#991b1b", borderRadius: 12, padding: 12, marginTop: 14, fontSize: 15 },
  okBox: { backgroundColor: "#ecfdf5", color: "#065f46", borderRadius: 12, padding: 12, marginTop: 14, fontSize: 15 },
  privacy: { color: "#64748b", fontSize: 12, textAlign: "center", marginTop: 22 },
});
