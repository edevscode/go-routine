import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from '../hooks/useColorScheme';
import { useScale } from '../hooks/useScale';
import { FontSize, Radius, Spacing } from '../constants/theme';
import { type Routine, PERIODS } from '../types/routine';
import { type CheckIn } from '../types/checkin';

interface Props {
  routines: Routine[];
  checkIns: CheckIn[];
  scrollPadBottom: number;
  onEditRoutine: (id: string) => void;
  onDeleteRoutine: (id: string) => void;
  onEditCheckIn: (id: string) => void;
  onDeleteCheckIn: (id: string) => void;
}

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];
const MONTH_ABBR = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const DAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function toDateStr(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function getDaysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}
function isScheduledForDate(recurrenceDays: number[] | undefined, date: Date): boolean {
  if (!recurrenceDays || recurrenceDays.length === 0) return true;
  const ourDow = (date.getDay() + 6) % 7;
  return recurrenceDays.includes(ourDow);
}

type CalCell = { day: number; month: number; year: number; current: boolean };

function buildCalendar(year: number, month: number): CalCell[][] {
  const firstDow  = new Date(year, month, 1).getDay();
  const daysThis  = getDaysInMonth(year, month);
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear  = month === 0 ? year - 1 : year;
  const daysLast  = getDaysInMonth(prevYear, prevMonth);
  const nextMonth = month === 11 ? 0  : month + 1;
  const nextYear  = month === 11 ? year + 1 : year;
  const cells: CalCell[] = [];
  for (let i = firstDow - 1; i >= 0; i--)
    cells.push({ day: daysLast - i, month: prevMonth, year: prevYear, current: false });
  for (let d = 1; d <= daysThis; d++)
    cells.push({ day: d, month, year, current: true });
  let nextDay = 1;
  while (cells.length % 7 !== 0)
    cells.push({ day: nextDay++, month: nextMonth, year: nextYear, current: false });
  const weeks: CalCell[][] = [];
  for (let i = 0; i < cells.length; i += 7)
    weeks.push(cells.slice(i, i + 7));
  return weeks;
}

type RoutineStatus = 'completed' | 'pending' | 'upcoming' | 'missed';
type HabitStatus   = 'completed' | 'in-progress' | 'upcoming' | 'missed';

const STATUS_CFG: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  completed:     { label: 'Completed', icon: 'checkmark-circle',   color: '#10B981', bg: '#D1FAE5' },
  pending:       { label: 'Pending',   icon: 'time-outline',        color: '#6B7280', bg: '#F3F4F6' },
  upcoming:      { label: 'Upcoming',  icon: 'calendar-outline',    color: '#3B82F6', bg: '#DBEAFE' },
  missed:        { label: 'Missed',    icon: 'close-circle-outline', color: '#9CA3AF', bg: '#F3F4F6' },
  'in-progress': { label: '',          icon: 'ellipsis-horizontal',  color: '#F59E0B', bg: '#FEF3C7' },
};

type DeleteTarget = { id: string; name: string; type: 'routine' | 'habit'; color?: string; icon?: string };

