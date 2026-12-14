/**
 * A month calendar over the menu: tap a day to pick it. Finger only, black
 * on white, no animation (e-ink). Days after today can't be picked.
 */
import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {
  canPick,
  compareMonths,
  FIRST_MONTH,
  monthOf,
  monthTitle,
  monthWeeks,
  shiftMonth,
  WEEKDAYS,
  type Month,
} from './calendar';

interface Props {
  /** The day picked so far. */
  selected: string;
  today: string;
  onPick: (date: string) => void;
  onClose: () => void;
}

export function CalendarPopup({
  selected,
  today,
  onPick,
  onClose,
}: Props): React.JSX.Element {
  const [shown, setShown] = useState<Month>(monthOf(selected));
  const last = monthOf(today);
  const go = (n: number) => {
    let m = shiftMonth(shown, n);
    if (compareMonths(m, last) > 0) {
      m = last;
    }
    if (compareMonths(m, FIRST_MONTH) < 0) {
      m = FIRST_MONTH;
    }
    setShown(m);
  };
  const canBack = compareMonths(shown, FIRST_MONTH) > 0;
  const canOn = compareMonths(shown, last) < 0;
  const step = (label: string, n: number, on: boolean) => (
    <Pressable
      accessibilityRole="button"
      disabled={!on}
      onPress={() => go(n)}
      style={styles.step}>
      <Text style={[styles.stepText, on ? null : styles.off]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.cover}>
      <View style={styles.panel}>
        <View style={styles.head}>
          {step('« Year', -12, canBack)}
          {step('‹ Month', -1, canBack)}
          <Text style={styles.title}>{monthTitle(shown)}</Text>
          {step('Month ›', 1, canOn)}
          {step('Year »', 12, canOn)}
        </View>
        <View style={styles.week}>
          {WEEKDAYS.map(d => (
            <Text key={d} style={[styles.cell, styles.weekday]}>
              {d}
            </Text>
          ))}
        </View>
        {monthWeeks(shown).map((week, i) => (
          <View key={i} style={styles.week}>
            {week.map((date, j) => {
              if (!date) {
                return <View key={j} style={styles.cell} />;
              }
              const ok = canPick(date, today);
              const picked = date === selected;
              return (
                <Pressable
                  key={j}
                  accessibilityRole="button"
                  disabled={!ok}
                  onPress={() => onPick(date)}
                  style={[
                    styles.cell,
                    styles.day,
                    date === today ? styles.today : null,
                    picked ? styles.picked : null,
                  ]}>
                  <Text
                    style={[
                      styles.dayText,
                      ok ? null : styles.off,
                      picked ? styles.pickedText : null,
                    ]}>
                    {Number(date.slice(8))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.foot}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={styles.step}>
            <Text style={styles.stepText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const CELL = 84;

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    paddingTop: 60,
  },
  panel: {borderWidth: 3, borderColor: '#000000', padding: 20},
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#000000',
    minWidth: 230,
    textAlign: 'center',
  },
  step: {
    borderWidth: 2,
    borderColor: '#000000',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 4,
  },
  stepText: {fontSize: 20, color: '#000000'},
  off: {color: '#aaaaaa'},
  week: {flexDirection: 'row'},
  cell: {
    width: CELL,
    height: CELL,
    margin: 3,
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  weekday: {fontSize: 18, color: '#333333', height: 36},
  day: {borderWidth: 1, borderColor: '#999999'},
  today: {borderWidth: 3, borderColor: '#000000'},
  picked: {backgroundColor: '#000000'},
  dayText: {fontSize: 26, color: '#000000'},
  pickedText: {color: '#ffffff'},
  foot: {flexDirection: 'row', justifyContent: 'center', marginTop: 16},
});
