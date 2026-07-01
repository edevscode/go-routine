import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import DateTimePicker from '@react-native-community/datetimepicker';
import { supabase } from '../lib/supabase';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine } from '../types/routine';

interface Props {
  userId: string;
  routines: Routine[];
  displayName: string;
  avatarUrl: string | null;
  scrollPadBottom: number;
  onLogout: () => void;
  onUpdateProfile: (displayName: string, avatarUrl?: string) => Promise<void>;
}

const ACHIEVEMENTS = [
  { icon: 'star-outline'  as const, color: '#EF4444', bg: '#FEE2E2', name: '7 DAY\nSTREAK',  check: (b: number) => b >= 7  },
  { icon: 'flash-outline' as const, color: '#10B981', bg: '#D1FAE5', name: 'FOCUS\nMASTER',   check: (_: number, c: number) => c >= 5  },
  { icon: 'body-outline'  as const, color: '#8B5CF6', bg: '#EDE9FE', name: 'ZEN\nPATH',       check: (_: number, __: number, r: number) => r >= 3 },
];

function fmtTime(h: number, m: number): string {
  const ampm = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 || 12;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

function getAllDates(routines: Routine[]): Set<string> {
  const s = new Set<string>();
  routines.forEach((r) => (r.completionHistory ?? []).forEach((d) => s.add(d)));
  return s;
}
function getBestStreak(dates: Set<string>): number {
  if (!dates.size) return 0;
  const sorted = [...dates].sort();
  let best = 1, curr = 1;
  for (let i = 1; i < sorted.length; i++) {
    const pd = new Date(sorted[i - 1] + 'T00:00:00');
    pd.setDate(pd.getDate() + 1);
    const ds = `${pd.getFullYear()}-${String(pd.getMonth()+1).padStart(2,'0')}-${String(pd.getDate()).padStart(2,'0')}`;
    if (ds === sorted[i]) { curr++; if (curr > best) best = curr; } else curr = 1;
  }
  return best;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function getInitials(name: string): string {
  return name.trim().split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').slice(0, 2).join('');
}

export default function ProfileScreen({ userId, routines, displayName, avatarUrl, scrollPadBottom, onLogout, onUpdateProfile }: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const [editingName, setEditingName]       = useState(false);
  const [nameInput, setNameInput]           = useState(displayName);
  const [savingName, setSavingName]         = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [notifEnabled, setNotifEnabled]     = useState(true);
  const [reminderHour, setReminderHour]     = useState(8);
  const [reminderMin, setReminderMin]       = useState(30);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const nameInputRef = useRef<TextInput>(null);

  // Keep nameInput in sync when displayName loads from server
  useEffect(() => { setNameInput(displayName); }, [displayName]);

  const allDates         = getAllDates(routines);
  const bestStreak       = getBestStreak(allDates);
  const totalCompletions = routines.reduce((n, r) => n + (r.completionHistory ?? []).length, 0);
  const totalXP          = totalCompletions * 50;
  const level            = Math.floor(totalXP / 300) + 1;
  const xpInLevel        = totalXP % 300;
  const xpToNext         = level * 300;
  const levelPct         = xpInLevel / 300;

  const RING        = s(100);
  const STROKE      = s(4);
  const AVATAR_SIZE = RING - STROKE * 2 - s(4);

  function handleTimeChange(_: unknown, date?: Date) {
    setShowTimePicker(Platform.OS === 'ios');
    if (date) { setReminderHour(date.getHours()); setReminderMin(date.getMinutes()); }
  }

  function startEditName() {
    setEditingName(true);
    setTimeout(() => nameInputRef.current?.focus(), 50);
  }

  async function saveName() {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === displayName) { setEditingName(false); return; }
    setSavingName(true);
    Keyboard.dismiss();
    await onUpdateProfile(trimmed);
    setSavingName(false);
    setEditingName(false);
  }

  async function pickAndUploadPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your photo library in Settings.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;

    setUploadingPhoto(true);
    try {
      const bytes    = base64ToUint8Array(result.assets[0].base64);
      const ext      = result.assets[0].mimeType?.includes('png') ? 'png' : 'jpg';
      const path     = `${userId}/avatar_${Date.now()}.${ext}`;
      const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg';

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, bytes, { contentType: mimeType, upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
      await onUpdateProfile(displayName, urlData.publicUrl);
    } catch (e) {
      Alert.alert('Upload failed', 'Could not upload photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  function SettingsRow({
    icon, label, sub, right, isLast,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string; sub: string;
    right?: React.ReactNode;
    isLast?: boolean;
  }) {
    return (
      <View style={[styles.settingsRow, !isLast && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
        <View style={[styles.settingsIconBox, { backgroundColor: colors.surfaceAlt }]}>
          <Ionicons name={icon} size={s(18)} color={colors.textSecondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.settingsLabel, { color: colors.text, fontSize: s(FontSize.base) }]}>{label}</Text>
          <Text style={[styles.settingsSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>{sub}</Text>
        </View>
        {right}
      </View>
    );
  }

  const initials = getInitials(displayName || 'U');

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: scrollPadBottom }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ paddingHorizontal: s(Spacing.md + 4) }}>

        {/* ── Avatar + gradient ring ──────────────────────── */}
        <View style={styles.avatarSection}>
          <TouchableOpacity onPress={pickAndUploadPhoto} activeOpacity={0.8} disabled={uploadingPhoto}>
            <View style={{ width: RING, height: RING }}>
              <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#10B981" />
                    <Stop offset="1" stopColor={colors.primary} />
                  </LinearGradient>
                </Defs>
                <Circle
                  cx={RING / 2} cy={RING / 2}
                  r={RING / 2 - STROKE / 2}
                  fill="none"
                  stroke="url(#ring)"
                  strokeWidth={STROKE}
                />
              </Svg>

              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={{ width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, resizeMode: 'cover' }}
                  />
                ) : (
                  <View style={[styles.initialsCircle, { width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, backgroundColor: colors.primary + '22' }]}>
                    <Text style={[styles.initialsText, { color: colors.primary, fontSize: s(FontSize.xxl + 2) }]}>
                      {initials}
                    </Text>
                  </View>
                )}
              </View>

              {/* Camera badge */}
              <View style={[styles.cameraBadge, { backgroundColor: colors.primary, right: s(2), bottom: s(2) }]}>
                {uploadingPhoto
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Ionicons name="camera" size={s(13)} color="#fff" />
                }
              </View>
            </View>
          </TouchableOpacity>

          {/* Level badge */}
          <View style={[styles.levelBadge, { backgroundColor: colors.primary }]}>
            <Text style={[styles.levelBadgeText, { fontSize: s(FontSize.xs - 1) }]}>LVL {level}</Text>
          </View>

          {/* Name — tap to edit */}
          {editingName ? (
            <View style={styles.nameEditRow}>
              <TextInput
                ref={nameInputRef}
                style={[styles.nameInput, { color: colors.text, borderBottomColor: colors.primary, fontSize: s(FontSize.xl + 2) }]}
                value={nameInput}
                onChangeText={setNameInput}
                onSubmitEditing={saveName}
                returnKeyType="done"
                maxLength={40}
                autoCapitalize="words"
                selectTextOnFocus
              />
              <TouchableOpacity onPress={saveName} disabled={savingName} style={styles.saveNameBtn}>
                {savingName
                  ? <ActivityIndicator size="small" color={colors.primary} />
                  : <Ionicons name="checkmark-circle" size={s(26)} color={colors.primary} />
                }
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.nameRow} onPress={startEditName} activeOpacity={0.7}>
              <Text style={[styles.profileName, { color: colors.text, fontSize: s(FontSize.xl + 2) }]}>
                {displayName || 'Tap to set name'}
              </Text>
              <Ionicons name="pencil-outline" size={s(14)} color={colors.textMuted} style={{ marginTop: 3 }} />
            </TouchableOpacity>
          )}

          <Text style={[styles.profileSub, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
            Habit Builder • Since {new Date().getFullYear()}
          </Text>
        </View>

        {/* ── XP Progress ────────────────────────────────── */}
        <View style={{ marginBottom: s(Spacing.lg) }}>
          <View style={styles.xpRow}>
            <Text style={[styles.xpLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
              PROGRESS TO LEVEL {level + 1}
            </Text>
            <Text style={[styles.xpVal, { color: colors.primary, fontSize: s(FontSize.xs) }]}>
              {xpInLevel} / {xpToNext} XP
            </Text>
          </View>
          <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
            <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${Math.round(levelPct * 100)}%` as `${number}%` }]} />
          </View>
        </View>

        {/* ── Recent Achievements ─────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
            Recent Achievements
          </Text>
          <TouchableOpacity onPress={() => Alert.alert('Achievements', 'Full achievements list coming soon.')}>
            <Text style={[{ color: colors.primary, fontWeight: '800', fontSize: s(FontSize.sm) }]}>VIEW ALL</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.achRow}>
          {ACHIEVEMENTS.map((a) => {
            const unlocked = a.check(bestStreak, totalCompletions, routines.length);
            return (
              <View key={a.name} style={[styles.achCard, { backgroundColor: colors.surface }]}>
                <View style={[styles.achIcon, {
                  backgroundColor: unlocked ? a.bg : colors.surfaceAlt,
                  width: s(56), height: s(56), borderRadius: s(28),
                }]}>
                  <Ionicons name={a.icon} size={s(26)} color={unlocked ? a.color : colors.textMuted} />
                </View>
                <Text style={[styles.achName, {
                  color: unlocked ? colors.text : colors.textMuted,
                  fontSize: s(FontSize.xs - 1),
                }]}>
                  {a.name}
                </Text>
              </View>
            );
          })}
        </View>

        {/* ── Settings ───────────────────────────────────── */}
        <Text style={[styles.sectionTitle, { color: colors.text, fontSize: s(FontSize.xl), marginBottom: s(Spacing.sm) }]}>
          Settings
        </Text>

        <View style={[styles.settingsCard, { backgroundColor: colors.surface }]}>
          <SettingsRow
            icon="notifications-outline"
            label="Push Notifications"
            sub="Daily reminders & updates"
            right={
              <Switch
                value={notifEnabled}
                onValueChange={setNotifEnabled}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            }
          />
          <SettingsRow
            icon="alarm-outline"
            label="Daily Reminder"
            sub="Best time to focus"
            right={
              <TouchableOpacity
                style={[styles.timePill, { backgroundColor: colors.primaryLight }]}
                onPress={() => setShowTimePicker(true)}
              >
                <Text style={[styles.timePillText, { color: colors.primary, fontSize: s(FontSize.sm) }]}>
                  {fmtTime(reminderHour, reminderMin)}
                </Text>
                <Ionicons name="pencil" size={s(12)} color={colors.primary} />
              </TouchableOpacity>
            }
          />
          <SettingsRow
            icon="cloud-upload-outline"
            label="Cloud Sync"
            sub="Last backup: just now"
            right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          />
          <SettingsRow
            icon="share-outline"
            label="Export Data"
            sub="Download as CSV or JSON"
            isLast
            right={<Ionicons name="chevron-forward" size={s(18)} color={colors.textMuted} />}
          />
        </View>

        {/* ── Logout ─────────────────────────────────────── */}
        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: colors.dangerLight }]}
          onPress={() =>
            Alert.alert('Log Out', 'Are you sure you want to log out?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Log Out', style: 'destructive', onPress: onLogout },
            ])
          }
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={s(20)} color={colors.danger} />
          <Text style={[styles.logoutText, { color: colors.danger, fontSize: s(FontSize.base) }]}>
            Logout from Go Routine
          </Text>
        </TouchableOpacity>

        <Text style={[styles.version, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>
          Version 1.0.0 (Build 1)
        </Text>

      </View>

      {showTimePicker && (
        <DateTimePicker
          value={new Date(2024, 0, 1, reminderHour, reminderMin)}
          mode="time"
          is24Hour={false}
          onChange={handleTimeChange}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  avatarSection: { alignItems: 'center', marginBottom: Spacing.lg },

  initialsCircle: { alignItems: 'center', justifyContent: 'center' },
  initialsText:   { fontWeight: '800', letterSpacing: -1 },

  cameraBadge: {
    position: 'absolute',
    width: 26, height: 26, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#fff',
  },

  levelBadge: {
    paddingHorizontal: Spacing.sm + 2, paddingVertical: 3,
    borderRadius: Radius.full, marginTop: -10,
  },
  levelBadgeText: { color: '#fff', fontWeight: '800', letterSpacing: 0.5 },

  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  profileName: { fontWeight: '800', letterSpacing: -0.5 },

  nameEditRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm, width: '80%' },
  nameInput: {
    flex: 1, fontWeight: '800', letterSpacing: -0.5,
    borderBottomWidth: 2, paddingBottom: 2, textAlign: 'center',
  },
  saveNameBtn: { padding: 4 },

  profileSub: { marginTop: 2, fontWeight: '400' },

  xpRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  xpLabel: { fontWeight: '700', letterSpacing: 1 },
  xpVal: { fontWeight: '700' },
  barTrack: { height: 8, borderRadius: 99, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 99 },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  sectionTitle: { fontWeight: '800', letterSpacing: -0.3 },

  achRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  achCard: {
    flex: 1, alignItems: 'center', padding: Spacing.sm, gap: Spacing.xs,
    borderRadius: Radius.xl,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  achIcon: { alignItems: 'center', justifyContent: 'center' },
  achName: { fontWeight: '800', letterSpacing: 0.5, textAlign: 'center', lineHeight: 14 },

  settingsCard: {
    borderRadius: Radius.xl, marginBottom: Spacing.md,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 3,
    overflow: 'hidden',
  },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
  settingsIconBox: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingsLabel: { fontWeight: '700' },
  settingsSub: { fontWeight: '400', marginTop: 1 },

  timePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs + 2,
    borderRadius: Radius.full,
  },
  timePillText: { fontWeight: '700' },

  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, padding: Spacing.md + 2,
    borderRadius: Radius.xl, marginBottom: Spacing.sm,
  },
  logoutText: { fontWeight: '800' },

  version: { textAlign: 'center', fontWeight: '400', paddingBottom: Spacing.sm },
});
