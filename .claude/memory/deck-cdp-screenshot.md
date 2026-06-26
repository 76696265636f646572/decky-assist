---
name: deck-cdp-screenshot
description: How to hot-deploy the plugin and drive/screenshot the live UI on the Steam Deck over the CEF debugger (CDP)
metadata: 
  node_type: memory
  type: reference
  originSessionId: 216c1109-66d4-47a0-b6c0-ac5173fe1937
---

End-to-end loop to deploy a frontend change and verify it visually on the Deck without the user touching it. SSH host is `steamdeck` (see `~/.ssh/config`). Related: [[steam-ui-overlay-control]].

## Build + hot-deploy (no sudo)
- `node` is NOT on PATH locally — it's under nvm: prepend `/home/sander/.nvm/versions/node/v<ver>/bin` to PATH (find with `ls ~/.nvm/versions/node/*/bin/node`). `pnpm` is absent; call `node_modules/.bin/{tsc,rollup}` directly.
- Build: `node_modules/.bin/rollup -c`. Typecheck: `node_modules/.bin/tsc --noEmit` (there's a pre-existing unused `focusComposer` error in ChatTab.tsx — filter it out with `grep -v focusComposer`).
- Only `dist/index.js` is writable as `deck` (everything else needs password-gated sudo): `scp -q dist/index.js steamdeck:/home/deck/homebrew/plugins/decky-assist/dist/index.js`.
- Hot-reload the frontend (no service restart): in **SharedJSContext**, `await window.DeckyPluginLoader.importPlugin("Decky Assist")`.

## CDP client
- CEF debugger on the Deck: `http://localhost:8080/json/list`. No `websocket-client`, `node`, or `websocat` on the Deck — only Python 3 stdlib. So use a minimal pure-stdlib CDP client (script at bottom; scp it to `/tmp/cdp.py` on the Deck — `/tmp` is wiped on reboot, re-copy as needed).
- `python3 /tmp/cdp.py <ws-path> eval "<js>"` → runs `Runtime.evaluate` (returnByValue, awaitPromise). `python3 /tmp/cdp.py <ws-path> shot /tmp/x.png` → `Page.captureScreenshot`. Get ws-paths from `curl -s http://localhost:8080/json/list`.

## CRITICAL realm split
- **"Steam Big Picture Mode"** target = the visible window. Plugin **route DOM** (the `routerHook.addRoute` fullscreen page) renders here. Screenshot this target AND run all DOM queries/clicks here.
- **"SharedJSContext"** target = JS globals: `DeckyPluginLoader`, `webpackChunksteamui`, `__ROUTER_HOOK_INSTANCE`, navigation. Run `importPlugin` and navigation here. DOM queries for the route here return empty.

## Navigate to a route
SteamUI `Navigation` isn't a clean global. Find it via webpack (in SharedJSContext) and cache it:
```js
var mods=[]; window.webpackChunksteamui.push([[Math.random()],{},function(e){for(var i in e.m){try{mods.push(e(i))}catch(x){}}}]);
for(var m of mods) for(var k in m){try{var v=m[k]; if(v&&v.Navigate&&v.CloseSideMenus){window.__NAV=v}}catch(e){}}
```
(the hit is the export keyed `SteamUIStore`). Then: `window.__NAV.CloseSideMenus(); window.__NAV.Navigate("/decky-assist-settings")`.

## Click controls (tabs/buttons) — in the BPM target
Find by text, dispatch a full pointer+mouse+click sequence on the element:
```js
var t = Array.from(document.querySelectorAll("*")).find(e=>(e.textContent||"").trim()==="Chat" && e.querySelectorAll("*").length<=1);
var r=t.getBoundingClientRect(), o={bubbles:true,cancelable:true,view:window,clientX:r.x+r.width/2,clientY:r.y+r.height/2};
["pointerdown","mousedown","pointerup","mouseup","click"].forEach(ty=>{var E=ty.startsWith("pointer")?PointerEvent:MouseEvent; t.dispatchEvent(new E(ty,o));});
```
`@decky/ui` `Focusable` `onActivate` DOES fire from this synthetic click — no separate `onClick` needed (adding both risks a double-toggle). After a click, React re-renders **async** — read state/computed-style in a SEPARATE eval after `sleep 1`, not the same one (same-eval reads are stale).

## Privacy
Screenshots of the Provider tab capture the user's real API key / base URL in plaintext. Keep them in the local scratchpad only; never store in memory or send externally. To verify a masked-field toggle, read `getComputedStyle(input).webkitTextSecurity` instead of screenshotting the revealed value.

## cdp.py (pure stdlib)
```python
import base64, json, os, socket, struct, sys
def ws_connect(path):
    s=socket.create_connection(("localhost",8080),timeout=15)
    key=base64.b64encode(os.urandom(16)).decode()
    s.sendall((f"GET {path} HTTP/1.1\r\nHost: localhost:8080\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
    buf=b""
    while b"\r\n\r\n" not in buf: buf+=s.recv(4096)
    return s
def ws_send(s,data):
    p=data.encode(); h=bytearray([0x81]); m=os.urandom(4); n=len(p)
    if n<126: h.append(0x80|n)
    elif n<65536: h.append(0x80|126); h+=struct.pack(">H",n)
    else: h.append(0x80|127); h+=struct.pack(">Q",n)
    h+=m; s.sendall(bytes(h)+bytes(b^m[i%4] for i,b in enumerate(p)))
def _rx(s,n):
    b=b""
    while len(b)<n:
        c=s.recv(n-len(b))
        if not c: raise ConnectionError("closed")
        b+=c
    return b
def ws_recv(s):
    full=b""
    while True:
        b0,b1=_rx(s,2); fin=b0&0x80; ln=b1&0x7F
        if ln==126: ln=struct.unpack(">H",_rx(s,2))[0]
        elif ln==127: ln=struct.unpack(">Q",_rx(s,8))[0]
        full+=_rx(s,ln) if ln else b""
        if fin: return full
def cdp(s,i,method,params=None):
    ws_send(s,json.dumps({"id":i,"method":method,"params":params or {}}))
    while True:
        m=json.loads(ws_recv(s))
        if m.get("id")==i: return m
path,action=sys.argv[1],sys.argv[2]; s=ws_connect(path)
if action=="eval":
    print(json.dumps(cdp(s,1,"Runtime.evaluate",{"expression":sys.argv[3],"returnByValue":True,"awaitPromise":True}).get("result")))
elif action=="shot":
    cdp(s,1,"Page.enable"); d=cdp(s,2,"Page.captureScreenshot",{"format":"png"}).get("result",{}).get("data")
    open(sys.argv[3],"wb").write(base64.b64decode(d)); print("WROTE",sys.argv[3])
```