export default function CalendarScreen({
  routines, checkIns, scrollPadBottom,
  onEditRoutine, onDeleteRoutine, onEditCheckIn, onDeleteCheckIn,
}: Props) {
  const { colors } = useColorScheme();
  const { s } = useScale();

  const now = new Date();
  const [viewYear,  setViewYear]  = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selDay,    setSelDay]    = useState(now.getDate());
  const [selMonth,  setSelMonth]  = useState(now.getMonth());
  const [selYear,   setSelYear]   = useState(now.getFullYear());
  const [menuOpenId,   setMenuOpenId]   = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const todayStr = toDateStr(now.getFullYear(), now.getMonth(), now.getDate());
  const selStr   = toDateStr(selYear, selMonth, selDay);
  const selDate  = new Date(selYear, selMonth, selDay);
  const isFuture = selStr > todayStr;
  const isToday  = selStr === todayStr;
  const weeks    = buildCalendar(viewYear, viewMonth);

  function prevMonth() {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); }
    else setViewMonth((m) => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); }
    else setViewMonth((m) => m + 1);
  }
  function selectCell(cell: CalCell) {
    setSelDay(cell.day); setSelMonth(cell.month); setSelYear(cell.year);
    setMenuOpenId(null);
    if (!cell.current) { setViewYear(cell.year); setViewMonth(cell.month); }
  }

  function getCount(cell: CalCell): number {
    const ds = toDateStr(cell.year, cell.month, cell.day);
    return (
      routines.filter((r)  => (r.completionHistory ?? []).includes(ds)).length +
      checkIns.filter((ci) => ci.completionHistory.includes(ds)).length
    );
  }

  function routineStatus(r: Routine): RoutineStatus {
    if ((r.completionHistory ?? []).includes(selStr)) return 'completed';
    if (isFuture) return 'upcoming';
    if (isToday)  return 'pending';
    return 'missed';
  }
  function habitStatus(ci: CheckIn): HabitStatus {
    if (ci.completionHistory.includes(selStr)) return 'completed';
    if (isFuture) return 'upcoming';
    if (isToday)  return 'in-progress';
    return 'missed';
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    if (deleteTarget.type === 'routine') onDeleteRoutine(deleteTarget.id);
    else onDeleteCheckIn(deleteTarget.id);
    setDeleteTarget(null);
  }

  const scheduledRoutines = routines.filter((r)  => isScheduledForDate(r.recurrenceDays,  selDate));
  const scheduledHabits   = checkIns.filter((ci) => isScheduledForDate(ci.recurrenceDays, selDate));
  const hasAnything       = scheduledRoutines.length > 0 || scheduledHabits.length > 0;
  const panelTitle        = isToday ? "Today's Plan" : isFuture ? 'Upcoming' : 'Day Review';
  const selDateLabel      = `${MONTH_ABBR[selMonth]} ${selDay}`;

  return (
    <>
      {/* ── Delete confirmation modal ─────────────────────── */}
      <Modal visible={deleteTarget !== null} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setDeleteTarget(null)}>
          <Pressable style={[styles.modalCard, { backgroundColor: colors.surface }]} onPress={() => {}}>
            <View style={[styles.modalIconWrap, { backgroundColor: '#FEE2E2' }]}>
              <Ionicons name="trash-outline" size={s(30)} color="#EF4444" />
            </View>
            <Text style={[styles.modalTitle, { color: colors.text, fontSize: s(FontSize.lg) }]}>
              Delete {deleteTarget?.type === 'habit' ? 'Habit' : 'Routine'}?
            </Text>
            <View style={[styles.modalPill, { backgroundColor: deleteTarget?.color ? deleteTarget.color + '22' : colors.primaryLight }]}>
              {deleteTarget?.icon && (
                <Ionicons name={deleteTarget.icon as keyof typeof Ionicons.glyphMap} size={s(13)} color={deleteTarget.color ?? colors.primary} />
              )}
              <Text style={[styles.modalPillText, { color: deleteTarget?.color ?? colors.primary, fontSize: s(FontSize.xs) }]} numberOfLines={1}>
                {deleteTarget?.name}
              </Text>
            </View>
            <Text style={[styles.modalBody, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              This will permanently remove it and all its history.
            </Text>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalCancelBtn, { backgroundColor: colors.surfaceAlt }]} onPress={() => setDeleteTarget(null)}>
                <Text style={[styles.modalCancelText, { color: colors.text, fontSize: s(FontSize.base) }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalDeleteBtn} onPress={confirmDelete}>
                <Text style={[styles.modalDeleteText, { fontSize: s(FontSize.base) }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ScrollView
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={() => setMenuOpenId(null)}
        contentContainerStyle={{ paddingBottom: scrollPadBottom, paddingHorizontal: s(Spacing.md + 4) }}
      >
        {/* ── Month header ─────────────────────────────────── */}
        <View style={styles.monthHeader}>
          <Text style={[styles.monthTitle, { color: colors.text, fontSize: s(FontSize.xxl + 2) }]}>
            {MONTHS[viewMonth]} {viewYear}
          </Text>
          <View style={styles.monthNav}>
            <TouchableOpacity onPress={prevMonth} style={[styles.navBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="chevron-back" size={s(18)} color={colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={nextMonth} style={[styles.navBtn, { backgroundColor: colors.surface }]}>
              <Ionicons name="chevron-forward" size={s(18)} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Calendar grid ────────────────────────────────── */}
        <View style={[styles.calCard, { backgroundColor: colors.surface }]}>
          <View style={styles.weekRow}>
            {DAY_HEADERS.map((d, i) => (
              <View key={i} style={styles.dayCell}>
                <Text style={[styles.dayHeader, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>{d}</Text>
              </View>
            ))}
          </View>
          {weeks.map((week, wi) => (
            <View key={wi} style={styles.weekRow}>
              {week.map((cell, di) => {
                const ds    = toDateStr(cell.year, cell.month, cell.day);
                const isT   = ds === todayStr;
                const isSel = ds === selStr;
                const count = cell.current ? getCount(cell) : 0;
                const dotClr = isT ? '#fff' : '#22C55E';
                return (
                  <TouchableOpacity key={di} style={styles.dayCell} onPress={() => selectCell(cell)} activeOpacity={0.7}>
                    <View
                      style={[
                        styles.dayInner,
                        {
                          width: s(36), height: s(36), borderRadius: s(8),
                          backgroundColor: isT ? colors.primary : isSel && !isT ? colors.primaryLight : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNum,
                          {
                            fontSize: s(FontSize.base - 1),
                            color: isT ? '#fff' : !cell.current ? colors.border : isSel ? colors.primary : colors.text,
                            fontWeight: isT || isSel ? '700' : '400',
                          },
                        ]}
                      >
                        {cell.day}
                      </Text>
                      {count > 0 && (
                        <View style={styles.dotsRow}>
                          {Array.from({ length: Math.min(count, 4) }).map((_, di2) => (
                            <View key={di2} style={[styles.dot, { backgroundColor: dotClr, width: s(4), height: s(4), borderRadius: s(2) }]} />
                          ))}
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {/* ── Day panel header ─────────────────────────────── */}
        <View style={styles.panelHeader}>
          <Text style={[styles.panelTitle, { color: colors.text, fontSize: s(FontSize.xl) }]}>
            {panelTitle}
          </Text>
          <View style={[styles.dateBadge, { backgroundColor: colors.primaryLight }]}>
            <Text style={[styles.dateBadgeText, { color: colors.primary, fontSize: s(FontSize.xs) }]}>
              {selDateLabel}
            </Text>
          </View>
        </View>

        {/* ── Empty state ──────────────────────────────────── */}
        {!hasAnything && (
          <View style={styles.emptyAch}>
            <Ionicons name="calendar-outline" size={s(40)} color={colors.border} />
            <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: s(FontSize.sm) }]}>
              Nothing scheduled for {selDateLabel}.
            </Text>
          </View>
        )}

        {/* ── Routines ─────────────────────────────────────── */}
        {scheduledRoutines.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontSize: s(FontSize.xs) }]}>ROUTINES</Text>
            {scheduledRoutines.map((r) => {
              const status  = routineStatus(r);
              const cfg     = STATUS_CFG[status];
              const period  = r.period ? PERIODS.find((p) => p.key === r.period) : null;
              const isOpen  = menuOpenId === r.id;
              return (
                <View key={r.id} style={{ zIndex: isOpen ? 20 : 1 }}>
                  <View style={[styles.itemCard, { backgroundColor: colors.surface }]}>
                    <View style={[styles.itemIcon, { backgroundColor: period ? period.bg : colors.primaryLight, width: s(44), height: s(44), borderRadius: s(22) }]}>
                      <Ionicons
                        name={(period?.icon ?? 'checkmark-circle-outline') as keyof typeof Ionicons.glyphMap}
                        size={s(20)}
                        color={period?.color ?? colors.primary}
                      />
                    </View>
                    <View style={styles.itemContent}>
                      <Text style={[styles.itemName, { color: colors.text, fontSize: s(FontSize.base) }]} numberOfLines={1}>
                        {r.text}
                      </Text>
                      {r.startTime && (
                        <Text style={[styles.itemSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
                          {String(r.startTime.hour % 12 || 12).padStart(2, '0')}:{String(r.startTime.minute).padStart(2, '0')}
                          {r.startTime.hour < 12 ? ' AM' : ' PM'}
                        </Text>
                      )}
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: cfg.bg }]}>
                      <Ionicons name={cfg.icon} size={s(13)} color={cfg.color} />
                      <Text style={[styles.statusText, { color: cfg.color, fontSize: s(FontSize.xs) }]}>{cfg.label}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.menuBtn}
                      onPress={() => setMenuOpenId(isOpen ? null : r.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={s(16)} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                  {isOpen && (
                    <View style={[styles.dropdown, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                      <TouchableOpacity style={styles.dropdownItem} onPress={() => { setMenuOpenId(null); onEditRoutine(r.id); }}>
                        <Ionicons name="pencil-outline" size={s(14)} color={colors.text} />
                        <Text style={[styles.dropdownText, { color: colors.text, fontSize: s(FontSize.sm) }]}>Edit</Text>
                      </TouchableOpacity>
                      <View style={[styles.dropdownDivider, { backgroundColor: colors.border }]} />
                      <TouchableOpacity style={styles.dropdownItem} onPress={() => { setMenuOpenId(null); setDeleteTarget({ id: r.id, name: r.text, type: 'routine' }); }}>
                        <Ionicons name="trash-outline" size={s(14)} color="#EF4444" />
                        <Text style={[styles.dropdownText, { color: '#EF4444', fontSize: s(FontSize.sm) }]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}

        {/* ── Habits ───────────────────────────────────────── */}
        {scheduledHabits.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontSize: s(FontSize.xs), marginTop: scheduledRoutines.length > 0 ? s(Spacing.md) : 0 }]}>HABITS</Text>
            {scheduledHabits.map((ci) => {
              const status  = habitStatus(ci);
              const cfg     = STATUS_CFG[status];
              const isOpen  = menuOpenId === ci.id;
              const progressLabel = isToday && status === 'in-progress'
                ? `${ci.todayCount} / ${ci.targetCount} ${ci.description}`
                : status === 'completed'
                ? `${ci.targetCount} ${ci.description}`
                : `Target: ${ci.targetCount} ${ci.description}`;
              return (
                <View key={ci.id} style={{ zIndex: isOpen ? 20 : 1 }}>
                  <View style={[styles.itemCard, { backgroundColor: colors.surface }]}>
                    <View style={[styles.itemIcon, { backgroundColor: ci.bgColor, width: s(44), height: s(44), borderRadius: s(22) }]}>
                      <Ionicons name={ci.icon as keyof typeof Ionicons.glyphMap} size={s(20)} color={ci.color} />
                    </View>
                    <View style={styles.itemContent}>
                      <Text style={[styles.itemName, { color: colors.text, fontSize: s(FontSize.base) }]} numberOfLines={1}>
                        {ci.name}
                      </Text>
                      <Text style={[styles.itemSub, { color: colors.textMuted, fontSize: s(FontSize.xs + 1) }]}>
                        {progressLabel}
                      </Text>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: status === 'in-progress' ? ci.bgColor : cfg.bg }]}>
                      <Ionicons name={cfg.icon} size={s(13)} color={status === 'in-progress' ? ci.color : cfg.color} />
                      {status === 'in-progress' ? (
                        <Text style={[styles.statusText, { color: ci.color, fontSize: s(FontSize.xs) }]}>
                          {ci.todayCount}/{ci.targetCount}
                        </Text>
                      ) : (
                        <Text style={[styles.statusText, { color: cfg.color, fontSize: s(FontSize.xs) }]}>{cfg.label}</Text>
                      )}
                    </View>
                    <TouchableOpacity
                      style={styles.menuBtn}
                      onPress={() => setMenuOpenId(isOpen ? null : ci.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={s(16)} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                  {isOpen && (
                    <View style={[styles.dropdown, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                      <TouchableOpacity style={styles.dropdownItem} onPress={() => { setMenuOpenId(null); onEditCheckIn(ci.id); }}>
                        <Ionicons name="pencil-outline" size={s(14)} color={colors.text} />
                        <Text style={[styles.dropdownText, { color: colors.text, fontSize: s(FontSize.sm) }]}>Edit</Text>
                      </TouchableOpacity>
                      <View style={[styles.dropdownDivider, { backgroundColor: colors.border }]} />
                      <TouchableOpacity style={styles.dropdownItem} onPress={() => { setMenuOpenId(null); setDeleteTarget({ id: ci.id, name: ci.name, type: 'habit', color: ci.color, icon: ci.icon }); }}>
                        <Ionicons name="trash-outline" size={s(14)} color="#EF4444" />
                        <Text style={[styles.dropdownText, { color: '#EF4444', fontSize: s(FontSize.sm) }]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  monthHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: Spacing.md, marginTop: Spacing.xs,
  },
  monthTitle: { fontWeight: '800', letterSpacing: -0.5 },
  monthNav: { flexDirection: 'row', gap: Spacing.xs },
  navBtn: {
    width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2,
  },

  calCard: {
    borderRadius: Radius.xl, padding: Spacing.sm, marginBottom: Spacing.lg,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10, elevation: 3,
  },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, alignItems: 'center', paddingVertical: Spacing.xs },
  dayHeader: { fontWeight: '600', letterSpacing: 0.5 },
  dayInner: { alignItems: 'center', justifyContent: 'flex-start', paddingTop: 4 },
  dayNum: { lineHeight: 18 },
  dotsRow: { flexDirection: 'row', gap: 2, marginTop: 2 },
  dot: {},

  panelHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm,
  },
  panelTitle: { fontWeight: '800', letterSpacing: -0.3 },
  dateBadge: { paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs, borderRadius: Radius.full },
  dateBadgeText: { fontWeight: '700', letterSpacing: 0.8 },

  sectionLabel: { fontWeight: '700', letterSpacing: 1, marginBottom: Spacing.sm },

  itemCard: {
    flexDirection: 'row', alignItems: 'center', borderRadius: Radius.xl,
    padding: Spacing.md, marginBottom: Spacing.sm, gap: Spacing.sm,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  itemIcon: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  itemContent: { flex: 1 },
  itemName: { fontWeight: '700', marginBottom: 2 },
  itemSub: { fontWeight: '400' },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs + 1, borderRadius: Radius.full,
  },
  statusText: { fontWeight: '700' },
  menuBtn: { padding: 4 },

  dropdown: {
    position: 'absolute', right: 8, top: 52,
    width: 130, borderRadius: Radius.lg, borderWidth: 1,
    overflow: 'hidden', elevation: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 12,
  },
  dropdownItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md },
  dropdownText: { fontWeight: '600' },
  dropdownDivider: { height: 1 },

  emptyAch: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyText: { fontWeight: '400', textAlign: 'center' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xl },
  modalCard: { width: '100%', borderRadius: Radius.xl + 4, padding: Spacing.xl, alignItems: 'center', gap: Spacing.md, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 16 },
  modalIconWrap: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { fontWeight: '800', letterSpacing: -0.3, textAlign: 'center' },
  modalPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs + 2, borderRadius: Radius.full },
  modalPillText: { fontWeight: '700', maxWidth: 200 },
  modalBody: { textAlign: 'center', lineHeight: 20, fontWeight: '400' },
  modalBtns: { flexDirection: 'row', gap: Spacing.sm, width: '100%', marginTop: Spacing.xs },
  modalCancelBtn: { flex: 1, borderRadius: Radius.lg, paddingVertical: Spacing.md, alignItems: 'center' },
  modalCancelText: { fontWeight: '700' },
  modalDeleteBtn: { flex: 1, borderRadius: Radius.lg, paddingVertical: Spacing.md, alignItems: 'center', backgroundColor: '#EF4444' },
  modalDeleteText: { color: '#fff', fontWeight: '800' },
});
