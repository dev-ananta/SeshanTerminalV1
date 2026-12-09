PRISM TERMINAL — INSTALLING WITHOUT ADMIN RIGHTS
================================================

Prism Terminal doesn't need an administrator password to install or run.
It installs into the Applications folder inside YOUR home folder instead of
the system-wide one.

1. Make your personal Applications folder (skip this if you already have one).
   In Finder choose Go > Home (⇧⌘H). If there's no "Applications" folder there,
   create one with File > New Folder and name it "Applications".

2. Drag "Prism Terminal" from this window into that Applications folder.

3. Let macOS open it. The app isn't notarized by Apple, so the first launch
   is blocked. Pick ONE of these:

   A) Use the built-in Terminal app (Applications > Utilities > Terminal)
      and paste this line, then press Return:

          xattr -dr com.apple.quarantine ~/Applications/"Prism Terminal.app"

      Now open Prism Terminal normally. (No sudo, no password.)

   B) Double-click Prism Terminal. When macOS says it can't be opened, open
      System Settings > Privacy & Security, scroll down and click
      "Open Anyway" next to the Prism Terminal message. (If your Mac asks for
      an administrator name and password here, use option A instead.)

Settings are stored in:
   ~/Library/Application Support/Prism Terminal/settings.json

To uninstall, drag ~/Applications/Prism Terminal.app to the Trash and,
optionally, delete the folder above.

Tip: macOS may ask whether Prism Terminal may access Desktop, Documents or
Downloads the first time a command you run touches them. Those prompts are
per-user and never need an admin password.
