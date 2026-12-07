# Midi device test: quick taps on the tabs (about 5 minutes)

Build 1072: quick pen taps left grey squares on ACROSS that stayed. Each
square is where the plugin removed a pen tap's dot. Taps during a switch,
or within 2 s after one, were dropped.

Now a switch leaves the pen's dots on the tabs (CHECK and REVEAL tidy them).
A tab tap during a switch waits and runs next instead of being dropped.

0. Before installing, if the old grey squares are still on today's Midi:
   open Puzzles from the toolbar and close it again. Are they gone? If not,
   close the note and open it again (Today's Midi). Are they gone now?
1. Install the newest green CI build from the `midi` branch (Artifacts,
   don't unzip, Add Plugin), restart. Open Puzzles once and allow access.
2. Open today's Midi.
3. Tap ACROSS and DOWN with the pen, 15–20 times, some slowly and some in
   quick runs (tap, tap, tap). Each time, the list should end on the last tab
   you tapped. Small black dots stay on the tabs; that's expected.
4. Count any grey squares or lists that don't change.
5. Tick two clues and switch: do the ticks show only on their own list?
6. Tap CHECK: the dots on the tabs should be gone after its dialog closes.
7. Send log.txt, plus a screenshot if a grey square or a wrong tick shows.
