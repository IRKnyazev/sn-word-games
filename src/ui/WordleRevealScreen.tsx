/**
 * REVEAL on a Wordle page, finger only: confirm, then the answer is shown
 * here (never on the page; the plugin never writes ink). Closing tidies the
 * REVEAL tap mark and leaves the tiles as they are.
 */
import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {revealWordle, tidyWordleTapMarks} from '../app/wordle';
import {longDate} from '../nyt/mini';
import type {ProbeContext} from '../probes/context';
import {runProbe} from '../probes/runner';
import {setRoute} from './route';

interface Props {
  ctx: ProbeContext | null;
  date: string;
  notePath: string;
}

export function WordleRevealScreen({
  ctx,
  date,
  notePath,
}: Props): React.JSX.Element {
  // null: not asked yet; '' while loading; undefined: not on the device.
  const [answer, setAnswer] = useState<string | null | undefined>(null);

  const close = async () => {
    if (!ctx) {
      setRoute({screen: 'menu'});
      return;
    }
    // Close first, then switch the route, so the menu doesn't flash on e-ink.
    await ctx.sdk.closePluginView();
    setRoute({screen: 'menu'});
    const r = await runProbe(ctx, 'Wordle tidy', [], () =>
      tidyWordleTapMarks(ctx, notePath),
    );
    if (!r.ok) {
      ctx.log.warn('reveal', `tap marks not tidied: ${r.summary}`);
    }
  };

  const show = async () => {
    setAnswer('');
    try {
      setAnswer(
        ctx
          ? (await revealWordle(ctx, date, notePath)) ?? undefined
          : undefined,
      );
    } catch {
      setAnswer(undefined);
    }
  };

  if (answer === undefined) {
    return (
      <View style={styles.root}>
        <Text style={styles.body}>
          This Wordle isn't kept on the device any more.
        </Text>
        <Button label="Close" onPress={close} />
      </View>
    );
  }

  if (answer === '') {
    return (
      <View style={styles.root}>
        <Text style={styles.body}>Loading…</Text>
        <Button label="Close" onPress={close} />
      </View>
    );
  }

  if (answer !== null) {
    return (
      <View style={styles.root}>
        <Text style={styles.title}>The answer</Text>
        <Text style={styles.answer}>{answer.split('').join(' ')}</Text>
        <Button label="Done" onPress={close} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Show the answer?</Text>
      <Text style={styles.body}>
        Wordle · {longDate(date)}. This shows the answer. It can't be hidden
        again.
      </Text>
      <Text style={styles.warning}>
        Use your finger here: pen strokes on this screen land in the puzzle
        underneath.
      </Text>
      <View style={styles.row}>
        <Button label="Back" onPress={close} />
        <Button label="Show" strong onPress={show} />
      </View>
    </View>
  );
}

function Button({
  label,
  onPress,
  strong,
}: {
  label: string;
  onPress: () => void;
  strong?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.button, strong ? styles.buttonStrong : null]}>
      <Text
        style={[styles.buttonText, strong ? styles.buttonTextStrong : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingHorizontal: 32,
    paddingTop: 24,
  },
  title: {fontSize: 30, fontWeight: '700', color: '#000000', marginBottom: 12},
  warning: {fontSize: 16, color: '#000000', marginBottom: 16},
  body: {fontSize: 20, color: '#000000', marginVertical: 16, lineHeight: 28},
  answer: {
    fontSize: 64,
    fontWeight: '700',
    color: '#000000',
    marginVertical: 32,
    fontFamily: 'monospace',
  },
  row: {flexDirection: 'row', flexWrap: 'wrap'},
  button: {
    borderWidth: 2,
    borderColor: '#000000',
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginRight: 12,
    marginBottom: 12,
    minWidth: 160,
    backgroundColor: '#ffffff',
  },
  buttonStrong: {backgroundColor: '#000000'},
  buttonText: {fontSize: 20, color: '#000000', textAlign: 'center'},
  buttonTextStrong: {color: '#ffffff'},
});
