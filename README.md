<h3 align="center">| <a href="#">> ENGLISH <</a> | <a href="docs/README.RU.md">РУССКИЙ</a> |</h3>

<h1 align="center">Lume <img src="public/img/lume.svg" width="32" height="32" alt="Lume logo"></h1> 

<p align="center">A redesigned shell for SillyTavern: one calm interface for character chats, in Russian and English.</p>

![Home page](docs/img/home.webp)

Lume is a modified build of [SillyTavern](https://github.com/SillyTavern/SillyTavern) 1.19.0. The engine is the
same: API connections, prompt building, presets, chat files and the extension system all work as in ST. For
supported backends, models and general usage, see the
[SillyTavern README](https://github.com/SillyTavern/SillyTavern#readme) and [documentation](https://docs.sillytavern.app/).

![Chat, chats, generation settings, extensions and interface settings](docs/img/overview.webp)

## What is different from SillyTavern

### Interface

- **Home page instead of side drawers.** A pinned assistant, then cards for characters, groups and personas.
  Empty sections are hidden, and search covers the whole page.
- **Editors as windows.** Characters, groups, personas, prompts and settings open in centred windows, each with
  a large title, a close button and tiles for its fields.
- **Save bar.** Editors show a floating "Reset / Save" bar only when something has changed, and an editor with
  unsaved edits cannot be closed by accident.
- **Short settings.** Interface, generation and API settings keep the useful options, with plain names,
  one-line hints, toggles and choice lists in place of long dropdown sheets. The hidden ST fields still do the
  work, so presets and settings files stay compatible.
- **Accent colour and local fonts.** One accent colours the whole UI (six presets or your own colour). Fonts with
  Cyrillic are bundled, with no requests to font CDNs.
- **Russian and English** throughout, including the ST windows that Lume restyles.

### Characters and personas

- **Name translation.** Names and card descriptions can be shown in the interface language (Guts → Гатс).
  The prompt and the chat file keep the original names; `{{char}}` and `{{user}}` in chat text are shown
  translated too.
- **Request.** A built-in helper: describe what you want, and the connected model writes or edits the
  character's fields in the editor.
- **Personas per chat.** A persona is chosen when a chat starts and stored in that chat, instead of one global
  persona.
- **Animated avatars.** GIF, animated WebP and APNG avatars play in the interface. The card itself keeps the first
  frame, so the model and other apps get an ordinary PNG.
- **Letter avatars.** A character or persona without a picture shows the first letter of its name on the accent
  gradient instead of ST's stock image, and the stock image is never sent to the model.
- **Character parameters.** A bundled extension with sliders for traits and emotions that are added to the prompt.

### Chats

- **Chats window**, sorted by time or by character, with readable names for checkpoints and branches
  ("26.12.09 15:42 — Checkpoint #1").
- **Chat memory.** Short facts about the current chat, added from messages or collected from the whole chat,
  and sent with every request. Works in group chats.
- **Live replies.** A "… is typing" bubble while the model works, and optional emoji reactions while the reply
  streams.
- **Reply clean-up.** Broken `*action*` and `"speech"` markup is fixed, and Continue does not repeat the text it
  continues.
- **Images in the message box.** Drag and drop or paste a picture to attach it.
- **Background editor.** Blur, brightness, tint, vignette, a shade from one side, grain and presets. The result is
  saved once as a finished image.

### Generation

- **Prompt list with plain names.** Built-in prompts get clear names and their own edit window, and the required
  ones cannot be removed by mistake. Empty prompts are not created by default.
- **Preset bar.** Rename, import, export and delete next to the preset list, plus the save bar when the preset
  has unsaved changes.

### Extensions

- Extensions open in their own windows. "Manage extensions" applies changes only after you press Save.
- The deprecated Extras API section is gone.
- Bundled: **Character parameters** and **Picture Prompt**, which sends character and persona avatars to
  multimodal models. In Lume it also works in group chats, with each member's own avatar.

### Removed from the interface

Lorebooks (World Info), author's notes, tags and the pop-out group member list.

## Install

Requires [Node.js](https://nodejs.org/) 20 or newer.

1. Download or clone this repository.
2. Windows: run `start-ui.bat`.\
   Other systems: `npm install`, then `node server.js`.
3. Open http://127.0.0.1:8000 and connect an API from the menu ("Connect to API").

User data (characters, chats, keys, settings) is stored in the `data` folder, which is not part of this repository.
Server options are the same as in ST: see `config.yaml`, created on the first start.

## Bundled extensions

| Extension | Folder | Author | License |
|---|---|---|---|
| Character parameters | `public/scripts/extensions/third-party/trait-sliders` | Lume | AGPL-3.0 |
| Picture Prompt | `public/scripts/extensions/third-party/SillyTavern-PicturePrompt` | [RetroVioletRed](https://github.com/RetroVioletRed/SillyTavern-PicturePrompt) | AGPL-3.0 |

Picture Prompt is included with local changes (group chat support, no stock avatars sent), marked with
`local fix` comments.

## Source code

If you run Lume as a network service for other users, the AGPL requires you to offer them
the source code of the version you run, including your changes.

## Notice of modifications

Lume is based on SillyTavern 1.19.0 (https://github.com/SillyTavern/SillyTavern),
licensed under the GNU Affero General Public License v3.0. In accordance with section 5
of the license, this file states that the work has been modified.

Modified in December 2026 by Lume contributors:

- New interface shell in `public/scripts/nl-ui/` (home page, editors, menus, Request, personas, styles, localization).
- Changes to SillyTavern core files, each marked with a `// Lume:` comment, mainly in
  `public/script.js`, `public/index.html`, `public/login.html`, `public/style.css`,
  `public/scripts/` (personas, PromptManager, openai, stats, welcome-screen, world-info, group-chats,
  data-maid, chats, authors-note, templates) and `src/endpoints/` (characters, avatars, thumbnails).
- New server modules `src/lume-animated.js` (animated avatars) and `src/lume-default-avatars.js`
  (detection of ST's stock avatar).
- Lorebooks (World Info), author's notes, tags and the pop-out member list removed from the interface.
- Bundled fonts replaced with local Fontsource fonts (SIL OFL 1.1); stock background images removed from the default content.
- Bundled extensions in `public/scripts/extensions/third-party/` (see above).

All modifications are released under the GNU Affero General Public License v3.0.

## License

Copyright © SillyTavern contributors (original work) and Lume contributors (modifications).

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU Affero General Public License as published by the Free Software Foundation, version 3.
It is distributed WITHOUT ANY WARRANTY; see the [LICENSE](LICENSE) file for details.
