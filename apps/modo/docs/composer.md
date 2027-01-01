# Composer

Tasks and columns are created and edited in the **composer**: a non-modal dialog docked at the bottom centre of the screen. The
board behind it stays visible and usable.

- **Layout:** about 500px wide, floating over the board without dimming or moving it. The title comes first, then
  the snooze, link, column and a field for each tag group, then the notes. For a column, it has the title and place. On a phone, it is a bottom sheet,
  also without dimming.
- **Context:** the task or column being edited is outlined, and scrolled into view if the composer would cover it. A new one
  shows as a dashed placeholder where it will land.
- **Saving** sends only the fields you changed, because the task can move or change on the board while the composer is open. If the
  task disappears, so does the composer.
- **Focus:** opening it puts the cursor in the title, or in the snooze field for S. Closing it returns focus to where it was.
  Board, task and column hotkeys are off while focus is in the composer, so Tab doesn't move a task.
- **Tab order:** title, snooze, link, column, tags, notes, then the buttons, the same order as on screen. Shift+Tab goes back, and both
  wrap around inside the composer. On the column, the arrow keys or typing a name choose one. Enter saves from any
  field but the notes, except that with the column list open it picks the highlighted column.
- **Clicking elsewhere** keeps it open with its text. Opening it for something else (E on another task, C) first saves the
  current edit. If that can't be saved, such as an empty title on an existing task, it stays and shows why. An untouched new
  task is dropped.
- There is only ever one composer. It sits above the focus overlay, and never at the same time as the search
  bar: opening the composer closes the search, and opening the search first saves the composer as above.

While it or the search bar is open, toasts appear at the top, so they don't cover its buttons.

Confirmations, such as deleting, stay modal: they should interrupt. Board settings and new boards are dialogs too.

## Hotkeys

C, Shift+C, E, S and Shift+E open it. Enter saves, Escape cancels, also when focus is on the board, and Mod+Enter saves from
any field. In the notes, Enter adds a line.
