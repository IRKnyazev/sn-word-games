# Midi device test: pen and finger on the tabs (about 5 minutes)

Build 1073 left the pen's dot on the tab, and then the screen never showed
the switch. Its first tap also hung for 75 s: the plugin waited with a timer,
and timers don't run while the Puzzles view is closed. On the note just made
again, it read old ticks and laid in no list.

Build 1074 takes the dot out first again (a small, quick write), then shows
the list, as in 1070/1072. There are no timers. A note just made gets its
Across list straight away. Taps during a switch still wait their turn.

1. Install the newest green CI build from the `midi` branch (Artifacts,
   don't unzip, Add Plugin), restart. Open Puzzles once and allow access.
2. Puzzles → Play → Today's Midi. Optional, if you don't mind starting the
   note over: delete today's Midi note first, so it is made again; the
   Across list should be there when it opens.
3. Tap ACROSS and DOWN with the pen, 15–20 times, some slowly and some in
   quick runs. Each time the list should end on the last tab you tapped.
   Count lists that don't change and grey squares.
4. A few finger taps.
5. Tick two clues and switch: the ticks should show only on their own list.
6. If a grey square stays: open Puzzles from the toolbar and close it. Gone?
   If not, close the note and open it again. Gone now?
7. Send log.txt, plus a screenshot of anything wrong.
