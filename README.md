# Weyland Mobile Tweaks

Quality-of-life fixes for using Weyland Tavern on phones and tablets: a text size that suits each
device, a chat that keeps your place when the on-screen keyboard opens, and a tidier layout for the
top bar and the message box. It works alongside Streamlined UI and the Quick Reply bar, and with
either layout of the Weyland UI Switch.

## Settings

Open **Extensions** and expand **Weyland Mobile Tweaks**. Every fix has its own switch, and all are on
by default.

| Switch | What it does |
|---|---|
| **Text size per device** | Replaces the Font Scale slider with a text size in pixels, saved separately on each device (see below). |
| **Keyboard and scroll fixes** | Keeps your place in the chat when the keyboard opens or closes, keeps the line you are typing on just above the keyboard (when editing a message as well as in menus and forms), and on iPhone and iPad stops the whole page from sliding up when you type in the chat or a menu. |
| **Centered top bar** | Groups the top-bar buttons in the middle with even gaps instead of spreading them across the full width. |
| **Phone input layout** | Keeps the menu and wand buttons (and any other buttons you enable there) on the left of the message box and the send button on its right, on one row; on narrow screens the buttons get smaller icons with a little room around them, and the Quick Reply bar moves below the row with some space under it. Also closes the thin line between the chat and the message box and the sliver of background at the very bottom of the page. On phones and tablets the message box has square corners and no highlight while you type. |
| **Hide scrollbars on narrow screens** | Hides scrollbars on phones and small tablets. Scrolling works as before. |
| **Menus fit the screen** | Side panels use the full screen height, and top-bar menus stop above the message box, including while the keyboard is open. |
| **No menu animations** | Menus and panels open instantly instead of sliding. |
| **Hide arrows in number fields** | Removes the small up and down arrows from number fields. |
| **Message backgrounds** | Gives every chat message a solid, rounded background in your theme's message colors, whichever chat style you use, so text stays readable over any background image. |
| **Message number and tokens beside the name** | Shows each message's number and token count in a small bubble just left of the name, instead of beside the avatar. They still follow the Message IDs and Token counts options in User Settings. |
| **Compact World Info menu** | Gives the Active World(s) picker one line of its own under the Worlds/Lorebooks title, shared with the World Info Monitor button, clear of Streamlined UI's Advanced Options toggle. It labels the picker "Active Items" with the number selected, shortens the activation bar to "Global Activation Options" across the full width, trims the space above the lorebook row, and keeps that row inside the screen. Everything in the menu, the title row included, keeps the activation bar's width: the menu scrolls up and down only, and a row or entry that needs more room scrolls sideways on its own. On phones and tablets, an entry's field labels (such as Depth) disappear along with fields its position does not use. |

## Always on

These have no switch:

- **The model icon shows the thinking.** On a message with thinking, its model icon is a button
  (with a small arrow) that shows or hides the thinking, in place of the "Thought for..." bar. You
  can also focus it and press Enter or Space. This works while you edit the message too. Messages
  without thinking keep a plain icon. Model icons are kept on, even with a theme that turns them off,
  so their option is hidden from User Settings. In the Document chat style, which hides the icon,
  the usual "Thought for..." bar stays. Messages already on screen when the
  extension first runs get their icon the next time you open the chat.
- **The message header fits any width.** When the message buttons (or the edit buttons) do not fit
  beside the name, they move to a line of their own above it, on the left.

## Text size

With **Text size per device** on, **User Settings** shows **Text size (this device)** where Font Scale
used to be: a slider and a number box, from 10 to 24 pixels. It changes the size of text (messages,
the message box, menus) and leaves buttons, icons and bars at their normal size.

The size is saved in this browser on this device only, so your phone, tablet and computer can each
have their own. Until you pick one, the device gets a default: 15 on phones and computers, 14 on
tablets. **Reset to default** next to the detected device type goes back to that default. Turning
rotation from portrait to landscape no longer changes the size.

Your Font Scale setting is kept unchanged while this is on, and comes back when you turn the switch
off.

**Moonlit Echoes:** while the Moonlit Echoes theme is on, it fixes message text at its own size, so
messages will not follow this setting until Moonlit Echoes is turned off. A note under the slider
says so when that is the case.
