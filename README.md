# ESP32-4848S040C Miner Dashboard & Firmware Studio

A full-stack firmware studio, interactive 480×480 touchscreen simulator, Web Serial USB flasher, and Express telemetry backend for the **Guition / Sunton ESP32-4848S040C_I** (4.0" 480×480 IPS ST7701S RGB display + GT911 capacitive touch, ESP32-S3-WROOM-1-N16R8) monitoring **Bitaxe** (AxeOS / Warpaxe) and **NerdOs** Bitcoin miners.

Current firmware baseline: **`v2.0.6`**

---

## Features

### ESP32-4848S040C_I Touchscreen Firmware
- **Combined Fleet & Per-Miner Views:** Displays total fleet hashrate, power draw, efficiency (J/TH), peak ASIC/VR temperatures, accepted/rejected shares (with percentage), live **Pool Difficulty**, All-Time & Session Best Difficulty, core voltage/frequency, fan speed, active Stratum URL, miner firmware version, and the display firmware version badge (`v2.0.6`).
- **Multi-Miner Support (Up to 6 Devices):** Supports Bitaxe (`/api/system/info`), Warpaxe, and NerdOs (`/api/v2/dashboard` with automatic `/api/system/info` fallback) with one-tap remote miner restart (`POST /api/system/restart`).
- **Live 90° Screen Rotation:** Rotate the 480×480 display **90° Clockwise** or **90° Anti-Clockwise** at runtime from `/setup` (`POST /api/setup/rotate`), updating both ST7701S display orientation and GT911 capacitive touch coordinates immediately and persisting the orientation in NVS flash across reboots.
- **Built-In Port-80 Web Dashboard & Setup Portal:**
  - `http://<esp32-ip>/` — Live LAN fleet dashboard with 48-sample hashrate sparkline, per-device telemetry cards, and remote restart controls.
  - `http://<esp32-ip>/setup` — Browser-based setup portal to configure 2.4 GHz Wi-Fi (with nearby Wi-Fi network scanning and a **verified connection check** that keeps the setup hotspot active until a confirmed IP is obtained), manage up to 6 devices, customize the dashboard name, set screen blanking timeout (`0` = always on), rotate the screen, wake the screen, or perform a clean Factory Reset.
- **Auto-Blanking & Touch-to-Wake:** Configurable inactivity timeout with clean 20 kHz LEDC backlight control and instant single-tap wake without triggering underlying buttons.
- **First-Time Setup Hotspot (`MinerDash-Setup`):** Boots into an open setup hotspot (default `http://192.168.4.1/setup`, customizable) whenever Wi-Fi is unconfigured, unreachable, or factory-reset.

### Web Studio Application
- **Live Stats Dashboard:** Aggregates live telemetry pushed from your ESP32 or polled on your LAN.
- **Interactive 480×480 Touchscreen Simulator:** Test the exact ESP32 display UI, tabs, restart confirmation modal, live LAN polling, and 90° CW / 90° Anti-Clockwise rotation previews directly in the browser.
- **Firmware Generator & Release Bundler:** Exports a versioned `.zip` project containing `src/main.cpp`, `src/config.h`, `src/config.example.h`, `platformio.ini`, a self-contained Arduino IDE `.ino` sketch, one-click `flash.bat` / `flash.sh` scripts, `VERSION`, `CHANGELOG.md`, and `.gitignore`.
- **Wi-Fi QR Code Provisioner:** Generates a scannable `WIFI:` QR code from your configured SSID and password for quick mobile onboarding.
- **Browser Web Serial USB Flasher:** Flash compiled ESP32-S3 binaries over USB directly from Chrome or Edge using `esptool-js`, with an integrated serial console.

---

## Requirements

### Hardware Requirements
- **Display Board:** Guition / Sunton **ESP32-4848S040C_I** (ESP32-S3-WROOM-1-N16R8, 16 MB QIO Flash, 8 MB OPI PSRAM, 4.0" 480×480 ST7701S RGB panel, GT911 capacitive touch, onboard CH340 USB-UART).
- **USB Cable:** USB-C data cable (charge-only cables will not enumerate the CH340 serial port).
- **Network:** 2.4 GHz Wi-Fi network (ESP32-S3 does not support 5 GHz Wi-Fi).
- **Miners:** One or more Bitaxe (AxeOS / Warpaxe) or NerdOs miners reachable on the same local network.

### Software Requirements
- **Studio Web App:**
  - [Node.js](https://nodejs.org/) **v20+** (or compatible runtime with npm)
  - Modern browser (**Chrome** or **Edge** recommended if using the Web Serial USB Flasher)
- **Flashing the ESP32 Firmware (choose one method):**
  - **Option A — PlatformIO CLI (Recommended):** Python **3.10+** and Git (Windows `flash.bat` can auto-install both via `winget`).
  - **Option B — Arduino IDE:** [Arduino IDE 2.x](https://www.arduino.cc/en/software) with the **esp32** board package **v3.x** (by Espressif Systems) and two libraries:
    - `GFX Library for Arduino` (by Moon On Our Nation, v1.5.5+)
    - `ArduinoJson` (by Benoit Blanchon, v7.x)
  - **Option C — Web Serial Flasher:** Chromium-based browser (Chrome / Edge) + CH340 USB driver (usually built-in on macOS/Linux; available from WCH on Windows if the COM port does not appear).

---

## Installation (Studio Web App)

1. **Clone the repository**
   ```bash
   git clone <your-repository-url>
   cd <repository-folder>
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables (optional)**
   Copy `.env.example` to `.env` if you plan to push telemetry from your ESP32 to the Express backend:
   ```bash
   cp .env.example .env
   ```
   Available variables in `.env.example`:
   - `TELEMETRY_INGEST_TOKEN` — Optional shared secret (`X-Ingest-Token` or `Authorization: Bearer <token>`) to authenticate ESP32 pushes to `POST /api/telemetry/ingest`.
   - `PORT` — Server port (defaults to `3000`).

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

5. **Production build & start**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

### Available npm Scripts
| Script | Description |
| --- | --- |
| `npm run dev` | Starts the Express server with Vite middleware on port `3000` |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm start` | Runs `server.ts` in Node |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and compiled artifacts |

---

## Building & Flashing the ESP32 Firmware

1. Open the Studio web app, switch to the **Touchscreen** tab, and configure your desired defaults (rotation, brightness, poll interval, optional pre-configured Wi-Fi or miner IPs — or leave them blank to configure via `/setup`).
2. Click **Download v2.0.6** in the top bar to download the complete versioned firmware `.zip` archive and extract it.
3. Plug your **ESP32-4848S040C_I** into your computer via USB-C and flash using one of the options below:

### Option 1: One-Click PlatformIO Script (Fastest)
- **Windows:** Double-click `flash.bat` inside the extracted folder. It locates or installs Python 3.12 and Git via `winget`, initializes a local Git tag (`v2.0.6`), compiles with `pioarduino` (Arduino-ESP32 Core 3.1.x), and uploads over USB.
- **macOS / Linux:**
  ```bash
  chmod +x flash.sh
  ./flash.sh
  ```

### Option 2: Arduino IDE 2.x (No Python Required)
1. Install the **esp32** board package **v3.x** (by Espressif Systems) via **Boards Manager**.
2. Install **GFX Library for Arduino** (v1.5.5+) and **ArduinoJson** (v7.x) via **Library Manager** (GT911 touch is implemented natively over `Wire.h` — no external touch library needed).
3. Open `arduino/bitaxe_4848s040c/bitaxe_4848s040c.ino`.
4. Set the **Tools** menu to match the ESP32-4848S040C_I hardware:
   - **Board:** `ESP32S3 Dev Module`
   - **Flash Size:** `16MB (128Mb)`
   - **Flash Mode:** `QIO 80MHz`
   - **PSRAM:** `OPI PSRAM`
   - **Partition Scheme:** `16M Flash (3MB APP/9.9MB FATFS)`
   - **USB CDC On Boot:** `Disabled`
5. Select your CH340 COM/tty port and click **Upload**.

### Option 3: Chrome / Edge Web Serial Flasher
Export a compiled `.bin` from PlatformIO or Arduino IDE, open the **USB Flasher** tab in the Studio web app, connect your ESP32 over Web Serial, and flash directly from the browser.

---

## First-Time ESP32 Setup

If you flashed without pre-compiled Wi-Fi credentials (or after a Factory Reset):

1. Power on the ESP32-4848S040C_I. The touchscreen displays **First-Time Setup Mode**.
2. Connect your phone or computer to the Wi-Fi hotspot **`MinerDash-Setup`**.
3. Open **`http://192.168.4.1/setup`** in your browser.
4. Under **Wi-Fi Network**, scan for or enter your **2.4 GHz** Wi-Fi SSID and password, then click **Connect & Save Wi-Fi**.
   - The ESP32 tests the connection for up to 15 seconds while keeping the Setup page active.
   - If the connection fails, the error is displayed on both the screen and `/setup` so you can retry immediately.
   - Once confirmed, the ESP32 saves your credentials to flash and displays its new LAN IP address (`http://<esp32-ip>/`).
5. Reconnect your phone/PC to your home Wi-Fi and open `http://<esp32-ip>/setup` to:
   - Add your Bitaxe / Warpaxe / NerdOs miner IP addresses.
   - Customize the **Main Dashboard Name** and **Screen Blank Timeout**.
   - Click **Rotate 90° Anti-Clockwise** or **Rotate 90° Clockwise** to match your physical stand/enclosure orientation.

---

## Hardware Pinout Summary (ESP32-4848S040C_I)

| Subsystem | Pins (GPIO) |
| --- | --- |
| **ST7701S 3-Wire SPI Init** | CS `39`, SCK `48`, MOSI `47` |
| **RGB Panel Sync & Clock** | DE `18`, VSYNC `17`, HSYNC `16`, PCLK `21` |
| **RGB565 Data Bus** | R `11, 12, 13, 14, 0` · G `8, 20, 3, 46, 9, 10` · B `4, 5, 6, 7, 15` |
| **Backlight PWM (20 kHz LEDC)** | GPIO `38` |
| **GT911 Capacitive Touch (I2C 100 kHz)** | SDA `19`, SCL `45` (auto-detects `0x5D` / `0x14`) |

---

## ESP32 Built-In HTTP API Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /` | Built-in LAN Fleet Web Dashboard |
| `GET /setup` | Device, Wi-Fi, Display & Rotation Setup Page |
| `GET /api/stats` | Live JSON telemetry for combined fleet & all miners |
| `GET /api/setup` | Current NVS configuration, Wi-Fi status & configured devices |
| `GET /api/setup/wifi/status` | Non-blocking Wi-Fi verification status (`idle`, `connecting`, `connected`, `failed`) |
| `POST /api/setup/wifi` | Test and commit 2.4 GHz Wi-Fi credentials |
| `POST /api/setup/display` | Update dashboard title, screen blank timeout, and optional rotation |
| `POST /api/setup/rotate` | Instant screen rotation (`{"direction":"cw"}` / `{"direction":"ccw"}` or `{"rotation":0\|45\|90\|180\|270}`) |
| `POST /api/setup/device` | Edit an existing miner's name, IP/host, type, or enabled state |
| `POST /api/setup/device/add` | Add a new Bitaxe or NerdOs miner (up to 6 total) |
| `POST /api/setup/device/delete` | Remove a configured miner |
| `POST /api/setup/factory-reset` | Wipe NVS configuration & reboot into `MinerDash-Setup` hotspot |
| `POST /api/wake` | Wake a blanked display and reset inactivity timer |
| `POST /api/restart?target=...` | Restart a specific miner (`bitaxe`, `nerdqaxe`, `extra0`..`extra3`) or `all` |
| `POST /api/scan` | Trigger a 2.4 GHz Wi-Fi scan |

---

## Project Structure

```text
├── server.ts                          # Express backend + Vite dev server + telemetry ingest API
├── index.html                         # Studio HTML entry point
├── package.json                       # Dependencies and npm scripts
├── .env.example                       # Environment variable template
└── src/
    ├── App.tsx                        # Main Studio shell, tabs & release history
    ├── types/firmware.ts              # Shared TypeScript interfaces for config & telemetry
    ├── lib/firmwareGenerator.ts       # ESP32-S3 C++, PlatformIO, Arduino & script generator
    └── components/
        ├── LiveStatsDashboard.tsx     # Studio live fleet telemetry view
        ├── TouchscreenSimulator.tsx   # Interactive 480×480 ST7701S preview + 90° rotation
        ├── ConfigPanel.tsx            # Release, Wi-Fi, miner & display configuration panel
        ├── WifiQrProvisioner.tsx      # Scannable WIFI: QR code generator
        ├── FirmwareCodeViewer.tsx     # Generated source code inspector
        ├── UsbFlasherPanel.tsx        # Browser Web Serial flasher & serial monitor
        └── PinoutReference.tsx        # Verified ESP32-4848S040C_I GPIO reference
```

---

## Security Notes

- Never commit your personal Wi-Fi password or `TELEMETRY_INGEST_TOKEN` to a public repository.
- When exporting the firmware `.zip`, a redacted `src/config.example.h` is provided; uncomment `src/config.h` in the firmware bundle's `.gitignore` before pushing exported firmware to GitHub.
