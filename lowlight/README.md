# LOWLIGHT

An original 3D horror game for phones about legless lamp-apes who walk on their knuckles. All art, maps and sound are made in code.

- **Breakout:** one ape is the monster (you or an NPC). The others turn three valves and escape through the gate. Three maps.
- **Descent:** collect embers in a dark, random archive, bank them at the lift, buy upgrades and pay the tithe every third shift.

Single player with NPCs. Works offline once loaded, in portrait or landscape.

| | Touch | Keyboard |
|---|---|---|
| Move / look | left thumb / right thumb | WASD / mouse |
| Sprint, creep, leap | buttons | Shift, C, Space |
| Lamp, use | buttons | F, E |
| Pause | button | P |

## Build

    npm install
    npm test                                  # maps are fully connected
    npm run build                             # writes index.html and sw.js
    ANDROID_HOME=/path/to/sdk android/build.sh  # writes android/build/lowlight.apk

Set `KEYSTORE` and `KEYSTORE_PASS` to sign with your own key. Otherwise a throwaway debug key is made.
