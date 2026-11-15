# Permanent Android / LAN demo (staff practice)

Isolated local demo for phones on the same hotspot/Wi‑Fi as the Windows PC.  
**Database:** `gemstone_bizref_verify` only. **Never** production Supabase or Render.

## Quick start

```powershell
cd "<repo>"
.\scripts\start-android-lan-demo.ps1
```

Copy the printed **Android URL** (uses the **current** LAN IP — it changes when the hotspot changes).

```powershell
.\scripts\stop-android-lan-demo.ps1
```

Firewall helper (also called by start):

```powershell
.\scripts\enable-local-e2e-lan-access.ps1   # elevated; LocalSubnet only
```

## Phone connection

1. On the Android phone, enable personal hotspot (or join the same private Wi‑Fi as the PC).
2. Connect the Windows PC to that hotspot/Wi‑Fi.
3. Run `start-android-lan-demo.ps1` and open the printed URL, e.g. `http://10.x.x.x:5173/`.
4. Log in with the **local demo** owner account (`8306409871` / PIN `1234` on the verify DB).
5. Practice sale: `/sales/391` (Gold · MLJ-140) — WhatsApp PDF share works on Android.

Desktop remains available at `http://127.0.0.1:5173/`.

## Security boundaries

- Firewall allows **TCP 5173 + 8080 from LocalSubnet only** (not the public internet).
- Frontend proxies `/api` to `127.0.0.1:8080` on the PC; phones do not need a public API.
- `GEMSTONE_LOCAL_API=1` + `STORAGE_MOCK=1` keep the demo off production storage/DB.
- Do not paste production `DATABASE_URL`, service-role keys, or customer exports into this demo.

## After PC restart

Run `start-android-lan-demo.ps1` again. Re-approve the firewall UAC prompt if Windows asks. Confirm healthz reports `gemstone_bizref_verify`.

## Related files

- `scripts/enable-local-e2e-lan-access.ps1` — firewall + IP printout  
- `.local-e2e-logs/android-lan-demo-url.txt` — last printed URLs (local only, gitignored)
