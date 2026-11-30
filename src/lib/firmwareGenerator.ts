import JSZip from 'jszip';
import type {
  DisplayRotationDeg,
  FirmwareConfig,
  FirmwareFile,
  ReleaseRecord,
} from '../types/firmware';

export function normalizeRotationDeg(value: number | undefined): DisplayRotationDeg {
  if (value === 45) return 45;
  if (value === 90 || value === 1) return 90;
  if (value === 180 || value === 2) return 180;
  if (value === 270 || value === 3) return 270;
  return 0;
}

function escapeCppString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, '');
}

export function normalizeHost(host: string): string {
  return host
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

export function normalizeVersion(version: string): string {
  const cleaned = version.trim().replace(/^v/i, '').replace(/[^0-9A-Za-z._-]/g, '');
  return cleaned || '1.0.0';
}

export function bumpSemver(version: string, part: 'major' | 'minor' | 'patch'): string {
  const clean = normalizeVersion(version);
  const parts = clean.split('.').map((n) => parseInt(n, 10));
  const major = Number.isFinite(parts[0]) ? parts[0] : 1;
  const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
  const patch = Number.isFinite(parts[2]) ? parts[2] : 0;

  if (part === 'major') return `${major + 1}.0.0`;
  if (part === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function getBundleSlug(config: FirmwareConfig): string {
  return `esp32-4848s040c-bitaxe-firmware-v${normalizeVersion(config.firmwareVersion)}`;
}

export function getZipFilename(config: FirmwareConfig): string {
  return `${getBundleSlug(config)}.zip`;
}

export function generateConfigHeader(config: FirmwareConfig, redactSecrets = false): string {
  const ver = escapeCppString(normalizeVersion(config.firmwareVersion));
  const ssid = redactSecrets ? 'YOUR_WIFI_SSID' : escapeCppString(config.wifiSsid);
  const password = redactSecrets ? 'YOUR_WIFI_PASSWORD' : escapeCppString(config.wifiPassword);
  const host = escapeCppString(normalizeHost(config.bitaxeHost));
  const deviceLabel = escapeCppString((config.deviceLabel || '').trim());
  const nerdqaxeUrlRaw = (config.nerdqaxeUrl || '').trim();
  const nerdqaxeHost = escapeCppString(normalizeHost(nerdqaxeUrlRaw));
  const nerdqaxeUrl = nerdqaxeHost
    ? escapeCppString(
        /^https?:\/\//i.test(nerdqaxeUrlRaw)
          ? nerdqaxeUrlRaw
          : `http://${nerdqaxeHost}/api/v2/dashboard`
      )
    : '';
  const nerdqaxeLabel = escapeCppString((config.nerdqaxeLabel || '').trim());
  const enableNerdqaxeCompiled = Boolean(config.enableNerdqaxe && nerdqaxeHost.length > 0);
  const pwmLevel = Math.round((Math.min(100, Math.max(10, config.brightness)) / 100) * 255);
  const backendUrl = escapeCppString((config.telemetryBackendUrl || '').trim());
  const ingestToken = redactSecrets
    ? 'YOUR_TELEMETRY_INGEST_TOKEN'
    : escapeCppString((config.telemetryIngestToken || '').trim());
  const pushIntervalSec = Math.max(5, Math.min(300, config.telemetryPushIntervalSec || 10));

  return `#pragma once

// ============================================================================
// ESP32-4848S040C_I (4.0" 480x480 ST7701S + GT911) — Firmware Configuration
// Version       : v${ver}
// ============================================================================

static const char* FIRMWARE_VERSION = "${ver}";

// --- Local Wi-Fi Credentials (leave blank to boot into MinerDash-Setup AP) ---
static const char* WIFI_SSID     = "${ssid}";
static const char* WIFI_PASSWORD = "${password}";

// --- Miner Slot 1 (Optional compile-time default; configure anytime on /setup) ---
static const char* BITAXE_HOST         = "${host}";
static const char* BITAXE_INFO_URL     = "${host ? `http://${host}/api/system/info` : ''}";
static const char* BITAXE_RESTART_URL  = "${host ? `http://${host}/api/system/restart` : ''}";
static const char* DEVICE_LABEL        = "${deviceLabel}";

// --- Miner Slot 2 (Optional compile-time default; configure anytime on /setup) ---
static const bool  ENABLE_NERDQAXE                  = ${enableNerdqaxeCompiled ? 'true' : 'false'};
static const char* NERDQAXE_HOST                    = "${nerdqaxeHost}";
static const char* NERDQAXE_INFO_URL                = "${nerdqaxeUrl}";
static const char* NERDQAXE_FALLBACK_INFO_URL       = "${nerdqaxeHost ? `http://${nerdqaxeHost}/api/system/info` : ''}";
static const char* NERDQAXE_FALLBACK_DASH_URL       = "${nerdqaxeHost ? `http://${nerdqaxeHost}/api/system/statistics/dashboard` : ''}";
static const char* NERDQAXE_RESTART_URL             = "${nerdqaxeHost ? `http://${nerdqaxeHost}/api/system/restart` : ''}";
static const char* NERDQAXE_LABEL                   = "${nerdqaxeLabel}";

// --- Built-In LAN Web Dashboard & Optional Cloud Backend Sync ---
static const bool     ENABLE_WEB_SERVER          = ${config.enableWebServer ? 'true' : 'false'};
static const uint16_t WEB_SERVER_PORT            = 80;
static const char*    TELEMETRY_BACKEND_URL      = "${backendUrl}";
static const char*    TELEMETRY_INGEST_TOKEN     = "${ingestToken}";
static const uint32_t TELEMETRY_PUSH_INTERVAL_MS = ${pushIntervalSec * 1000}UL;

// --- Polling & Display Preferences ---
static const uint32_t POLL_INTERVAL_MS        = ${Math.max(1, config.pollIntervalSec) * 1000}UL;
static const uint16_t DISPLAY_ROTATION_DEG    = ${normalizeRotationDeg(config.rotation)};
static const uint8_t  BACKLIGHT_PWM_DEFAULT    = ${pwmLevel}; // ${config.brightness}%
static const uint16_t SCREEN_BLANK_TIMEOUT_MIN = 5;           // Default 5 min inactivity -> blank display (0 = never)
static const char*    DASHBOARD_TITLE_DEFAULT  = "My Dashboard";
static const char*    SETUP_AP_SSID            = "MinerDash-Setup";
static const char*    SETUP_AP_IP_DEFAULT      = "192.168.4.1";
static const bool     REQUIRE_RESTART_CONFIRM  = ${config.requireRestartConfirm ? 'true' : 'false'};

// --- ESP32-4848S040C_I Verified Hardware Pinout (ESP32-S3-WROOM-1-N16R8) ---
// ST7701S 3-Wire Software SPI Initialization Bus
#define LCD_SPI_CS    39
#define LCD_SPI_SCK   48
#define LCD_SPI_MOSI  47

// 16-bit RGB565 Parallel Interface Control
#define LCD_DE        18
#define LCD_VSYNC     17
#define LCD_HSYNC     16
#define LCD_PCLK      21

// 16-bit RGB565 Data Bus
#define LCD_R0        11
#define LCD_R1        12
#define LCD_R2        13
#define LCD_R3        14
#define LCD_R4        0

#define LCD_G0        8
#define LCD_G1        20
#define LCD_G2        3
#define LCD_G3        46
#define LCD_G4        9
#define LCD_G5        10

#define LCD_B0        4
#define LCD_B1        5
#define LCD_B2        6
#define LCD_B3        7
#define LCD_B4        15

// Backlight Control (PWM)
#define LCD_BL_PIN    38

// GT911 Capacitive Touch Controller (I2C)
#define TOUCH_I2C_SDA 19
#define TOUCH_I2C_SCL 45
#define TOUCH_INT     -1
#define TOUCH_RST     -1
#define TOUCH_WIDTH   480
#define TOUCH_HEIGHT  480
`;
}

export function generateMainCpp(config: FirmwareConfig, inlineConfig = false): string {
  const configBlock = inlineConfig ? generateConfigHeader(config) : '#include "config.h"';

  return `// ============================================================================
// ESP32-4848S040C_I Miner Dashboard Touchscreen Controller & Wi-Fi Scanner
// Target MCU : ESP32-S3-WROOM-1-N16R8 (16MB Flash, 8MB OPI PSRAM)
// Display    : 4.0" 480x480 IPS RGB (ST7701S) + GT911 Capacitive Touch
// ============================================================================

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WebServer.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <Arduino_GFX_Library.h>

${configBlock}

// --- Display Palette (RGB565) ---
#define C_BG          0x0842  // Deep slate #0B0E14
#define C_SURFACE     0x10A4  // Panel #12161F
#define C_SURFACE_ALT 0x18E6  // Button/Elevated #1A202C
#define C_BORDER      0x2968  // Hairline border #252E3E
#define C_TEXT        0xF7BE  // Primary white #F1F5F9
#define C_MUTED       0x94B2  // Secondary gray #94A3B8
#define C_AMBER       0xFBE0  // Primary Accent #F59E0B
#define C_GREEN       0x1D08  // Nominal #16A34A
#define C_RED         0xD945  // Alert / Restart #DC2626
#define C_BLUE        0x3C3F  // Network Scan #3B82F6

// --- Display Hardware Drivers (ST7701S 480x480 RGB565 + Optional 45-Deg CW PSRAM Canvas) ---
Arduino_DataBus *lcdBus = nullptr;
Arduino_ESP32RGBPanel *rgbPanel = nullptr;
Arduino_RGB_Display *physGfx = nullptr;
Arduino_Canvas *canvasGfx = nullptr;
Arduino_GFX *gfx = nullptr;
uint16_t *rotFrameBuf = nullptr;
uint16_t rtRotationDeg = DISPLAY_ROTATION_DEG;
bool use45Rotation = false;
bool gfxReady = false;
bool pendingApplyRotation = false;

static uint16_t normalizeRotDeg(int deg) {
  if (deg == 45) return 45;
  int m = ((deg % 360) + 360) % 360;
  if (m == 90 || m == 180 || m == 270) return (uint16_t)m;
  return 0;
}

static uint16_t stepRotation90(uint16_t cur, bool clockwise) {
  if (cur == 45) return clockwise ? 90 : 0;
  int m = ((int)cur % 360 + 360) % 360;
  return (uint16_t)((m + (clockwise ? 90 : 270)) % 360);
}

static void presentDisplay() {
  if (!gfxReady || !physGfx) return;
  if (!use45Rotation || !canvasGfx || !rotFrameBuf) return;

  uint16_t *src = canvasGfx->getFramebuffer();
  if (!src) return;

  // Fast integer-only 45-degree CW inscribed-diamond transform with 4-tap RGB565 antialiasing
  for (int y = 0; y < 480; y++) {
    int half = abs(y - 240);
    int xStart = half;
    int xEnd = 479 - half;
    uint16_t *dstRow = rotFrameBuf + (size_t)y * 480;
    for (int x = xStart; x <= xEnd; x++) {
      if (x == xStart || x == xEnd) {
        dstRow[x] = C_BORDER;
        continue;
      }
      int sx = x + y - 240;
      int sy = y - x + 240;
      int sx0 = (sx < 0) ? 0 : ((sx > 479) ? 479 : sx);
      int sy0 = (sy < 0) ? 0 : ((sy > 479) ? 479 : sy);
      int sx1 = (sx0 < 479) ? (sx0 + 1) : 479;
      int sy1 = (sy0 < 479) ? (sy0 + 1) : 479;
      uint16_t p0 = src[(size_t)sy0 * 480 + sx0];
      uint16_t p1 = src[(size_t)sy0 * 480 + sx1];
      uint16_t p2 = src[(size_t)sy1 * 480 + sx0];
      uint16_t p3 = src[(size_t)sy1 * 480 + sx1];
      uint32_t r = ((p0 >> 11) + (p1 >> 11) + (p2 >> 11) + (p3 >> 11) + 2) >> 2;
      uint32_t g = (((p0 >> 5) & 0x3F) + ((p1 >> 5) & 0x3F) + ((p2 >> 5) & 0x3F) + ((p3 >> 5) & 0x3F) + 2) >> 2;
      uint32_t b = ((p0 & 0x1F) + (p1 & 0x1F) + (p2 & 0x1F) + (p3 & 0x1F) + 2) >> 2;
      dstRow[x] = (uint16_t)((r << 11) | (g << 5) | b);
    }
  }
  physGfx->draw16bitRGBBitmap(0, 0, rotFrameBuf, 480, 480);
}

// --- Reliable Backlight Control (20 kHz LEDC Core 3.1, Zero Boost-IC Step-Down Glitch) ---
static uint8_t currentBacklightPwm = 0;

static void setDisplayBacklight(uint8_t pwm) {
  ledcWrite(LCD_BL_PIN, pwm);
  currentBacklightPwm = pwm;
}

static bool initDisplay() {
  rtRotationDeg = normalizeRotDeg((int)rtRotationDeg);
  Serial.printf("[LCD] Allocating ST7701S 480x480 RGB565 driver (rotation %u deg CW)...\\n",
                (unsigned)rtRotationDeg);
  Serial.flush();

  lcdBus = new Arduino_SWSPI(
    GFX_NOT_DEFINED /* DC */,
    LCD_SPI_CS,
    LCD_SPI_SCK,
    LCD_SPI_MOSI,
    GFX_NOT_DEFINED /* MISO */
  );

  rgbPanel = new Arduino_ESP32RGBPanel(
    LCD_DE, LCD_VSYNC, LCD_HSYNC, LCD_PCLK,
    LCD_R0, LCD_R1, LCD_R2, LCD_R3, LCD_R4,
    LCD_G0, LCD_G1, LCD_G2, LCD_G3, LCD_G4, LCD_G5,
    LCD_B0, LCD_B1, LCD_B2, LCD_B3, LCD_B4,
    1 /* hsync_polarity */, 10 /* hsync_front_porch */, 8 /* hsync_pulse_width */, 50 /* hsync_back_porch */,
    1 /* vsync_polarity */, 10 /* vsync_front_porch */, 8 /* vsync_pulse_width */, 20 /* vsync_back_porch */,
    0 /* pclk_active_neg */, 12000000 /* prefer_speed: 12MHz stable PSRAM clock */
  );

  uint8_t hwRot = 0;
  if (rtRotationDeg == 90) hwRot = 1;
  else if (rtRotationDeg == 180) hwRot = 2;
  else if (rtRotationDeg == 270) hwRot = 3;

  physGfx = new Arduino_RGB_Display(
    480, 480, rgbPanel, hwRot, true /* auto_flush */,
    lcdBus, GFX_NOT_DEFINED /* RST */,
    st7701_type9_init_operations, sizeof(st7701_type9_init_operations)
  );

  if (!lcdBus || !rgbPanel || !physGfx) {
    Serial.println("[LCD] ERROR: Failed to allocate display objects");
    return false;
  }

  Serial.println("[LCD] Calling physGfx->begin()...");
  Serial.flush();
  if (!physGfx->begin()) {
    Serial.println("[LCD] ERROR: physGfx->begin() returned false!");
    return false;
  }

  physGfx->fillScreen(0x0000);
  gfx = physGfx;
  use45Rotation = false;

  if (rtRotationDeg == 45) {
    canvasGfx = new Arduino_Canvas(480, 480, physGfx);
    rotFrameBuf = (uint16_t *)ps_malloc(480UL * 480UL * sizeof(uint16_t));
    if (canvasGfx && canvasGfx->begin(GFX_SKIP_OUTPUT_BEGIN) && rotFrameBuf) {
      memset(rotFrameBuf, 0, 480UL * 480UL * sizeof(uint16_t));
      gfx = canvasGfx;
      use45Rotation = true;
      Serial.println("[LCD] 45-degree CW PSRAM diamond framebuffer rotation active");
    } else {
      Serial.println("[LCD] Warning: 45-deg PSRAM canvas unavailable, falling back to 0 deg");
      rtRotationDeg = 0;
      if (rotFrameBuf) { free(rotFrameBuf); rotFrameBuf = nullptr; }
    }
  }

  gfxReady = true;
  gfx->fillScreen(C_BG);
  presentDisplay();
  ledcAttach(LCD_BL_PIN, 20000, 8); // 20 kHz 8-bit LEDC PWM (cleanly drives ESP32-4848S040C_I backlight IC)
  setDisplayBacklight(BACKLIGHT_PWM_DEFAULT);
  Serial.printf("[LCD] Ready! Rotation=%u deg CW | Backlight PWM=%u\\n",
                (unsigned)rtRotationDeg, (unsigned)BACKLIGHT_PWM_DEFAULT);
  Serial.flush();
  return true;
}

static void applyDisplayRotation(uint16_t deg) {
  deg = normalizeRotDeg((int)deg);
  rtRotationDeg = deg;
  if (!gfxReady || !physGfx) return;

  if (deg == 45) {
    if (!canvasGfx) {
      canvasGfx = new Arduino_Canvas(480, 480, physGfx);
      if (canvasGfx && !canvasGfx->begin(GFX_SKIP_OUTPUT_BEGIN)) {
        delete canvasGfx;
        canvasGfx = nullptr;
      }
    }
    if (!rotFrameBuf) {
      rotFrameBuf = (uint16_t *)ps_malloc(480UL * 480UL * sizeof(uint16_t));
    }
    if (canvasGfx && rotFrameBuf) {
      memset(rotFrameBuf, 0, 480UL * 480UL * sizeof(uint16_t));
      physGfx->setRotation(0);
      physGfx->fillScreen(0x0000);
      gfx = canvasGfx;
      use45Rotation = true;
    } else {
      rtRotationDeg = 0;
      use45Rotation = false;
      gfx = physGfx;
      physGfx->setRotation(0);
    }
  } else {
    uint8_t hwRot = (deg == 90) ? 1 : (deg == 180 ? 2 : (deg == 270 ? 3 : 0));
    use45Rotation = false;
    gfx = physGfx;
    physGfx->setRotation(hwRot);
  }
  gfx->fillScreen(C_BG);
  presentDisplay();
  Serial.printf("[LCD] Runtime rotation applied: %u deg CW\\n", (unsigned)rtRotationDeg);
  Serial.flush();
}

// --- Native I2C GT911 Capacitive Touch Driver (Core 3.x Safe, 100 kHz + Auto-Recovery) ---
static uint8_t gt911Addr = 0x5D;
static bool    gt911Ready = false;
static uint8_t gt911I2cFailCount = 0;

static void gt911WriteReg(uint16_t reg, uint8_t val) {
  Wire.beginTransmission(gt911Addr);
  Wire.write((uint8_t)(reg >> 8));
  Wire.write((uint8_t)(reg & 0xFF));
  Wire.write(val);
  Wire.endTransmission();
}

static bool gt911ReadRegs(uint16_t reg, uint8_t *buf, size_t len) {
  Wire.beginTransmission(gt911Addr);
  Wire.write((uint8_t)(reg >> 8));
  Wire.write((uint8_t)(reg & 0xFF));
  if (Wire.endTransmission(false) != 0) return false;
  size_t got = Wire.requestFrom((uint8_t)gt911Addr, (uint8_t)len);
  if (got < len) return false;
  for (size_t i = 0; i < len; i++) {
    buf[i] = Wire.read();
  }
  return true;
}

static bool gt911Init() {
  Wire.begin(TOUCH_I2C_SDA, TOUCH_I2C_SCL);
  Wire.setClock(100000); // 100 kHz standard mode is rock-solid alongside RGB DMA & backlight switching
  Wire.setTimeOut(50);
  uint8_t candidates[2] = { 0x5D, 0x14 };
  for (int i = 0; i < 2; i++) {
    Wire.beginTransmission(candidates[i]);
    if (Wire.endTransmission() == 0) {
      gt911Addr = candidates[i];
      gt911Ready = true;
      gt911I2cFailCount = 0;
      Serial.printf("[TOUCH] GT911 detected at I2C 0x%02X (100 kHz)\\n", gt911Addr);
      gt911WriteReg(0x814E, 0x00);
      return true;
    }
  }
  gt911Ready = false;
  Serial.println("[TOUCH] Warning: GT911 not detected at 0x5D or 0x14");
  return false;
}

static bool gt911ReadTouch(int16_t &tx, int16_t &ty, bool wakeMode = false) {
  uint8_t status = 0;
  if (!gt911ReadRegs(0x814E, &status, 1)) {
    if (++gt911I2cFailCount >= 10) {
      gt911I2cFailCount = 0;
      Serial.println("[TOUCH] I2C read recovery — re-initializing GT911...");
      Wire.end();
      delay(5);
      gt911Init();
    }
    return false;
  }
  gt911I2cFailCount = 0;

  uint8_t points = status & 0x0F;
  bool bufferReady = (status & 0x80) != 0;
  if (!bufferReady && points == 0) return false;

  bool touched = false;
  if (points > 0 && points <= 5) {
    uint8_t data[6] = {0};
    if (gt911ReadRegs(0x8150, data, 6)) {
      int16_t rawX = constrain((int16_t)(data[0] | ((uint16_t)data[1] << 8)), 0, 479);
      int16_t rawY = constrain((int16_t)(data[2] | ((uint16_t)data[3] << 8)), 0, 479);
      if (use45Rotation) {
        int16_t lx = rawX + rawY - 240;
        int16_t ly = rawY - rawX + 240;
        if (wakeMode || (lx >= 0 && lx <= 479 && ly >= 0 && ly <= 479)) {
          tx = constrain(lx, 0, 479);
          ty = constrain(ly, 0, 479);
          touched = true;
        }
      } else if (rtRotationDeg == 90) {
        tx = rawY;
        ty = 479 - rawX;
        touched = true;
      } else if (rtRotationDeg == 180) {
        tx = 479 - rawX;
        ty = 479 - rawY;
        touched = true;
      } else if (rtRotationDeg == 270) {
        tx = 479 - rawY;
        ty = rawX;
        touched = true;
      } else {
        tx = rawX;
        ty = rawY;
        touched = true;
      }
    } else if (wakeMode) {
      tx = 240;
      ty = 240;
      touched = true;
    }
  } else if (wakeMode && bufferReady) {
    // Quick tap that already released during an HTTP poll leaves GT911 bit 7 latched with points=0
    tx = 240;
    ty = 240;
    touched = true;
  }
  gt911WriteReg(0x814E, 0x00);
  return touched;
}

// --- Application State ---
enum ScreenMode {
  SCREEN_COMBINED = 0,
  SCREEN_BITAXE = 1,
  SCREEN_NERDQAXE = 2,
  SCREEN_WIFI_SCAN = 3,
  SCREEN_CONFIRM_RESTART = 4
};

enum RestartTarget {
  RESTART_BITAXE = 0,
  RESTART_NERDQAXE = 1
};

struct MinerTelemetry {
  bool   online          = false;
  float  hashRate        = 0.0f;   // GH/s
  float  asicTemp        = 0.0f;   // C
  float  vrTemp          = 0.0f;   // C
  float  powerWatts      = 0.0f;   // W
  int    coreVoltageMv   = 0;      // mV
  int    frequencyMhz    = 0;      // MHz
  int    fanPercent      = 0;      // %
  int    fanRpm          = 0;
  long   sharesAccepted  = 0;
  long   sharesRejected  = 0;
  uint32_t uptimeSeconds = 0;
  String bestDiff        = "--";
  String bestSessionDiff = "--";
  String poolDifficulty  = "--";
  String stratumUrl      = "--";
  String firmwareVersion = "--";
  String lastError       = "";
  bool   preferSystemInfo = false;
};

static const int MAX_EXTRA_DEVICES = 4;
struct ExtraMinerDevice {
  bool           used    = false;
  bool           enabled = true;
  String         name    = "";
  String         host    = "";
  String         type    = "bitaxe"; // "bitaxe" or "nerdqaxe"
  MinerTelemetry data;
};
ExtraMinerDevice extraDevices[MAX_EXTRA_DEVICES];
MinerTelemetry miner;      // Display Slot 1
MinerTelemetry nerdqaxe;   // Display Slot 2

// Runtime network, display & fleet config (defaults from config.h, persisted in ESP32 NVS via /setup)
String rtWifiSsid;
String rtWifiPass;
String rtDashboardTitle;
uint16_t rtScreenTimeoutMin = SCREEN_BLANK_TIMEOUT_MIN;
bool   rtFactoryClean     = false;
bool   rtSetupMode        = false;
bool   setupApActive      = false;
String rtSetupApIp        = SETUP_AP_IP_DEFAULT;
bool   rtBitaxeEnabled    = true;
String rtBitaxeHost;
String rtBitaxeLabel;
String rtBitaxeType       = "bitaxe";
String rtNerdqaxeHost;
String rtNerdqaxeLabel;
String rtNerdqaxeType     = "nerdqaxe";
bool   rtNerdqaxeEnabled  = true;
bool   pendingEspReboot   = false;
uint32_t pendingEspRebootAt = 0;

enum WifiTestState {
  WIFI_TEST_IDLE = 0,
  WIFI_TEST_CONNECTING = 1,
  WIFI_TEST_CONNECTED = 2,
  WIFI_TEST_FAILED = 3
};

bool          wifiEverConnected      = false;
WifiTestState wifiTestState          = WIFI_TEST_IDLE;
bool          pendingWifiTestStart   = false;
uint32_t      pendingWifiTestStartAt = 0;
uint32_t      wifiTestStartedAt      = 0;
uint32_t      lastWifiTestCheckMs    = 0;
String        wifiTestSsid           = "";
String        wifiTestPass           = "";
String        wifiTestIp             = "";
int           wifiTestRssi           = 0;
String        wifiTestError          = "";
bool          wifiTestHadPrevConn    = false;
String        wifiTestPrevSsid       = "";
String        wifiTestPrevPass       = "";
bool          pendingSetupExit       = false;
uint32_t      pendingSetupExitAt     = 0;
static const uint32_t WIFI_TEST_TIMEOUT_MS = 15000;

static const char *wifiTestStateStr() {
  if (wifiTestState == WIFI_TEST_CONNECTING) return "connecting";
  if (wifiTestState == WIFI_TEST_CONNECTED)  return "connected";
  if (wifiTestState == WIFI_TEST_FAILED)     return "failed";
  return "idle";
}

static bool isBitaxeActive()   { return rtBitaxeEnabled && rtBitaxeHost.length() > 0; }
static bool isNerdqaxeActive() { return rtNerdqaxeEnabled && rtNerdqaxeHost.length() > 0; }

static String sanitizeHostInput(const String &raw) {
  String s = raw;
  s.trim();
  if (s.startsWith("http://") || s.startsWith("HTTP://")) s = s.substring(7);
  else if (s.startsWith("https://") || s.startsWith("HTTPS://")) s = s.substring(8);
  int slash = s.indexOf('/');
  if (slash >= 0) s = s.substring(0, slash);
  String clean;
  clean.reserve(s.length());
  for (size_t i = 0; i < s.length() && clean.length() < 64; i++) {
    char c = s[i];
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
        c == '.' || c == '-' || c == ':') {
      clean += c;
    }
  }
  return clean;
}

static String sanitizeIpv4Input(const String &raw, const char *fallback) {
  String s = sanitizeHostInput(raw);
  IPAddress ip;
  if (s.length() > 0 && ip.fromString(s)) {
    return ip.toString();
  }
  return String(fallback);
}

static String sanitizeLabelInput(const String &raw, const char *fallback) {
  String s = raw;
  s.trim();
  String clean;
  clean.reserve(40);
  for (size_t i = 0; i < s.length() && clean.length() < 40; i++) {
    unsigned char c = (unsigned char)s[i];
    if (c >= 0x20 && c != 0x7F) clean += (char)c;
  }
  clean.trim();
  return clean.length() > 0 ? clean : String(fallback);
}

static String getBitaxeInfoUrl()       { return "http://" + rtBitaxeHost + "/api/system/info"; }
static String getBitaxeRestartUrl()    { return "http://" + rtBitaxeHost + "/api/system/restart"; }
static String getNerdqaxeInfoUrl()     { return "http://" + rtNerdqaxeHost + "/api/v2/dashboard"; }
static String getNerdqaxeFallbackUrl() { return "http://" + rtNerdqaxeHost + "/api/system/info"; }
static String getNerdqaxeDashUrl()     { return "http://" + rtNerdqaxeHost + "/api/system/statistics/dashboard"; }
static String getNerdqaxeRestartUrl()  { return "http://" + rtNerdqaxeHost + "/api/system/restart"; }

static void saveRuntimeConfig();

static void loadRuntimeConfig() {
  bool hasNvs  = false;
  bool isClean = false;
  bool inSetup = false;

  Preferences prefs;
  if (prefs.begin("pablo_cfg", true)) {
    hasNvs  = true;
    isClean = prefs.getBool("clean_cfg", false);
    inSetup = prefs.getBool("setup_mode", false);
  }

  // If factory-reset (or upgrading from an earlier Setup Mode state), NEVER load compile-time
  // device IPs, Wi-Fi credentials, or "Pablo's Miner Dashboard" defaults from config.h!
  rtFactoryClean = isClean || inSetup;
  rtSetupMode    = inSetup;

  if (rtFactoryClean) {
    rtWifiSsid         = "";
    rtWifiPass         = "";
    rtDashboardTitle   = "My Dashboard";
    rtScreenTimeoutMin = SCREEN_BLANK_TIMEOUT_MIN;
    rtRotationDeg      = normalizeRotDeg(DISPLAY_ROTATION_DEG);
    rtSetupApIp        = SETUP_AP_IP_DEFAULT;
    rtBitaxeEnabled    = false;
    rtBitaxeHost       = "";
    rtBitaxeLabel      = "";
    rtBitaxeType       = "bitaxe";
    rtNerdqaxeEnabled  = false;
    rtNerdqaxeHost     = "";
    rtNerdqaxeLabel    = "";
    rtNerdqaxeType     = "nerdqaxe";
  } else {
    rtWifiSsid         = WIFI_SSID;
    rtWifiPass         = WIFI_PASSWORD;
    rtDashboardTitle   = DASHBOARD_TITLE_DEFAULT;
    rtScreenTimeoutMin = SCREEN_BLANK_TIMEOUT_MIN;
    rtRotationDeg      = normalizeRotDeg(DISPLAY_ROTATION_DEG);
    rtSetupApIp        = SETUP_AP_IP_DEFAULT;
    rtBitaxeEnabled    = (BITAXE_HOST[0] != '\\0');
    rtBitaxeHost       = BITAXE_HOST;
    rtBitaxeLabel      = DEVICE_LABEL;
    rtBitaxeType       = "bitaxe";
    rtNerdqaxeHost     = NERDQAXE_HOST;
    rtNerdqaxeLabel    = NERDQAXE_LABEL;
    rtNerdqaxeType     = "nerdqaxe";
    rtNerdqaxeEnabled  = (ENABLE_NERDQAXE && NERDQAXE_HOST[0] != '\\0');
  }
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    extraDevices[i] = ExtraMinerDevice();
  }

  if (!hasNvs) return;

  String apIp = sanitizeIpv4Input(prefs.getString("ap_ip", ""), SETUP_AP_IP_DEFAULT);
  if (apIp.length() > 0) rtSetupApIp = apIp;

  if (rtFactoryClean) {
    rtWifiSsid = prefs.getString("ssid", "");
    rtWifiPass = prefs.getString("pass", "");
    String dt = sanitizeLabelInput(prefs.getString("dash_lbl", ""), "");
    if (dt.length() > 0) rtDashboardTitle = dt;
    int toMin = prefs.getInt("scr_to", (int)SCREEN_BLANK_TIMEOUT_MIN);
    if (toMin < 0) toMin = 0;
    if (toMin > 1440) toMin = 1440;
    rtScreenTimeoutMin = (uint16_t)toMin;
    if (prefs.isKey("disp_rot")) {
      rtRotationDeg = normalizeRotDeg(prefs.getInt("disp_rot", (int)DISPLAY_ROTATION_DEG));
    }

    rtBitaxeEnabled   = prefs.getBool("b_en", false);
    rtBitaxeHost      = sanitizeHostInput(prefs.getString("b_host", ""));
    rtBitaxeLabel     = sanitizeLabelInput(prefs.getString("b_lbl", ""), "");
    rtBitaxeType      = (prefs.getString("b_type", "bitaxe") == "nerdqaxe") ? "nerdqaxe" : "bitaxe";

    rtNerdqaxeEnabled = prefs.getBool("n_en", false);
    rtNerdqaxeHost    = sanitizeHostInput(prefs.getString("n_host", ""));
    rtNerdqaxeLabel   = sanitizeLabelInput(prefs.getString("n_lbl", ""), "");
    rtNerdqaxeType    = (prefs.getString("n_type", "nerdqaxe") == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
  } else {
    String s = prefs.getString("ssid", "");
    if (s.length() > 0) rtWifiSsid = s;
    if (prefs.isKey("pass")) rtWifiPass = prefs.getString("pass", rtWifiPass);

    String dt = sanitizeLabelInput(prefs.getString("dash_lbl", ""), "");
    if (dt.length() > 0) rtDashboardTitle = dt;
    if (prefs.isKey("scr_to")) {
      int toMin = prefs.getInt("scr_to", SCREEN_BLANK_TIMEOUT_MIN);
      if (toMin < 0) toMin = 0;
      if (toMin > 1440) toMin = 1440;
      rtScreenTimeoutMin = (uint16_t)toMin;
    }
    if (prefs.isKey("disp_rot")) {
      rtRotationDeg = normalizeRotDeg(prefs.getInt("disp_rot", (int)DISPLAY_ROTATION_DEG));
    }

    if (prefs.isKey("b_en"))   rtBitaxeEnabled = prefs.getBool("b_en", true);
    if (prefs.isKey("b_host")) rtBitaxeHost    = sanitizeHostInput(prefs.getString("b_host", ""));
    if (prefs.isKey("b_lbl"))  rtBitaxeLabel   = sanitizeLabelInput(prefs.getString("b_lbl", ""), "");
    if (prefs.isKey("b_type")) {
      String bt = prefs.getString("b_type", "bitaxe");
      rtBitaxeType = (bt == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
    }

    if (prefs.isKey("n_en"))   rtNerdqaxeEnabled = prefs.getBool("n_en", ENABLE_NERDQAXE);
    if (prefs.isKey("n_host")) rtNerdqaxeHost    = sanitizeHostInput(prefs.getString("n_host", ""));
    if (prefs.isKey("n_lbl"))  rtNerdqaxeLabel   = sanitizeLabelInput(prefs.getString("n_lbl", ""), "");
    if (prefs.isKey("n_type")) {
      String nt = prefs.getString("n_type", "nerdqaxe");
      rtNerdqaxeType = (nt == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
    }
  }

  int exCount = prefs.getInt("ex_cnt", 0);
  if (exCount < 0) exCount = 0;
  if (exCount > MAX_EXTRA_DEVICES) exCount = MAX_EXTRA_DEVICES;
  for (int i = 0; i < exCount; i++) {
    char kN[10], kH[10], kT[10], kE[10];
    snprintf(kN, sizeof(kN), "ex%d_n", i);
    snprintf(kH, sizeof(kH), "ex%d_h", i);
    snprintf(kT, sizeof(kT), "ex%d_t", i);
    snprintf(kE, sizeof(kE), "ex%d_e", i);
    String h = sanitizeHostInput(prefs.getString(kH, ""));
    if (h.length() == 0) continue;
    extraDevices[i].used    = true;
    extraDevices[i].host    = h;
    extraDevices[i].name    = sanitizeLabelInput(prefs.getString(kN, ""), "Miner");
    String t                = prefs.getString(kT, "bitaxe");
    extraDevices[i].type    = (t == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
    extraDevices[i].enabled = prefs.getBool(kE, true);
  }
  prefs.end();

  // Upgrade legacy v2.0.0 factory-reset NVS (which only had setup_mode=true) so clean_cfg persists
  if (inSetup && !isClean) {
    saveRuntimeConfig();
  }

  Serial.printf("[CFG] Loaded NVS config: Clean=%s | SetupMode=%s | SetupIP=%s | Title=%s | Timeout=%um | SSID=%s | Slot1=%s | Slot2=%s | Extra=%d\\n",
                rtFactoryClean ? "YES" : "no", rtSetupMode ? "YES" : "no",
                rtSetupApIp.c_str(), rtDashboardTitle.c_str(),
                (unsigned)rtScreenTimeoutMin, rtWifiSsid.c_str(),
                isBitaxeActive() ? rtBitaxeHost.c_str() : "(none)",
                isNerdqaxeActive() ? rtNerdqaxeHost.c_str() : "(none)", exCount);
}

static void saveRuntimeConfig() {
  Preferences prefs;
  if (!prefs.begin("pablo_cfg", false)) {
    Serial.println("[CFG] Failed to open NVS namespace for writing");
    return;
  }
  prefs.putBool("clean_cfg", rtFactoryClean);
  prefs.putBool("setup_mode", rtSetupMode);
  prefs.putString("ap_ip", rtSetupApIp);
  prefs.putString("ssid", rtWifiSsid);
  prefs.putString("pass", rtWifiPass);
  prefs.putString("dash_lbl", rtDashboardTitle);
  prefs.putInt("scr_to", (int)rtScreenTimeoutMin);
  prefs.putInt("disp_rot", (int)rtRotationDeg);
  prefs.putBool("b_en", rtBitaxeEnabled);
  prefs.putString("b_host", rtBitaxeHost);
  prefs.putString("b_lbl", rtBitaxeLabel);
  prefs.putString("b_type", rtBitaxeType);
  prefs.putBool("n_en", rtNerdqaxeEnabled);
  prefs.putString("n_host", rtNerdqaxeHost);
  prefs.putString("n_lbl", rtNerdqaxeLabel);
  prefs.putString("n_type", rtNerdqaxeType);

  int count = 0;
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || extraDevices[i].host.length() == 0) continue;
    char kN[10], kH[10], kT[10], kE[10];
    snprintf(kN, sizeof(kN), "ex%d_n", count);
    snprintf(kH, sizeof(kH), "ex%d_h", count);
    snprintf(kT, sizeof(kT), "ex%d_t", count);
    snprintf(kE, sizeof(kE), "ex%d_e", count);
    prefs.putString(kN, extraDevices[i].name);
    prefs.putString(kH, extraDevices[i].host);
    prefs.putString(kT, extraDevices[i].type);
    prefs.putBool(kE, extraDevices[i].enabled);
    count++;
  }
  prefs.putInt("ex_cnt", count);
  prefs.end();
  Serial.printf("[CFG] Saved NVS config (clean=%s, title=%s, timeout=%um, ap_ip=%s, extra=%d)\\n",
                rtFactoryClean ? "YES" : "no", rtDashboardTitle.c_str(),
                (unsigned)rtScreenTimeoutMin, rtSetupApIp.c_str(), count);
}

static void factoryResetToSetupMode(const String &apIpStr) {
  String cleanIp = sanitizeIpv4Input(apIpStr, SETUP_AP_IP_DEFAULT);
  rtFactoryClean     = true;
  rtSetupMode        = true;
  wifiEverConnected  = false;
  wifiTestState      = WIFI_TEST_IDLE;
  pendingWifiTestStart = false;
  pendingSetupExit   = false;
  wifiTestSsid       = "";
  wifiTestPass       = "";
  wifiTestIp         = "";
  wifiTestRssi       = 0;
  wifiTestError      = "";
  rtSetupApIp        = cleanIp;
  rtDashboardTitle   = "My Dashboard";
  rtScreenTimeoutMin = SCREEN_BLANK_TIMEOUT_MIN;
  rtRotationDeg      = normalizeRotDeg(DISPLAY_ROTATION_DEG);
  rtWifiSsid         = "";
  rtWifiPass         = "";
  rtBitaxeEnabled    = false;
  rtBitaxeHost       = "";
  rtBitaxeLabel      = "";
  rtBitaxeType       = "bitaxe";
  rtNerdqaxeEnabled  = false;
  rtNerdqaxeHost     = "";
  rtNerdqaxeLabel    = "";
  rtNerdqaxeType     = "nerdqaxe";
  miner              = MinerTelemetry();
  nerdqaxe           = MinerTelemetry();
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    extraDevices[i] = ExtraMinerDevice();
  }

  Preferences prefs;
  if (prefs.begin("pablo_cfg", false)) {
    prefs.clear();
    prefs.putBool("clean_cfg",  true);
    prefs.putBool("setup_mode", true);
    prefs.putString("ap_ip",    cleanIp);
    prefs.putString("dash_lbl", "My Dashboard");
    prefs.putInt("scr_to",      (int)SCREEN_BLANK_TIMEOUT_MIN);
    prefs.putInt("disp_rot",    (int)rtRotationDeg);
    prefs.putString("ssid",     "");
    prefs.putString("pass",     "");
    prefs.putBool("b_en",       false);
    prefs.putString("b_host",   "");
    prefs.putString("b_lbl",    "");
    prefs.putString("b_type",   "bitaxe");
    prefs.putBool("n_en",       false);
    prefs.putString("n_host",   "");
    prefs.putString("n_lbl",    "");
    prefs.putString("n_type",   "nerdqaxe");
    prefs.putInt("ex_cnt",      0);
    prefs.end();
  }

  // Read-back verification log
  Preferences verify;
  if (verify.begin("pablo_cfg", true)) {
    Serial.printf("[CFG] Factory reset verified: clean=%s | setup=%s | title='%s' | slot1='%s' | slot2='%s' | extra=%d | ap_ip=%s\\n",
                  verify.getBool("clean_cfg", false) ? "YES" : "NO",
                  verify.getBool("setup_mode", false) ? "YES" : "NO",
                  verify.getString("dash_lbl", "").c_str(),
                  verify.getString("b_host", "").c_str(),
                  verify.getString("n_host", "").c_str(),
                  verify.getInt("ex_cnt", -1),
                  verify.getString("ap_ip", "").c_str());
    verify.end();
  }
}

struct ScannedAp {
  String ssid;
  int32_t rssi;
  int32_t channel;
  bool encrypted;
  bool isTarget;
};

struct TelemetrySample {
  float totalHashRate;
  float bitaxeHashRate;
  float nerdqaxeHashRate;
  float maxAsicTemp;
  float maxVrTemp;
  float totalPowerWatts;
  bool  online;
};

static const int MAX_HISTORY_SAMPLES = 48;
TelemetrySample telemetryHistory[MAX_HISTORY_SAMPLES];
int historyHead = 0;
int historyCount = 0;

WebServer webServer(WEB_SERVER_PORT);
bool webServerStarted = false;

ScreenMode currentScreen = SCREEN_COMBINED;
ScreenMode lastDashboardTab = SCREEN_COMBINED;
RestartTarget pendingRestartTarget = RESTART_BITAXE;
String nerdqaxeLastUrl = "";
int nerdqaxeLastHttpCode = 0;
size_t nerdqaxeLastBytes = 0;
String nerdqaxeRawPreview = "";
ScannedAp scannedAps[10];
int scannedCount = 0;
bool isScanningWifi = false;
String toastMessage = "";
uint32_t toastExpiresAt = 0;
uint32_t lastPollMs = 0;
uint32_t lastWifiRetryMs = 0;
uint32_t lastTouchMs = 0;
uint32_t lastActivityMs = 0;
uint32_t screenBlankedAtMs = 0;
bool     screenBlanked = false;
bool     pendingWakeScreen = false;
int      nextPollSlot = 0;
uint32_t lastBackendPushMs = 0;

// --- Touch Hit Regions (480x480 layout) ---
struct Rect {
  int16_t x, y, w, h;
  bool contains(int16_t px, int16_t py) const {
    return px >= x && px <= (x + w) && py >= y && py <= (y + h);
  }
};

// Top 3-Tab Fleet Switcher (y=60..90)
const Rect BTN_TAB_COMBINED  = { 16,  60, 144, 30 };
const Rect BTN_TAB_BITAXE    = { 168, 60, 144, 30 };
const Rect BTN_TAB_NERDQAXE  = { 320, 60, 144, 30 };

// Main Dashboard Tappable Device Summary Cards (y=198..356)
const Rect CARD_BITAXE_TAP   = { 16,  198, 218, 158 };
const Rect CARD_NERDQAXE_TAP = { 246, 198, 218, 158 };

// Individual Miner Detail Screen Bottom Action Button (Slot 1 & Slot 2 tabs only)
const Rect BTN_RESTART_MINER = { 16,  406, 448, 58 };

// Wi-Fi Scanner Screen Buttons
const Rect BTN_WIFI_BACK     = { 16,  412, 140, 52 };
const Rect BTN_WIFI_RESCAN   = { 172, 412, 140, 52 };
const Rect BTN_WIFI_REJOIN   = { 328, 412, 136, 52 };

// Confirm Restart Modal Buttons
const Rect BTN_CONFIRM_NO    = { 44,  302, 124, 52 };
const Rect BTN_CONFIRM_BIT   = { 178, 302, 124, 52 };
const Rect BTN_CONFIRM_NERD  = { 312, 302, 124, 52 };
const Rect BTN_CONFIRM_YES   = { 252, 302, 176, 52 };

// --- Forward Declarations ---
void drawCurrentScreen();

// --- Helper Utilities ---
void showToast(const String &msg, uint32_t durationMs = 3500) {
  toastMessage = msg;
  toastExpiresAt = millis() + durationMs;
  Serial.println("[UI] " + msg);
}

String formatUptime(uint32_t sec) {
  uint32_t d = sec / 86400;
  uint32_t h = (sec % 86400) / 3600;
  uint32_t m = (sec % 3600) / 60;
  char buf[32];
  if (d > 0) snprintf(buf, sizeof(buf), "%lud %luh %lum", d, h, m);
  else snprintf(buf, sizeof(buf), "%luh %lum", h, m);
  return String(buf);
}

void drawButton(const Rect &r, const char *label, uint16_t fill, uint16_t border, uint16_t textCol) {
  if (!gfxReady || !gfx || !label) return;
  gfx->fillRoundRect(r.x, r.y, r.w, r.h, 10, fill);
  gfx->drawRoundRect(r.x, r.y, r.w, r.h, 10, border);
  gfx->setTextSize(2);
  gfx->setTextColor(textCol);
  int16_t textW = (int16_t)strlen(label) * 12;
  int16_t tx = r.x + (r.w - textW) / 2;
  int16_t ty = r.y + (r.h - 16) / 2;
  gfx->setCursor(tx, ty);
  gfx->print(label);
}

// --- Wi-Fi Connection, First-Time Setup Access Point & Network Scanner ---
static void startSetupAccessPoint() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_AP_STA); // AP + STA allows scanning nearby 2.4GHz Wi-Fi networks while connected to the hotspot
  WiFi.setSleep(false);
  IPAddress apIp;
  if (!apIp.fromString(rtSetupApIp)) {
    apIp.fromString(SETUP_AP_IP_DEFAULT);
    rtSetupApIp = SETUP_AP_IP_DEFAULT;
  }
  IPAddress apMask(255, 255, 255, 0);
  WiFi.softAPConfig(apIp, apIp, apMask);
  WiFi.softAP(SETUP_AP_SSID);
  setupApActive = true;
  Serial.printf("[SETUP AP] Hotspot '%s' active at http://%s/setup\\n",
                SETUP_AP_SSID, WiFi.softAPIP().toString().c_str());
}

void connectConfiguredWifi(bool isBootCheck = false) {
  if (rtSetupMode || rtWifiSsid.length() == 0) {
    rtSetupMode = true;
    startSetupAccessPoint();
    return;
  }

  Serial.printf("[WIFI] Connecting to SSID: %s\\n", rtWifiSsid.c_str());
  // Critical for ESP32-S3 RGB LCD panels: disable NVS flash writes during Wi-Fi
  // connect/reconnect so Flash/PSRAM cache is never disabled while RGB DMA runs.
  WiFi.persistent(false);
  WiFi.mode(setupApActive ? WIFI_AP_STA : WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(rtWifiSsid.c_str(), rtWifiPass.c_str());

  uint32_t start = millis();
  uint32_t waitMs = isBootCheck ? 12000 : 10000;
  while (WiFi.status() != WL_CONNECTED && millis() - start < waitMs) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0) {
    wifiEverConnected = true;
    rtSetupMode       = false;
    wifiTestState     = WIFI_TEST_CONNECTED;
    wifiTestSsid      = rtWifiSsid;
    wifiTestIp        = WiFi.localIP().toString();
    wifiTestRssi      = WiFi.RSSI();
    wifiTestError     = "";
    if (setupApActive) {
      WiFi.softAPdisconnect(true);
      WiFi.mode(WIFI_STA);
      setupApActive = false;
    }
    Serial.printf("[WIFI] Connected! IP: %s | RSSI: %d dBm\\n",
                  wifiTestIp.c_str(), wifiTestRssi);
    showToast("Connected: " + wifiTestIp);
  } else {
    wl_status_t st = WiFi.status();
    if (!wifiEverConnected || isBootCheck) {
      // Never confirmed a Wi-Fi connection yet — stay in Setup Mode & keep /setup active until confirmed
      WiFi.disconnect(false, false);
      rtSetupMode   = true;
      wifiTestState = WIFI_TEST_FAILED;
      wifiTestSsid  = rtWifiSsid;
      wifiTestIp    = "";
      if (st == WL_NO_SSID_AVAIL) {
        wifiTestError = "Network '" + rtWifiSsid + "' not found. Check 2.4 GHz SSID spelling.";
      } else if (st == WL_CONNECT_FAILED) {
        wifiTestError = "Authentication failed for '" + rtWifiSsid + "'. Check Wi-Fi password.";
      } else {
        wifiTestError = "Could not connect to '" + rtWifiSsid + "'. Check password and 2.4 GHz signal.";
      }
      Serial.printf("[WIFI] Boot connection failed (%d) — staying in Setup Mode until Wi-Fi is confirmed\\n", (int)st);
      if (!setupApActive) {
        startSetupAccessPoint();
      }
    } else {
      Serial.println("[WIFI] Connection timeout — enabling fallback Setup Hotspot + background retry");
      if (!setupApActive) {
        startSetupAccessPoint();
      }
      showToast("Setup AP: " + String(SETUP_AP_SSID) + " @ " + rtSetupApIp);
    }
  }
}

void runWifiScan() {
  isScanningWifi = true;
  drawCurrentScreen();

  Serial.println("[WIFI] Scanning local 2.4GHz networks...");
  int n = WiFi.scanNetworks(false /* async */, false /* show_hidden */);
  scannedCount = 0;

  if (n > 0) {
    for (int i = 0; i < n; i++) {
      String ssid = WiFi.SSID(i);
      ssid.trim();
      if (ssid.length() == 0) continue;
      int32_t rssi = WiFi.RSSI(i);
      int32_t ch   = WiFi.channel(i);
      bool enc     = (WiFi.encryptionType(i) != WIFI_AUTH_OPEN);

      // Deduplicate mesh/multi-AP SSIDs by keeping the strongest RSSI entry
      int existing = -1;
      for (int j = 0; j < scannedCount; j++) {
        if (scannedAps[j].ssid == ssid) { existing = j; break; }
      }
      if (existing >= 0) {
        if (rssi > scannedAps[existing].rssi) {
          scannedAps[existing].rssi      = rssi;
          scannedAps[existing].channel   = ch;
          scannedAps[existing].encrypted = enc;
        }
        continue;
      }

      if (scannedCount < 10) {
        scannedAps[scannedCount].ssid      = ssid;
        scannedAps[scannedCount].rssi      = rssi;
        scannedAps[scannedCount].channel   = ch;
        scannedAps[scannedCount].encrypted = enc;
        scannedAps[scannedCount].isTarget  = (ssid == rtWifiSsid);
        scannedCount++;
      }
    }

    // Sort strongest signal first
    for (int i = 0; i < scannedCount - 1; i++) {
      for (int j = i + 1; j < scannedCount; j++) {
        if (scannedAps[j].rssi > scannedAps[i].rssi) {
          ScannedAp tmp = scannedAps[i];
          scannedAps[i] = scannedAps[j];
          scannedAps[j] = tmp;
        }
      }
    }

    for (int i = 0; i < scannedCount; i++) {
      Serial.printf("  [%d] %-24s %4ld dBm  CH %-2ld  %s\\n",
                    i + 1,
                    scannedAps[i].ssid.c_str(),
                    (long)scannedAps[i].rssi,
                    (long)scannedAps[i].channel,
                    scannedAps[i].encrypted ? "WPA" : "OPEN");
    }
  }
  WiFi.scanDelete();
  isScanningWifi = false;
  Serial.printf("[WIFI] Scan complete: %d unique networks (%d raw)\\n", scannedCount, n);
}

// --- AxeOS / Bitaxe REST API Calls ---
// Safe JSON extractor: avoids ArduinoJson v7.4.3 Variant::as<String>() -> Writer<String>
// null-pointer crash on ESP32 Core 3.1 when AxeOS returns numeric bestDiff values.
static String readJsonText(JsonVariant v, const char *fallback) {
  if (v.isNull()) return String(fallback);
  if (v.is<const char *>()) {
    const char *s = v.as<const char *>();
    if (s && s[0] != '\\0') return String(s);
    return String(fallback);
  }
  if (v.is<double>() || v.is<long long>() || v.is<unsigned long long>()) {
    double n = v.as<double>();
    char buf[32];
    if (n >= 1e12)      snprintf(buf, sizeof(buf), "%.2f T", n / 1e12);
    else if (n >= 1e9)  snprintf(buf, sizeof(buf), "%.2f G", n / 1e9);
    else if (n >= 1e6)  snprintf(buf, sizeof(buf), "%.2f M", n / 1e6);
    else if (n >= 1e3)  snprintf(buf, sizeof(buf), "%.1f K", n / 1e3);
    else                snprintf(buf, sizeof(buf), "%.0f", n);
    return String(buf);
  }
  return String(fallback);
}

static String readPoolDiffText(JsonVariant v, const char *fallback) {
  if (v.isNull() || v.is<JsonObject>() || v.is<JsonArray>()) return String(fallback);
  if (v.is<const char *>()) {
    const char *s = v.as<const char *>();
    if (!s || s[0] == '\\0') return String(fallback);
    String txt(s);
    txt.trim();
    if (txt.length() == 0 || txt == "0" || txt == "null" || txt == "--") return String(fallback);
    return txt;
  }
  if (v.is<double>() || v.is<float>() || v.is<long>() || v.is<unsigned long>() ||
      v.is<long long>() || v.is<unsigned long long>() || v.is<int>()) {
    double n = v.as<double>();
    if (!isfinite(n) || n <= 0.0) return String(fallback);
    char buf[32];
    if (n >= 1e12)      snprintf(buf, sizeof(buf), "%.2f T", n / 1e12);
    else if (n >= 1e9)  snprintf(buf, sizeof(buf), "%.2f G", n / 1e9);
    else if (n >= 1e6)  snprintf(buf, sizeof(buf), "%.2f M", n / 1e6);
    else if (n >= 1e4)  snprintf(buf, sizeof(buf), "%.1f K", n / 1e3);
    else if (n >= 1.0)  snprintf(buf, sizeof(buf), "%.0f", n);
    else                snprintf(buf, sizeof(buf), "%.2f", n);
    return String(buf);
  }
  return String(fallback);
}

static float readJsonFloat(JsonVariant v, float fallback = 0.0f) {
  if (v.isNull() || v.is<JsonObject>() || v.is<JsonArray>()) return fallback;
  if (v.is<float>() || v.is<double>() || v.is<long>() || v.is<unsigned long>() ||
      v.is<long long>() || v.is<unsigned long long>() || v.is<int>()) {
    float f = v.as<float>();
    return isfinite(f) ? f : fallback;
  }
  if (v.is<const char *>()) {
    const char *s = v.as<const char *>();
    if (!s || s[0] == '\\0') return fallback;
    char *endp = nullptr;
    float f = strtof(s, &endp);
    if (endp != s && isfinite(f)) return f;
  }
  return fallback;
}

static String formatStratumEndpoint(const String &rawUrl, long port) {
  String url = rawUrl;
  url.trim();
  if (url.length() == 0 || url == "--") return String("--");
  if (port > 0) {
    int schemePos = url.indexOf("://");
    int searchFrom = (schemePos >= 0) ? (schemePos + 3) : 0;
    if (url.indexOf(':', searchFrom) < 0) {
      url += ":";
      url += String(port);
    }
  }
  return url;
}

bool fetchBitaxeFromHost(const char *host, MinerTelemetry &dst) {
  if (WiFi.status() != WL_CONNECTED) {
    dst.online = false;
    dst.lastError = "Wi-Fi offline";
    return false;
  }

  String url = "http://" + String(host) + "/api/system/info";
  Serial.printf("[BITAXE] GET %s\\n", url.c_str());
  Serial.flush();

  WiFiClient client;
  HTTPClient http;
  http.useHTTP10(true);
  http.setConnectTimeout(3000);
  http.setTimeout(3500);
  if (!http.begin(client, url)) {
    dst.online = false;
    dst.lastError = "OFFLINE";
    Serial.println("[BITAXE] http.begin() failed");
    return false;
  }

  int httpCode = http.GET();
  String payload;
  if (httpCode == HTTP_CODE_OK) {
    payload = http.getString();
  }
  http.end();

  // Some strict HTTP/1.1 servers (e.g. Warpaxe) reject HTTP/1.0 with 400; retry with HTTP/1.1
  if (httpCode == 400) {
    WiFiClient client11;
    HTTPClient http11;
    http11.useHTTP10(false);
    http11.setConnectTimeout(3000);
    http11.setTimeout(3500);
    if (http11.begin(client11, url)) {
      httpCode = http11.GET();
      if (httpCode == HTTP_CODE_OK) {
        payload = http11.getString();
      }
      http11.end();
    }
  }

  if (httpCode != HTTP_CODE_OK) {
    dst.online = false;
    dst.lastError = (httpCode <= 0) ? "OFFLINE" : ("HTTP " + String(httpCode));
    Serial.printf("[BITAXE] GET %s failed (code %d)\\n", url.c_str(), httpCode);
    return false;
  }

  if (payload.length() == 0) {
    dst.online = false;
    dst.lastError = "OFFLINE";
    Serial.println("[BITAXE] Empty HTTP response body");
    return false;
  }

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload);
  if (err) {
    dst.online = false;
    dst.lastError = "JSON parse err";
    Serial.printf("[BITAXE] JSON error: %s\\n", err.c_str());
    return false;
  }

  float fanPctF = readJsonFloat(doc["fanspeed"], -1.0f);
  if (fanPctF < 0.0f) fanPctF = readJsonFloat(doc["fanSpeed"], 0.0f);

  float vcoreF = readJsonFloat(doc["coreVoltageActual"], 0.0f);
  if (vcoreF <= 0.0f) vcoreF = readJsonFloat(doc["coreVoltage"], 0.0f);
  if (vcoreF > 0.0f && vcoreF < 10.0f) vcoreF *= 1000.0f;

  float freqF = readJsonFloat(doc["frequency"], 0.0f);
  if (freqF <= 0.0f) freqF = readJsonFloat(doc["asicFrequency"], 0.0f);

  bool usingFallback = false;
  JsonVariant fbFlag = doc["isUsingFallbackStratum"];
  if (!fbFlag.isNull()) {
    if (fbFlag.is<bool>()) usingFallback = fbFlag.as<bool>();
    else usingFallback = (readJsonFloat(fbFlag, 0.0f) >= 0.5f);
  }
  String stratumHost = usingFallback
    ? readJsonText(doc["fallbackStratumURL"], "")
    : readJsonText(doc["stratumURL"], "");
  long stratumPort = usingFallback
    ? (long)llround((double)readJsonFloat(doc["fallbackStratumPort"], 0.0f))
    : (long)llround((double)readJsonFloat(doc["stratumPort"], 0.0f));
  if (stratumHost.length() == 0) {
    stratumHost = readJsonText(doc["stratumURL"], "");
    stratumPort = (long)llround((double)readJsonFloat(doc["stratumPort"], 0.0f));
  }
  if (stratumHost.length() == 0) {
    stratumHost = readJsonText(doc["poolUrl"], "--");
  }

  String fwVer = readJsonText(doc["version"], "");
  if (fwVer.length() == 0) fwVer = readJsonText(doc["firmwareVersion"], "");
  if (fwVer.length() == 0) fwVer = readJsonText(doc["fwVersion"], "");
  if (fwVer.length() == 0) fwVer = readJsonText(doc["axeOSVersion"], "--");

  String pDiff = readPoolDiffText(doc["poolDifficulty"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["stratumDifficulty"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["stratumDiff"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["poolDiff"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["miningDifficulty"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["difficulty"], "--");
  if (pDiff == "--") pDiff = readPoolDiffText(doc["stratumSuggestedDifficulty"], "--");

  dst.online          = true;
  dst.hashRate        = readJsonFloat(doc["hashRate"], 0.0f);
  dst.asicTemp        = readJsonFloat(doc["temp"], 0.0f);
  dst.vrTemp          = readJsonFloat(doc["vrTemp"], 0.0f);
  dst.powerWatts      = readJsonFloat(doc["power"], 0.0f);
  dst.coreVoltageMv   = (int)lroundf(vcoreF);
  dst.frequencyMhz    = (int)lroundf(freqF);
  dst.fanPercent      = constrain((int)lroundf(fanPctF), 0, 100);
  dst.fanRpm          = (int)lroundf(readJsonFloat(doc["fanrpm"], 0.0f));
  dst.sharesAccepted  = (long)llround((double)readJsonFloat(doc["sharesAccepted"], 0.0f));
  dst.sharesRejected  = (long)llround((double)readJsonFloat(doc["sharesRejected"], 0.0f));
  dst.uptimeSeconds   = (uint32_t)max(0L, (long)llround((double)readJsonFloat(doc["uptimeSeconds"], 0.0f)));
  dst.bestDiff        = readJsonText(doc["bestDiff"], "--");
  dst.bestSessionDiff = readJsonText(doc["bestSessionDiff"], "--");
  dst.poolDifficulty  = pDiff;
  dst.stratumUrl      = formatStratumEndpoint(stratumHost, stratumPort);
  dst.firmwareVersion = fwVer.length() > 0 ? fwVer : String("--");
  dst.lastError       = "";

  Serial.printf("[BITAXE %s] %.1f GH/s | ASIC %.1fC | %dMHz @ %dmV | Fan %d%% | FW %s | Diff %s | Pool %s\\n",
                host, dst.hashRate, dst.asicTemp, dst.frequencyMhz, dst.coreVoltageMv,
                dst.fanPercent, dst.firmwareVersion.c_str(), dst.poolDifficulty.c_str(), dst.stratumUrl.c_str());
  return true;
}

static bool fetchNerdQaxeFromHost(const char *host, MinerTelemetry &dst, bool recordDebug = false);

bool fetchBitaxeInfo() {
  if (!isBitaxeActive()) return false;
  if (rtBitaxeType == "nerdqaxe") {
    return fetchNerdQaxeFromHost(rtBitaxeHost.c_str(), miner, false);
  }
  return fetchBitaxeFromHost(rtBitaxeHost.c_str(), miner);
}

// --- PSRAM-Backed HTTP & ArduinoJson Helpers (Handles Large /api/v2/dashboard Payloads) ---
struct SpiRamAllocator : ArduinoJson::Allocator {
  void* allocate(size_t size) override {
    void *p = ps_malloc(size);
    return p ? p : malloc(size);
  }
  void deallocate(void* pointer) override {
    free(pointer);
  }
  void* reallocate(void* ptr, size_t new_size) override {
    void *p = ps_realloc(ptr, new_size);
    return p ? p : realloc(ptr, new_size);
  }
};
static SpiRamAllocator psramJsonAlloc;

class PsramBufferPrint : public Stream {
public:
  char *buf = nullptr;
  size_t len = 0;
  size_t cap = 0;
  static const size_t MAX_CAP = 262144; // 256 KB max in 8MB OPI PSRAM

  PsramBufferPrint() = default;
  ~PsramBufferPrint() {
    if (buf) free(buf);
  }

  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }

  bool reserve(size_t want) {
    if (want > MAX_CAP) want = MAX_CAP;
    if (want <= cap) return true;
    size_t nextCap = cap ? cap : 4096;
    while (nextCap < want && nextCap < MAX_CAP) nextCap *= 2;
    if (nextCap > MAX_CAP) nextCap = MAX_CAP;
    char *p = (char *)ps_realloc(buf, nextCap + 1);
    if (!p) p = (char *)realloc(buf, nextCap + 1);
    if (!p) return false;
    buf = p;
    cap = nextCap;
    buf[len] = '\\0';
    return true;
  }

  size_t write(uint8_t c) override {
    if (len >= MAX_CAP) return 0;
    if (!reserve(len + 1)) return 0;
    buf[len++] = (char)c;
    buf[len] = '\\0';
    return 1;
  }

  size_t write(const uint8_t *data, size_t size) override {
    if (!data || size == 0 || len >= MAX_CAP) return 0;
    size_t avail = MAX_CAP - len;
    size_t take = (size < avail) ? size : avail;
    if (!reserve(len + take)) return 0;
    memcpy(buf + len, data, take);
    len += take;
    buf[len] = '\\0';
    return take;
  }
};

static bool keyMatchesNorm(const char *a, const char *b) {
  if (!a || !b) return false;
  while (*a && *b) {
    while (*a == '_' || *a == '-') a++;
    while (*b == '_' || *b == '-') b++;
    if (!*a || !*b) break;
    char ca = (*a >= 'A' && *a <= 'Z') ? (char)(*a + 32) : *a;
    char cb = (*b >= 'A' && *b <= 'Z') ? (char)(*b + 32) : *b;
    if (ca != cb) return false;
    a++;
    b++;
  }
  while (*a == '_' || *a == '-') a++;
  while (*b == '_' || *b == '-') b++;
  return (*a == '\\0' && *b == '\\0');
}

static bool isScalarVariant(JsonVariant v) {
  return !v.isNull() && !v.is<JsonObject>() && !v.is<JsonArray>();
}

static bool isSkippedHistoryKey(const char *k) {
  return keyMatchesNorm(k, "history")    || keyMatchesNorm(k, "timestamps") ||
         keyMatchesNorm(k, "samples")    || keyMatchesNorm(k, "series")     ||
         keyMatchesNorm(k, "chart")      || keyMatchesNorm(k, "graph")      ||
         keyMatchesNorm(k, "points")     || keyMatchesNorm(k, "records")    ||
         keyMatchesNorm(k, "statistics") || keyMatchesNorm(k, "timeseries");
}

static bool variantToFloat(JsonVariant v, float &out) {
  if (!isScalarVariant(v)) return false;
  if (v.is<float>() || v.is<double>() || v.is<long>() || v.is<unsigned long>() ||
      v.is<long long>() || v.is<unsigned long long>() || v.is<int>()) {
    float f = v.as<float>();
    if (isfinite(f)) { out = f; return true; }
    return false;
  }
  if (v.is<const char *>()) {
    const char *s = v.as<const char *>();
    if (!s || s[0] == '\\0') return false;
    char *endp = nullptr;
    float f = strtof(s, &endp);
    if (endp != s && isfinite(f)) { out = f; return true; }
  }
  return false;
}

static JsonVariant findScalarRecursive(JsonVariant node, const char *targetKey, int depth = 0) {
  if (depth > 5 || node.isNull() || !targetKey) return JsonVariant();
  if (node.is<JsonObject>()) {
    JsonObject obj = node.as<JsonObject>();
    for (JsonPair kv : obj) {
      const char *k = kv.key().c_str();
      if (keyMatchesNorm(k, targetKey) && isScalarVariant(kv.value())) {
        return kv.value();
      }
    }
    for (JsonPair kv : obj) {
      const char *k = kv.key().c_str();
      if (isSkippedHistoryKey(k)) continue;
      if (kv.value().is<JsonObject>()) {
        JsonVariant found = findScalarRecursive(kv.value(), targetKey, depth + 1);
        if (!found.isNull()) return found;
      }
    }
  }
  return JsonVariant();
}

static JsonVariant findObjectRecursive(JsonVariant node, const char *targetKey, int depth = 0) {
  if (depth > 4 || node.isNull() || !targetKey) return JsonVariant();
  if (node.is<JsonObject>()) {
    JsonObject obj = node.as<JsonObject>();
    for (JsonPair kv : obj) {
      const char *k = kv.key().c_str();
      if (keyMatchesNorm(k, targetKey) && (kv.value().is<JsonObject>() || kv.value().is<JsonArray>())) {
        return kv.value();
      }
    }
    for (JsonPair kv : obj) {
      const char *k = kv.key().c_str();
      if (isSkippedHistoryKey(k)) continue;
      if (kv.value().is<JsonObject>()) {
        JsonVariant found = findObjectRecursive(kv.value(), targetKey, depth + 1);
        if (!found.isNull()) return found;
      }
    }
  }
  return JsonVariant();
}

static bool pickFloatFromList(JsonVariant root, const char *const *keys, size_t count, float &out) {
  for (size_t i = 0; i < count; i++) {
    JsonVariant v = findScalarRecursive(root, keys[i]);
    if (!v.isNull() && variantToFloat(v, out)) return true;
  }
  return false;
}

static bool pickLongFromList(JsonVariant root, const char *const *keys, size_t count, long &out) {
  for (size_t i = 0; i < count; i++) {
    JsonVariant v = findScalarRecursive(root, keys[i]);
    float f = 0.0f;
    if (!v.isNull() && variantToFloat(v, f)) {
      out = (long)llround((double)f);
      return true;
    }
  }
  return false;
}

static String pickDiffFromList(JsonVariant root, const char *const *keys, size_t count) {
  for (size_t i = 0; i < count; i++) {
    JsonVariant v = findScalarRecursive(root, keys[i]);
    if (!v.isNull()) {
      String s = readJsonText(v, "--");
      if (s != "--") return s;
    }
  }
  return String("--");
}

static String pickPoolDiffFromList(JsonVariant root, const char *const *keys, size_t count) {
  for (size_t i = 0; i < count; i++) {
    JsonVariant v = findScalarRecursive(root, keys[i]);
    if (!v.isNull()) {
      String s = readPoolDiffText(v, "--");
      if (s != "--") return s;
    }
  }
  return String("--");
}

static String pickFirmwareVersionFromList(JsonVariant root, const char *const *keys, size_t count) {
  for (size_t i = 0; i < count; i++) {
    JsonVariant v = findScalarRecursive(root, keys[i]);
    if (!v.isNull() && v.is<const char*>()) {
      const char *raw = v.as<const char*>();
      if (raw && raw[0] != '\\0') {
        String s(raw);
        s.trim();
        if (s.length() > 0 && s != "null" && s != "--") return s;
      }
    }
  }
  return String("--");
}

static int httpGetToPsram(const char *url, PsramBufferPrint &outBuf, bool forceHttp10) {
  WiFiClient client;
  HTTPClient http;
  if (forceHttp10) http.useHTTP10(true);
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setConnectTimeout(3000);
  http.setTimeout(5000);
  if (!http.begin(client, url)) {
    return -100;
  }
  http.addHeader("Accept", "application/json");
  http.addHeader("Accept-Encoding", "identity");
  http.addHeader("Connection", "close");

  int code = http.GET();
  if (code == HTTP_CODE_OK) {
    http.writeToStream(&outBuf);
  }
  http.end();
  return code;
}

static bool parseNerdQaxeDocument(JsonVariant root, MinerTelemetry &dst, bool supplementOnly) {
  static const char *const HR_KEYS[] = {
    "hashRate", "hashrate", "hashRate1m", "hashRate_1m", "hashRate10m", "hashRate_10m",
    "currentHashrate", "totalHashrate", "hashrateGhs", "expectedHashrate"
  };
  static const char *const TEMP_KEYS[] = {
    "temp", "asicTemp", "chipTemp", "chipTempMax", "maxChipTemp", "temperature", "temp1", "temp2"
  };
  static const char *const VR_KEYS[] = {
    "vrTemp", "vrmTemp", "vrInternalTemp", "regulatorTemp", "vregTemp"
  };
  static const char *const PWR_KEYS[] = {
    "power", "powerWatts", "watts", "totalPower", "inputPower"
  };
  static const char *const VCORE_KEYS[] = {
    "coreVoltageActual", "coreVoltage", "vcoreActual", "vcore", "asicVoltage", "voltageMv"
  };
  static const char *const FREQ_KEYS[] = {
    "frequency", "asicFrequency", "coreFrequency", "clockMhz", "frequencyMhz", "freq"
  };
  static const char *const FANP_KEYS[] = {
    "fanspeed", "fanSpeed", "fanPercent", "fanDuty", "fan0Speed"
  };
  static const char *const FANR_KEYS[] = {
    "fanrpm", "fanRpm", "fan0Rpm", "rpm"
  };
  static const char *const ACC_KEYS[] = {
    "sharesAccepted", "acceptedShares", "accepted"
  };
  static const char *const REJ_KEYS[] = {
    "sharesRejected", "rejectedShares", "rejected"
  };
  static const char *const UP_KEYS[] = {
    "uptimeSeconds", "uptimeSec", "uptime"
  };
  static const char *const BDIFF_KEYS[] = {
    "bestDiff", "bestDifficulty", "bestShare", "allTimeBestDiff", "bestDiffStr"
  };
  static const char *const SDIFF_KEYS[] = {
    "bestSessionDiff", "sessionBestDiff", "bestSessionShare", "sessionDiff"
  };
  static const char *const PDIFF_KEYS[] = {
    "poolDifficulty", "stratumDifficulty", "stratumDiff", "poolDiff", "miningDifficulty", "difficulty", "stratumSuggestedDifficulty"
  };
  static const char *const STRATUM_KEYS[] = {
    "stratumURL", "stratumUrl", "poolUrl", "poolURL", "activeStratumUrl", "host"
  };
  static const char *const FB_STRATUM_KEYS[] = {
    "fallbackStratumURL", "fallbackStratumUrl"
  };
  static const char *const PORT_KEYS[] = {
    "stratumPort", "poolPort"
  };
  static const char *const FB_PORT_KEYS[] = {
    "fallbackStratumPort"
  };
  static const char *const FW_KEYS[] = {
    "firmwareVersion", "fwVersion", "axeOSVersion", "version", "swVersion", "osVersion", "releaseVersion"
  };

  float hr = 0.0f, temp = 0.0f, vr = 0.0f, pwr = 0.0f, vcoreF = 0.0f;
  long vcore = 0, freq = 0, fanP = 0, fanR = 0, acc = 0, rej = 0, up = 0;

  bool hasHr    = pickFloatFromList(root, HR_KEYS, sizeof(HR_KEYS) / sizeof(HR_KEYS[0]), hr);
  bool hasTemp  = pickFloatFromList(root, TEMP_KEYS, sizeof(TEMP_KEYS) / sizeof(TEMP_KEYS[0]), temp);
  bool hasVr    = pickFloatFromList(root, VR_KEYS, sizeof(VR_KEYS) / sizeof(VR_KEYS[0]), vr);
  bool hasPwr   = pickFloatFromList(root, PWR_KEYS, sizeof(PWR_KEYS) / sizeof(PWR_KEYS[0]), pwr);
  bool hasVcore = pickFloatFromList(root, VCORE_KEYS, sizeof(VCORE_KEYS) / sizeof(VCORE_KEYS[0]), vcoreF);
  if (hasVcore) {
    if (vcoreF > 0.0f && vcoreF < 10.0f) vcoreF *= 1000.0f;
    vcore = (long)llround((double)vcoreF);
  }
  bool hasFreq  = pickLongFromList(root, FREQ_KEYS, sizeof(FREQ_KEYS) / sizeof(FREQ_KEYS[0]), freq);
  bool hasFanP  = pickLongFromList(root, FANP_KEYS, sizeof(FANP_KEYS) / sizeof(FANP_KEYS[0]), fanP);
  bool hasFanR  = pickLongFromList(root, FANR_KEYS, sizeof(FANR_KEYS) / sizeof(FANR_KEYS[0]), fanR);
  bool hasAcc   = pickLongFromList(root, ACC_KEYS, sizeof(ACC_KEYS) / sizeof(ACC_KEYS[0]), acc);
  bool hasRej   = pickLongFromList(root, REJ_KEYS, sizeof(REJ_KEYS) / sizeof(REJ_KEYS[0]), rej);
  bool hasUp    = pickLongFromList(root, UP_KEYS, sizeof(UP_KEYS) / sizeof(UP_KEYS[0]), up);
  String bDiff  = pickDiffFromList(root, BDIFF_KEYS, sizeof(BDIFF_KEYS) / sizeof(BDIFF_KEYS[0]));
  String sDiff  = pickDiffFromList(root, SDIFF_KEYS, sizeof(SDIFF_KEYS) / sizeof(SDIFF_KEYS[0]));
  String pDiff  = pickPoolDiffFromList(root, PDIFF_KEYS, sizeof(PDIFF_KEYS) / sizeof(PDIFF_KEYS[0]));
  String fwVer  = pickFirmwareVersionFromList(root, FW_KEYS, sizeof(FW_KEYS) / sizeof(FW_KEYS[0]));

  // Stratum URL extraction (honors isUsingFallbackStratum and nested pool/stratum objects)
  bool usingFallback = false;
  JsonVariant fbFlag = findScalarRecursive(root, "isUsingFallbackStratum");
  if (!fbFlag.isNull()) {
    if (fbFlag.is<bool>()) usingFallback = fbFlag.as<bool>();
    else usingFallback = (readJsonFloat(fbFlag, 0.0f) >= 0.5f);
  }
  String rawStratum = usingFallback
    ? pickDiffFromList(root, FB_STRATUM_KEYS, sizeof(FB_STRATUM_KEYS) / sizeof(FB_STRATUM_KEYS[0]))
    : String("--");
  long stratumPort = 0;
  if (rawStratum != "--") {
    pickLongFromList(root, FB_PORT_KEYS, sizeof(FB_PORT_KEYS) / sizeof(FB_PORT_KEYS[0]), stratumPort);
  } else {
    rawStratum = pickDiffFromList(root, STRATUM_KEYS, sizeof(STRATUM_KEYS) / sizeof(STRATUM_KEYS[0]));
    pickLongFromList(root, PORT_KEYS, sizeof(PORT_KEYS) / sizeof(PORT_KEYS[0]), stratumPort);
  }
  if (rawStratum == "--") {
    JsonVariant poolObj = findObjectRecursive(root, "pool");
    if (poolObj.isNull()) poolObj = findObjectRecursive(root, "stratum");
    if (poolObj.is<JsonObject>()) {
      static const char *const SUB_URL[] = { "url", "host", "stratumUrl", "address" };
      static const char *const SUB_PORT[] = { "port", "stratumPort" };
      rawStratum = pickDiffFromList(poolObj, SUB_URL, sizeof(SUB_URL) / sizeof(SUB_URL[0]));
      if (stratumPort <= 0) {
        pickLongFromList(poolObj, SUB_PORT, sizeof(SUB_PORT) / sizeof(SUB_PORT[0]), stratumPort);
      }
    }
  }
  String stratumUrl = formatStratumEndpoint(rawStratum, stratumPort);

  // Object-wrapped fallback: e.g. "hashrate": {"current": 4820, "1m": 4810}
  if (!hasHr || hr <= 0.0f) {
    JsonVariant hrObj = findObjectRecursive(root, "hashrate");
    if (hrObj.is<JsonObject>()) {
      static const char *const SUB_HR[] = { "current", "total", "value", "1m", "avg1m", "instant", "ghs" };
      hasHr = pickFloatFromList(hrObj, SUB_HR, sizeof(SUB_HR) / sizeof(SUB_HR[0]), hr);
    }
  }

  // Per-chip array aggregation: e.g. "chips": [{"hashrate": 1200, "temp": 60}, ...]
  JsonVariant chipsArr = findObjectRecursive(root, "chips");
  if (chipsArr.isNull()) chipsArr = findObjectRecursive(root, "asics");
  if (chipsArr.is<JsonArray>()) {
    float sumHr = 0.0f;
    float maxChipT = 0.0f;
    for (JsonVariant chip : chipsArr.as<JsonArray>()) {
      float cHr = 0.0f, cT = 0.0f;
      if (pickFloatFromList(chip, HR_KEYS, sizeof(HR_KEYS) / sizeof(HR_KEYS[0]), cHr) && cHr > 0.0f) {
        sumHr += cHr;
      }
      if (pickFloatFromList(chip, TEMP_KEYS, sizeof(TEMP_KEYS) / sizeof(TEMP_KEYS[0]), cT) && cT > maxChipT) {
        maxChipT = cT;
      }
    }
    if ((!hasHr || hr <= 0.0f) && sumHr > 0.0f) { hr = sumHr; hasHr = true; }
    if ((!hasTemp || temp <= 0.0f) && maxChipT > 0.0f) { temp = maxChipT; hasTemp = true; }
  }

  // Object-wrapped power/temps/fans fallbacks
  if (!hasPwr || pwr <= 0.0f) {
    JsonVariant pObj = findObjectRecursive(root, "power");
    if (pObj.is<JsonObject>()) {
      static const char *const SUB_P[] = { "watts", "total", "value", "current", "power" };
      hasPwr = pickFloatFromList(pObj, SUB_P, sizeof(SUB_P) / sizeof(SUB_P[0]), pwr);
    }
  }
  if (!hasTemp || !hasVr) {
    JsonVariant tObj = findObjectRecursive(root, "temps");
    if (tObj.isNull()) tObj = findObjectRecursive(root, "temperatures");
    if (tObj.is<JsonObject>()) {
      static const char *const SUB_AT[] = { "asic", "chip", "max", "temp" };
      static const char *const SUB_VT[] = { "vr", "vrm", "regulator", "vrTemp" };
      if (!hasTemp) hasTemp = pickFloatFromList(tObj, SUB_AT, sizeof(SUB_AT) / sizeof(SUB_AT[0]), temp);
      if (!hasVr)   hasVr   = pickFloatFromList(tObj, SUB_VT, sizeof(SUB_VT) / sizeof(SUB_VT[0]), vr);
    }
  }
  if (!hasFanP || !hasFanR) {
    JsonVariant fObj = findObjectRecursive(root, "fans");
    if (fObj.isNull()) fObj = findObjectRecursive(root, "fan");
    JsonVariant fanItem = fObj;
    if (fObj.is<JsonArray>() && fObj.as<JsonArray>().size() > 0) {
      fanItem = fObj.as<JsonArray>()[0].as<JsonVariant>();
    }
    if (fanItem.is<JsonObject>()) {
      static const char *const SUB_FP[] = { "speed", "percent", "duty", "fanspeed" };
      static const char *const SUB_FR[] = { "rpm", "fanrpm" };
      if (!hasFanP) hasFanP = pickLongFromList(fanItem, SUB_FP, sizeof(SUB_FP) / sizeof(SUB_FP[0]), fanP);
      if (!hasFanR) hasFanR = pickLongFromList(fanItem, SUB_FR, sizeof(SUB_FR) / sizeof(SUB_FR[0]), fanR);
    }
  }

  // Normalize hashrate units into GH/s (handle H/s or MH/s if returned by v2 API)
  if (hasHr) {
    if (hr > 1e8f)      hr = hr / 1e9f;   // H/s -> GH/s
    else if (hr > 1e5f) hr = hr / 1e3f;   // MH/s -> GH/s
  }

  if (!supplementOnly && (!hasHr || hr <= 0.0f) && (!hasTemp || temp <= 0.0f) && (!hasPwr || pwr <= 0.0f)) {
    return false;
  }

  if (!supplementOnly) {
    dst.online          = true;
    dst.hashRate        = hasHr ? hr : 0.0f;
    dst.asicTemp        = hasTemp ? temp : 0.0f;
    dst.vrTemp          = hasVr ? vr : 0.0f;
    dst.powerWatts      = hasPwr ? pwr : 0.0f;
    dst.coreVoltageMv   = hasVcore ? (int)vcore : 0;
    dst.frequencyMhz    = hasFreq ? (int)freq : 0;
    dst.fanPercent      = hasFanP ? constrain((int)fanP, 0, 100) : 0;
    dst.fanRpm          = hasFanR ? (int)fanR : 0;
    dst.sharesAccepted  = hasAcc ? acc : 0L;
    dst.sharesRejected  = hasRej ? rej : 0L;
    dst.uptimeSeconds   = hasUp ? (uint32_t)max(0L, up) : 0UL;
    dst.bestDiff        = bDiff;
    dst.bestSessionDiff = sDiff;
    dst.poolDifficulty  = pDiff;
    dst.stratumUrl      = stratumUrl;
    dst.firmwareVersion = fwVer;
    dst.lastError       = "";
  } else {
    if (dst.hashRate <= 0.0f && hasHr)                dst.hashRate = hr;
    if (dst.asicTemp <= 0.0f && hasTemp)              dst.asicTemp = temp;
    if (dst.vrTemp <= 0.0f && hasVr)                  dst.vrTemp = vr;
    if (dst.powerWatts <= 0.0f && hasPwr)             dst.powerWatts = pwr;
    if (dst.coreVoltageMv <= 0 && hasVcore)           dst.coreVoltageMv = (int)vcore;
    if (dst.frequencyMhz <= 0 && hasFreq)             dst.frequencyMhz = (int)freq;
    if (dst.fanPercent <= 0 && hasFanP)               dst.fanPercent = constrain((int)fanP, 0, 100);
    if (dst.fanRpm <= 0 && hasFanR)                   dst.fanRpm = (int)fanR;
    if (dst.sharesAccepted <= 0 && hasAcc)            dst.sharesAccepted = acc;
    if (dst.sharesRejected <= 0 && hasRej)            dst.sharesRejected = rej;
    if (dst.uptimeSeconds == 0 && hasUp)              dst.uptimeSeconds = (uint32_t)max(0L, up);
    if (dst.bestDiff == "--" && bDiff != "--")        dst.bestDiff = bDiff;
    if (dst.bestSessionDiff == "--" && sDiff != "--") dst.bestSessionDiff = sDiff;
    if (dst.poolDifficulty == "--" && pDiff != "--")  dst.poolDifficulty = pDiff;
    if (dst.stratumUrl == "--" && stratumUrl != "--") dst.stratumUrl = stratumUrl;
    if (dst.firmwareVersion == "--" && fwVer != "--") dst.firmwareVersion = fwVer;
  }
  return true;
}

static bool fetchNerdQaxeUrlInto(const char *url, MinerTelemetry &dst, bool supplementOnly = false, bool recordDebug = false) {
  Serial.printf("[NERDQAXE] GET %s%s\\n", url, supplementOnly ? " (supplement)" : "");
  Serial.flush();

  PsramBufferPrint psBuf;
  int httpCode = httpGetToPsram(url, psBuf, false /* HTTP/1.1 first */);
  if (httpCode != 404 && (httpCode != HTTP_CODE_OK || psBuf.len == 0)) {
    PsramBufferPrint retryBuf;
    int retryCode = httpGetToPsram(url, retryBuf, true /* HTTP/1.0 fallback */);
    if (retryCode == HTTP_CODE_OK && retryBuf.len > 0) {
      httpCode = retryCode;
      if (psBuf.buf) free(psBuf.buf);
      psBuf.buf = retryBuf.buf;
      psBuf.len = retryBuf.len;
      psBuf.cap = retryBuf.cap;
      retryBuf.buf = nullptr;
      retryBuf.len = 0;
      retryBuf.cap = 0;
    } else if (httpCode <= 0 && retryCode != -100) {
      httpCode = retryCode;
    }
  }

  if (!supplementOnly && recordDebug) {
    nerdqaxeLastUrl = String(url);
    nerdqaxeLastHttpCode = httpCode;
    nerdqaxeLastBytes = psBuf.len;
    if (psBuf.buf && psBuf.len > 0) {
      size_t clip = min((size_t)220, psBuf.len);
      char prevBuf[225];
      memcpy(prevBuf, psBuf.buf, clip);
      prevBuf[clip] = '\\0';
      nerdqaxeRawPreview = String(prevBuf);
    } else {
      nerdqaxeRawPreview = "";
    }
  }

  if (httpCode != HTTP_CODE_OK) {
    if (!supplementOnly) {
      dst.online = false;
      dst.lastError = (httpCode <= 0) ? "OFFLINE" : ("HTTP " + String(httpCode));
    }
    Serial.printf("[NERDQAXE] GET %s failed (code %d)\\n", url, httpCode);
    return false;
  }

  if (!psBuf.buf || psBuf.len == 0) {
    if (!supplementOnly) {
      dst.online = false;
      dst.lastError = "OFFLINE";
    }
    Serial.println("[NERDQAXE] Empty HTTP body");
    return false;
  }

  // Skip leading whitespace/BOM and verify JSON start ('{' or '[')
  size_t off = 0;
  while (off < psBuf.len && ((unsigned char)psBuf.buf[off] <= 0x20 || (unsigned char)psBuf.buf[off] == 0xEF ||
                             (unsigned char)psBuf.buf[off] == 0xBB || (unsigned char)psBuf.buf[off] == 0xBF)) {
    off++;
  }
  if (off >= psBuf.len || (psBuf.buf[off] != '{' && psBuf.buf[off] != '[')) {
    if (!supplementOnly) {
      dst.online = false;
      dst.lastError = "Non-JSON reply";
    }
    Serial.printf("[NERDQAXE] Non-JSON reply (%u B)\\n", (unsigned)psBuf.len);
    return false;
  }

  JsonDocument doc(&psramJsonAlloc);
  DeserializationError err = deserializeJson(doc, psBuf.buf + off, psBuf.len - off);
  if (err) {
    if (!supplementOnly) {
      dst.online = false;
      dst.lastError = "JSON " + String(err.c_str());
    }
    Serial.printf("[NERDQAXE] JSON parse error (%u B): %s\\n", (unsigned)psBuf.len, err.c_str());
    return false;
  }

  JsonVariant root = doc.as<JsonVariant>();
  if (!parseNerdQaxeDocument(root, dst, supplementOnly)) {
    if (!supplementOnly) {
      dst.online = false;
      dst.lastError = "Schema mismatch";
    }
    Serial.printf("[NERDQAXE] Unrecognized JSON schema (%u B)\\n", (unsigned)psBuf.len);
    return false;
  }

  if (!supplementOnly) {
    Serial.printf("[NERDQAXE] OK (%u B) %.1f GH/s | ASIC %.1fC | VRM %.1fC | %.1fW | Best %s\\n",
                  (unsigned)psBuf.len, dst.hashRate, dst.asicTemp, dst.vrTemp,
                  dst.powerWatts, dst.bestDiff.c_str());
  }
  return true;
}

static bool fetchNerdQaxeFromHost(const char *host, MinerTelemetry &dst, bool recordDebug) {
  if (WiFi.status() != WL_CONNECTED) {
    dst.online = false;
    dst.lastError = "Wi-Fi offline";
    return false;
  }
  if (!host || !host[0]) {
    dst.online = false;
    dst.lastError = "OFFLINE";
    return false;
  }

  String primaryUrl   = "http://" + String(host) + "/api/v2/dashboard";
  String fallbackInfo = "http://" + String(host) + "/api/system/info";
  String fallbackDash = "http://" + String(host) + "/api/system/statistics/dashboard";

  // If this device previously responded on /api/system/info (e.g. Warpaxe 0.1.50 / AxeOS),
  // query /api/system/info directly without hitting /api/v2/dashboard (avoids 404/400 spam).
  if (dst.preferSystemInfo) {
    if (fetchNerdQaxeUrlInto(fallbackInfo.c_str(), dst, false, recordDebug)) {
      return true;
    }
    dst.preferSystemInfo = false;
  }

  bool ok = fetchNerdQaxeUrlInto(primaryUrl.c_str(), dst, false, recordDebug);
  if (ok) {
    // If /api/v2/dashboard omits optional fields like bestDiff/sessionBest/voltage/frequency/uptime/fan/stratumUrl/firmwareVersion, supplement from /api/system/info
    if (dst.bestDiff == "--" || dst.bestSessionDiff == "--" ||
        dst.poolDifficulty == "--" ||
        dst.coreVoltageMv <= 0 || dst.frequencyMhz <= 0 ||
        dst.uptimeSeconds == 0 || dst.fanRpm == 0 ||
        dst.stratumUrl == "--" || dst.firmwareVersion == "--") {
      fetchNerdQaxeUrlInto(fallbackInfo.c_str(), dst, true, false);
    }
    return true;
  }

  // Fallback 1: standard AxeOS / Warpaxe / NerdOS /api/system/info
  if (fetchNerdQaxeUrlInto(fallbackInfo.c_str(), dst, false, recordDebug)) {
    dst.preferSystemInfo = true;
    return true;
  }

  // Fallback 2: /api/system/statistics/dashboard
  if (fetchNerdQaxeUrlInto(fallbackDash.c_str(), dst, false, recordDebug)) {
    return true;
  }

  return false;
}

bool fetchNerdQaxeInfo() {
  if (!isNerdqaxeActive()) return false;
  if (rtNerdqaxeType == "bitaxe") {
    return fetchBitaxeFromHost(rtNerdqaxeHost.c_str(), nerdqaxe);
  }
  return fetchNerdQaxeFromHost(rtNerdqaxeHost.c_str(), nerdqaxe, true);
}

void recordFleetHistorySample() {
  bool bOn = isBitaxeActive() && miner.online;
  bool nOn = isNerdqaxeActive() && nerdqaxe.online;
  float totalHr  = (bOn ? miner.hashRate : 0.0f) + (nOn ? nerdqaxe.hashRate : 0.0f);
  float totalPwr = (bOn ? miner.powerWatts : 0.0f) + (nOn ? nerdqaxe.powerWatts : 0.0f);
  float maxAsic  = max(bOn ? miner.asicTemp : 0.0f, nOn ? nerdqaxe.asicTemp : 0.0f);
  float maxVr    = max(bOn ? miner.vrTemp : 0.0f, nOn ? nerdqaxe.vrTemp : 0.0f);
  bool anyOnline = bOn || nOn;

  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    if (extraDevices[i].data.online) {
      anyOnline = true;
      totalHr  += extraDevices[i].data.hashRate;
      totalPwr += extraDevices[i].data.powerWatts;
      if (extraDevices[i].data.asicTemp > maxAsic) maxAsic = extraDevices[i].data.asicTemp;
      if (extraDevices[i].data.vrTemp > maxVr)     maxVr   = extraDevices[i].data.vrTemp;
    }
  }

  telemetryHistory[historyHead].totalHashRate    = totalHr;
  telemetryHistory[historyHead].bitaxeHashRate   = bOn ? miner.hashRate : 0.0f;
  telemetryHistory[historyHead].nerdqaxeHashRate = nOn ? nerdqaxe.hashRate : 0.0f;
  telemetryHistory[historyHead].maxAsicTemp      = maxAsic;
  telemetryHistory[historyHead].maxVrTemp        = maxVr;
  telemetryHistory[historyHead].totalPowerWatts  = totalPwr;
  telemetryHistory[historyHead].online           = anyOnline;
  historyHead = (historyHead + 1) % MAX_HISTORY_SAMPLES;
  if (historyCount < MAX_HISTORY_SAMPLES) historyCount++;
}

void pollAllMiners() {
  if (isBitaxeActive()) {
    fetchBitaxeInfo();
  }
  if (isNerdqaxeActive()) {
    fetchNerdQaxeInfo();
  }
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    if (extraDevices[i].type == "nerdqaxe") {
      fetchNerdQaxeFromHost(extraDevices[i].host.c_str(), extraDevices[i].data, false);
    } else {
      fetchBitaxeFromHost(extraDevices[i].host.c_str(), extraDevices[i].data);
    }
  }
  recordFleetHistorySample();
}

static int getEnabledMinerCount() {
  int cnt = (isBitaxeActive() ? 1 : 0) + (isNerdqaxeActive() ? 1 : 0);
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (extraDevices[i].used && extraDevices[i].enabled) cnt++;
  }
  return cnt;
}

// Staggered non-blocking-friendly poll: fetches ONE miner per tick so touch & web server stay ultra-responsive
static void pollNextMinerStep() {
  if (getEnabledMinerCount() == 0) {
    nextPollSlot = 0;
    return;
  }
  int slot = nextPollSlot;
  int totalSlots = 2 + MAX_EXTRA_DEVICES;
  for (int tries = 0; tries < totalSlots; tries++) {
    int cur = (slot + tries) % totalSlots;
    if (cur == 0) {
      if (!isBitaxeActive()) continue;
      fetchBitaxeInfo();
      bool anyLater = isNerdqaxeActive();
      if (!anyLater) {
        for (int k = 0; k < MAX_EXTRA_DEVICES; k++) {
          if (extraDevices[k].used && extraDevices[k].enabled) { anyLater = true; break; }
        }
      }
      if (!anyLater) {
        recordFleetHistorySample();
        nextPollSlot = 0;
      } else {
        nextPollSlot = 1;
      }
      return;
    }
    if (cur == 1) {
      if (!isNerdqaxeActive()) continue;
      fetchNerdQaxeInfo();
      nextPollSlot = 2;
      bool anyExtra = false;
      for (int k = 0; k < MAX_EXTRA_DEVICES; k++) {
        if (extraDevices[k].used && extraDevices[k].enabled) { anyExtra = true; break; }
      }
      if (!anyExtra) {
        recordFleetHistorySample();
        nextPollSlot = 0;
      }
      return;
    }
    int exIdx = cur - 2;
    if (exIdx >= 0 && exIdx < MAX_EXTRA_DEVICES && extraDevices[exIdx].used && extraDevices[exIdx].enabled) {
      if (extraDevices[exIdx].type == "nerdqaxe") {
        fetchNerdQaxeFromHost(extraDevices[exIdx].host.c_str(), extraDevices[exIdx].data, false);
      } else {
        fetchBitaxeFromHost(extraDevices[exIdx].host.c_str(), extraDevices[exIdx].data);
      }
      bool moreExtra = false;
      for (int k = exIdx + 1; k < MAX_EXTRA_DEVICES; k++) {
        if (extraDevices[k].used && extraDevices[k].enabled) { moreExtra = true; break; }
      }
      if (!moreExtra) {
        recordFleetHistorySample();
        nextPollSlot = 0;
      } else {
        nextPollSlot = cur + 1;
      }
      return;
    }
  }
  recordFleetHistorySample();
  nextPollSlot = 0;
}

static bool sendRestartToHost(const char *host, const char *label, MinerTelemetry &m, bool displayToast = true) {
  if (WiFi.status() != WL_CONNECTED) {
    if (displayToast) showToast("Cannot restart: Wi-Fi offline");
    return false;
  }
  if (!host || !host[0]) return false;

  String url = "http://" + String(host) + "/api/system/restart";
  Serial.printf("[RESTART] Sending POST %s (%s)\\n", url.c_str(), label);
  Serial.flush();

  WiFiClient client;
  HTTPClient http;
  http.useHTTP10(true);
  http.setConnectTimeout(3000);
  http.setTimeout(4000);
  if (!http.begin(client, url)) {
    if (displayToast) showToast("Restart HTTP init error", 4500);
    return false;
  }
  http.addHeader("Content-Type", "application/json");

  int httpCode = http.POST("{}");
  http.end();

  if (httpCode >= 200 && httpCode < 300) {
    Serial.printf("[RESTART] %s accepted (HTTP %d)\\n", label, httpCode);
    if (displayToast) showToast("Restart sent to " + String(label) + " (HTTP " + String(httpCode) + ")", 5000);
    m.online = false;
    m.lastError = "Rebooting...";
    return true;
  } else {
    Serial.printf("[RESTART] %s failed (HTTP %d)\\n", label, httpCode);
    if (displayToast) showToast(String(label) + " restart err: HTTP " + String(httpCode), 4500);
    return false;
  }
}

bool sendMinerRestart(RestartTarget target) {
  if (target == RESTART_NERDQAXE) {
    if (!isNerdqaxeActive()) return false;
    return sendRestartToHost(rtNerdqaxeHost.c_str(), rtNerdqaxeLabel.c_str(), nerdqaxe, true);
  }
  if (!isBitaxeActive()) return false;
  return sendRestartToHost(rtBitaxeHost.c_str(), rtBitaxeLabel.c_str(), miner, true);
}

static int restartAllMiners(int &totalCount) {
  totalCount = 0;
  int okCount = 0;

  if (isBitaxeActive()) {
    totalCount++;
    if (sendRestartToHost(rtBitaxeHost.c_str(), rtBitaxeLabel.c_str(), miner, false)) okCount++;
  }

  if (isNerdqaxeActive()) {
    totalCount++;
    if (sendRestartToHost(rtNerdqaxeHost.c_str(), rtNerdqaxeLabel.c_str(), nerdqaxe, false)) okCount++;
  }

  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    totalCount++;
    if (sendRestartToHost(extraDevices[i].host.c_str(), extraDevices[i].name.c_str(), extraDevices[i].data, false)) {
      okCount++;
    }
  }

  showToast("Restart sent: " + String(okCount) + "/" + String(totalCount) + " devices", 5000);
  return okCount;
}

// --- 480x480 Screen Rendering (Stack-Safe, Zero gfx->printf) ---
static void formatHashrateBuf(float ghs, bool isOnline, char *buf, size_t len) {
  if (!isOnline) {
    snprintf(buf, len, "-- GH/s");
  } else if (ghs >= 1000.0f) {
    snprintf(buf, len, "%.2f TH/s", ghs / 1000.0f);
  } else {
    snprintf(buf, len, "%.1f GH/s", ghs);
  }
}

void drawHeader() {
  if (!gfxReady || !gfx) return;
  gfx->fillRect(0, 0, 480, 54, C_SURFACE);
  gfx->drawFastHLine(0, 54, 480, C_BORDER);

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(16, 10);
  String hdrTitle;
  if (currentScreen == SCREEN_NERDQAXE) {
    hdrTitle = rtNerdqaxeLabel;
  } else if (currentScreen == SCREEN_BITAXE) {
    hdrTitle = rtBitaxeLabel;
  } else {
    hdrTitle = rtDashboardTitle;
  }
  if (hdrTitle.length() > 25) hdrTitle = hdrTitle.substring(0, 24) + ".";
  gfx->print(hdrTitle.c_str());

  bool wifiOk = (WiFi.status() == WL_CONNECTED);
  String ipStr = wifiOk ? WiFi.localIP().toString() : String("Connecting...");
  char lineBuf[96];
  if (currentScreen == SCREEN_COMBINED) {
    snprintf(lineBuf, sizeof(lineBuf), "Web: http://%s/ | v%s", ipStr.c_str(), FIRMWARE_VERSION);
  } else {
    snprintf(lineBuf, sizeof(lineBuf), "Web: http://%s/", ipStr.c_str());
  }

  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(16, 34);
  gfx->print(lineBuf);

  // Wi-Fi RSSI / Link Status (Top Right)
  gfx->setTextSize(1);
  gfx->setTextColor(wifiOk ? C_GREEN : C_AMBER);
  gfx->setCursor(326, 12);
  if (wifiOk) {
    snprintf(lineBuf, sizeof(lineBuf), "WIFI: %s", rtWifiSsid.c_str());
    gfx->print(lineBuf);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(326, 30);
    snprintf(lineBuf, sizeof(lineBuf), "RSSI %d dBm", (int)WiFi.RSSI());
    gfx->print(lineBuf);
  } else {
    gfx->print("WIFI: OFFLINE");
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(326, 30);
    snprintf(lineBuf, sizeof(lineBuf), "Target %s", rtWifiSsid.c_str());
    gfx->print(lineBuf);
  }
}

void drawTabButton(const Rect &r, const char *label, bool active) {
  if (!gfxReady || !gfx || !label) return;
  uint16_t fill   = active ? C_AMBER : C_SURFACE;
  uint16_t border = active ? C_AMBER : C_BORDER;
  uint16_t txt    = active ? C_BG : C_MUTED;
  gfx->fillRoundRect(r.x, r.y, r.w, r.h, 6, fill);
  gfx->drawRoundRect(r.x, r.y, r.w, r.h, 6, border);
  gfx->setTextSize(1);
  gfx->setTextColor(txt);
  int16_t tw = (int16_t)strlen(label) * 6;
  gfx->setCursor(r.x + (r.w - tw) / 2, r.y + (r.h - 8) / 2);
  gfx->print(label);
}

void drawFleetTabBar(ScreenMode activeTab) {
  String tab1 = (rtBitaxeHost.length() > 0 && rtBitaxeLabel.length() > 0) ? rtBitaxeLabel : String("Slot 1");
  String tab2 = (rtNerdqaxeHost.length() > 0 && rtNerdqaxeLabel.length() > 0) ? rtNerdqaxeLabel : String("Slot 2");
  if (tab1.length() > 14) tab1 = tab1.substring(0, 14);
  if (tab2.length() > 14) tab2 = tab2.substring(0, 14);
  drawTabButton(BTN_TAB_COMBINED, "Combined",    activeTab == SCREEN_COMBINED);
  drawTabButton(BTN_TAB_BITAXE,   tab1.c_str(),  activeTab == SCREEN_BITAXE);
  drawTabButton(BTN_TAB_NERDQAXE, tab2.c_str(),  activeTab == SCREEN_NERDQAXE);
}

void drawMetricTile(int16_t x, int16_t y, int16_t w, int16_t h,
                    const char *label, const char *val, const char *sub, uint16_t valColor) {
  if (!gfxReady || !gfx) return;
  gfx->fillRoundRect(x, y, w, h, 8, C_SURFACE);
  gfx->drawRoundRect(x, y, w, h, 8, C_BORDER);

  if (label) {
    gfx->setTextSize(1);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(x + 12, y + 10);
    gfx->print(label);
  }

  if (val) {
    gfx->setTextSize(2);
    gfx->setTextColor(valColor);
    gfx->setCursor(x + 12, y + 28);
    gfx->print(val);
  }

  if (sub && sub[0] != '\\0') {
    gfx->setTextSize(1);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(x + 12, y + h - 16);
    gfx->print(sub);
  }
}

static float calcRejectedPercent(long accepted, long rejected) {
  long total = accepted + rejected;
  if (total <= 0 || rejected <= 0) return 0.0f;
  return (100.0f * (float)rejected) / (float)total;
}

void drawDeviceSummaryCard(const Rect &r, const char *name, const char *host, const MinerTelemetry &m) {
  if (!gfxReady || !gfx) return;
  gfx->fillRoundRect(r.x, r.y, r.w, r.h, 8, C_SURFACE);
  gfx->drawRoundRect(r.x, r.y, r.w, r.h, 8, m.online ? C_BORDER : C_RED);

  gfx->setTextSize(1);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(r.x + 12, r.y + 8);
  gfx->print(name);

  gfx->setTextColor(m.online ? C_GREEN : C_RED);
  gfx->setCursor(r.x + r.w - (m.online ? 34 : 50), r.y + 8);
  gfx->print(m.online ? "LIVE" : "OFFLINE");

  char buf[64];
  formatHashrateBuf(m.hashRate, m.online, buf, sizeof(buf));
  gfx->setTextSize(2);
  gfx->setTextColor(C_AMBER);
  gfx->setCursor(r.x + 12, r.y + 23);
  gfx->print(buf);

  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  if (m.online) {
    float rejPct = calcRejectedPercent(m.sharesAccepted, m.sharesRejected);
    snprintf(buf, sizeof(buf), "ASIC %.1fC | VRM %.1fC", m.asicTemp, m.vrTemp);
    gfx->setCursor(r.x + 12, r.y + 44);
    gfx->print(buf);

    snprintf(buf, sizeof(buf), "%.1fW | Fan %d%% | Rej %.2f%%", m.powerWatts, m.fanPercent, rejPct);
    gfx->setCursor(r.x + 12, r.y + 57);
    gfx->print(buf);

    snprintf(buf, sizeof(buf), "%d MHz | %d mV", m.frequencyMhz, m.coreVoltageMv);
    gfx->setTextColor(C_TEXT);
    gfx->setCursor(r.x + 12, r.y + 70);
    gfx->print(buf);

    snprintf(buf, sizeof(buf), "All: %s | Ses: %s", m.bestDiff.c_str(), m.bestSessionDiff.c_str());
    gfx->setTextColor(C_AMBER);
    gfx->setCursor(r.x + 12, r.y + 83);
    gfx->print(buf);

    snprintf(buf, sizeof(buf), "Pool Diff: %s", m.poolDifficulty.c_str());
    gfx->setTextColor(C_BLUE);
    gfx->setCursor(r.x + 12, r.y + 96);
    gfx->print(buf);

    String poolShort = m.stratumUrl;
    if (poolShort.length() > 26) poolShort = poolShort.substring(0, 25) + "~";
    snprintf(buf, sizeof(buf), "Pool: %s", poolShort.c_str());
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(r.x + 12, r.y + 109);
    gfx->print(buf);
  } else {
    const char *offLabel =
      (m.lastError == "Rebooting..." || m.lastError == "Wi-Fi offline")
        ? m.lastError.c_str()
        : "OFFLINE";
    gfx->setTextColor(C_RED);
    gfx->setCursor(r.x + 12, r.y + 62);
    gfx->print(offLabel);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(r.x + 12, r.y + 82);
    gfx->print(host);
  }

  gfx->setTextColor(C_BLUE);
  gfx->setCursor(r.x + 12, r.y + r.h - 16);
  gfx->print("Tap for details >");
}

static void drawEmptySlotCard(const Rect &r, const char *slotTitle) {
  if (!gfxReady || !gfx) return;
  gfx->fillRoundRect(r.x, r.y, r.w, r.h, 8, C_SURFACE);
  gfx->drawRoundRect(r.x, r.y, r.w, r.h, 8, C_BORDER);
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(r.x + 12, r.y + 10);
  gfx->print(slotTitle);
  gfx->setTextSize(2);
  gfx->setTextColor(C_BORDER);
  gfx->setCursor(r.x + 12, r.y + 42);
  gfx->print("NO DEVICE");
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(r.x + 12, r.y + 76);
  gfx->print("Add a miner on /setup");
}

void drawCombinedScreen() {
  if (!gfxReady || !gfx) return;
  gfx->fillScreen(C_BG);
  drawHeader();
  drawFleetTabBar(SCREEN_COMBINED);

  bool bAct = isBitaxeActive();
  bool nAct = isNerdqaxeActive();
  bool bOn  = bAct && miner.online;
  bool nOn  = nAct && nerdqaxe.online;
  int totalDevices = (bAct ? 1 : 0) + (nAct ? 1 : 0);
  int onlineCount = (bOn ? 1 : 0) + (nOn ? 1 : 0);
  float totalHr = (bOn ? miner.hashRate : 0.0f) + (nOn ? nerdqaxe.hashRate : 0.0f);
  float totalPwr = (bOn ? miner.powerWatts : 0.0f) + (nOn ? nerdqaxe.powerWatts : 0.0f);
  float maxAsic = max(bOn ? miner.asicTemp : 0.0f, nOn ? nerdqaxe.asicTemp : 0.0f);
  float maxVr   = max(bOn ? miner.vrTemp : 0.0f, nOn ? nerdqaxe.vrTemp : 0.0f);
  long totalAcc = (bAct ? miner.sharesAccepted : 0L) + (nAct ? nerdqaxe.sharesAccepted : 0L);
  long totalRej = (bAct ? miner.sharesRejected : 0L) + (nAct ? nerdqaxe.sharesRejected : 0L);
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    totalDevices++;
    if (extraDevices[i].data.online) {
      onlineCount++;
      totalHr  += extraDevices[i].data.hashRate;
      totalPwr += extraDevices[i].data.powerWatts;
      if (extraDevices[i].data.asicTemp > maxAsic) maxAsic = extraDevices[i].data.asicTemp;
      if (extraDevices[i].data.vrTemp > maxVr)     maxVr   = extraDevices[i].data.vrTemp;
    }
    totalAcc += extraDevices[i].data.sharesAccepted;
    totalRej += extraDevices[i].data.sharesRejected;
  }
  float combEff = (totalHr > 1.0f) ? (totalPwr / (totalHr / 1000.0f)) : 0.0f;

  // Combined Hero Block (y=96..190)
  gfx->fillRoundRect(16, 96, 448, 94, 10, C_SURFACE);
  gfx->drawRoundRect(16, 96, 448, 94, 10, C_BORDER);

  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(30, 107);
  gfx->print("COMBINED FLEET HASHRATE");

  char statusBuf[32];
  if (totalDevices == 0) {
    snprintf(statusBuf, sizeof(statusBuf), "0 DEVICES");
    gfx->setCursor(392, 107);
    gfx->setTextColor(C_AMBER);
  } else {
    snprintf(statusBuf, sizeof(statusBuf), "%d/%d ONLINE", onlineCount, totalDevices);
    gfx->setCursor(378, 107);
    gfx->setTextColor(onlineCount == totalDevices ? C_GREEN : (onlineCount > 0 ? C_AMBER : C_RED));
  }
  gfx->print(statusBuf);

  char valBuf[36];
  char subBuf[64];
  formatHashrateBuf(totalHr, onlineCount > 0, valBuf, sizeof(valBuf));
  gfx->setTextSize(4);
  gfx->setTextColor(C_AMBER);
  gfx->setCursor(30, 126);
  gfx->print(valBuf);

  char infoBuf[128];
  if (totalDevices == 0) {
    String ipTxt = (WiFi.status() == WL_CONNECTED) ? WiFi.localIP().toString() : rtSetupApIp;
    snprintf(infoBuf, sizeof(infoBuf), "No devices connected - add miners at http://%s/setup", ipTxt.c_str());
  } else if (onlineCount > 0) {
    float fleetRejPct = calcRejectedPercent(totalAcc, totalRej);
    snprintf(infoBuf, sizeof(infoBuf), "Eff: %.1f J/TH | %.1fW | Sh: %ld/%ld (%.2f%% rej)",
             combEff, totalPwr, totalAcc, totalRej, fleetRejPct);
  } else {
    snprintf(infoBuf, sizeof(infoBuf), "Polling %s%s%s...",
             bAct ? rtBitaxeHost.c_str() : "",
             (bAct && nAct) ? " and " : "",
             nAct ? rtNerdqaxeHost.c_str() : "");
  }
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(30, 170);
  gfx->print(infoBuf);

  // Side-by-Side Tappable Device Cards (y=198..356)
  if (bAct) {
    drawDeviceSummaryCard(CARD_BITAXE_TAP, rtBitaxeLabel.c_str(), rtBitaxeHost.c_str(), miner);
  } else {
    drawEmptySlotCard(CARD_BITAXE_TAP, "SLOT 1");
  }
  if (nAct) {
    drawDeviceSummaryCard(CARD_NERDQAXE_TAP, rtNerdqaxeLabel.c_str(), rtNerdqaxeHost.c_str(), nerdqaxe);
  } else {
    drawEmptySlotCard(CARD_NERDQAXE_TAP, "SLOT 2");
  }

  // Bottom Fleet Summary Tiles (y=364..448 — no Scan Wi-Fi / Restart buttons on main dashboard)
  if (onlineCount > 0) {
    snprintf(valBuf, sizeof(valBuf), "%.1f W", totalPwr);
    snprintf(subBuf, sizeof(subBuf), "Fleet Eff: %.1f J/TH", combEff);
  } else {
    snprintf(valBuf, sizeof(valBuf), "-- W");
    snprintf(subBuf, sizeof(subBuf), "Power telemetry");
  }
  drawMetricTile(16, 364, 218, 84, "COMBINED POWER", valBuf, subBuf, C_TEXT);

  uint16_t peakCol = (maxAsic >= 70.0f) ? C_RED : (maxAsic >= 62.0f ? C_AMBER : C_TEXT);
  if (onlineCount > 0) {
    snprintf(valBuf, sizeof(valBuf), "%.1f C", maxAsic);
    snprintf(subBuf, sizeof(subBuf), "Peak VRM: %.1f C", maxVr);
  } else {
    snprintf(valBuf, sizeof(valBuf), "-- C");
    snprintf(subBuf, sizeof(subBuf), "Thermal waiting");
  }
  drawMetricTile(246, 364, 218, 84, "PEAK FLEET TEMP", valBuf, subBuf, peakCol);

  // Bottom Footer Bar: Toast (left) + Firmware Version (right, always visible on Combined page)
  gfx->fillRect(16, 456, 448, 16, C_BG);
  gfx->setTextSize(1);
  if (toastMessage.length() > 0 && millis() < toastExpiresAt) {
    gfx->setTextColor(C_AMBER);
    gfx->setCursor(16, 458);
    gfx->print(toastMessage.c_str());
  } else {
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(16, 458);
    gfx->print("Tap a miner card for details & controls");
  }
  char verBuf[24];
  snprintf(verBuf, sizeof(verBuf), "v%s", FIRMWARE_VERSION);
  int16_t verW = (int16_t)strlen(verBuf) * 6;
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(464 - verW, 458);
  gfx->print(verBuf);
}

void drawSingleMinerScreen(ScreenMode tabMode, const char *label, const char *infoUrl, const MinerTelemetry &m) {
  if (!gfxReady || !gfx) return;
  gfx->fillScreen(C_BG);
  drawHeader();
  drawFleetTabBar(tabMode);

  // Primary Hashrate Hero Block (y=98..188)
  gfx->fillRoundRect(16, 98, 448, 90, 10, C_SURFACE);
  gfx->drawRoundRect(16, 98, 448, 90, 10, C_BORDER);

  char titleBuf[64];
  String fwShort = m.online ? m.firmwareVersion : String("--");
  if (fwShort.length() > 22) fwShort = fwShort.substring(0, 21) + "~";
  snprintf(titleBuf, sizeof(titleBuf), "%s | FW %s", label, fwShort.c_str());
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(30, 106);
  gfx->print(titleBuf);

  const char *statusTxt = m.online
    ? "ONLINE"
    : ((m.lastError == "Rebooting..." || m.lastError == "Wi-Fi offline")
         ? m.lastError.c_str()
         : "OFFLINE");
  gfx->setCursor(356, 106);
  gfx->setTextColor(m.online ? C_GREEN : C_RED);
  gfx->print(statusTxt);

  char valBuf[36];
  char subBuf[56];
  formatHashrateBuf(m.hashRate, m.online, valBuf, sizeof(valBuf));
  gfx->setTextSize(4);
  gfx->setTextColor(C_AMBER);
  gfx->setCursor(30, 120);
  gfx->print(valBuf);

  float eff = (m.hashRate > 1.0f) ? (m.powerWatts / (m.hashRate / 1000.0f)) : 0.0f;
  char infoBuf[128];
  if (m.online) {
    String upStr = formatUptime(m.uptimeSeconds);
    float rejPct = calcRejectedPercent(m.sharesAccepted, m.sharesRejected);
    snprintf(infoBuf, sizeof(infoBuf),
             "Eff: %.1f J/TH | Sh: %ld/%ld (%.2f%% rej) | Up: %s",
             eff, m.sharesAccepted, m.sharesRejected, rejPct, upStr.c_str());
  } else {
    snprintf(infoBuf, sizeof(infoBuf), "Waiting for %s", infoUrl);
  }
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(30, 158);
  gfx->print(infoBuf);

  String poolLine = m.online ? m.stratumUrl : String("--");
  String pDiffStr = m.online ? m.poolDifficulty : String("--");
  if (poolLine.length() > 40) poolLine = poolLine.substring(0, 39) + "~";
  snprintf(infoBuf, sizeof(infoBuf), "Stratum: %s | Diff: %s", poolLine.c_str(), pDiffStr.c_str());
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(30, 173);
  gfx->print(infoBuf);

  // 2x2 Telemetry Grid (y=194..282 and y=290..378)
  uint16_t tempCol = (m.asicTemp >= 70.0f) ? C_RED : (m.asicTemp >= 62.0f ? C_AMBER : C_TEXT);
  if (m.online) {
    snprintf(valBuf, sizeof(valBuf), "%.1f C", m.asicTemp);
    snprintf(subBuf, sizeof(subBuf), "VRM: %.1f C", m.vrTemp);
  } else {
    snprintf(valBuf, sizeof(valBuf), "--");
    snprintf(subBuf, sizeof(subBuf), "Sensor waiting");
  }
  drawMetricTile(16, 194, 218, 88, "ASIC / VRM TEMP", valBuf, subBuf, tempCol);

  if (m.online) {
    snprintf(valBuf, sizeof(valBuf), "%.1f W", m.powerWatts);
    snprintf(subBuf, sizeof(subBuf), "%d MHz | %d mV", m.frequencyMhz, m.coreVoltageMv);
  } else {
    snprintf(valBuf, sizeof(valBuf), "--");
    snprintf(subBuf, sizeof(subBuf), "Freq / Voltage waiting");
  }
  drawMetricTile(246, 194, 218, 88, "POWER / FREQ / V", valBuf, subBuf, C_TEXT);

  if (m.online) {
    snprintf(valBuf, sizeof(valBuf), "%s", m.bestDiff.c_str());
    snprintf(subBuf, sizeof(subBuf), "Ses: %s | Diff: %s", m.bestSessionDiff.c_str(), m.poolDifficulty.c_str());
  } else {
    snprintf(valBuf, sizeof(valBuf), "--");
    snprintf(subBuf, sizeof(subBuf), "No session");
  }
  drawMetricTile(16, 290, 218, 88, "BEST / POOL DIFF", valBuf, subBuf, C_AMBER);

  if (m.online) {
    snprintf(valBuf, sizeof(valBuf), "%d %%", m.fanPercent);
    snprintf(subBuf, sizeof(subBuf), "%d RPM", m.fanRpm);
  } else {
    snprintf(valBuf, sizeof(valBuf), "--");
    snprintf(subBuf, sizeof(subBuf), "Fan telemetry");
  }
  drawMetricTile(246, 290, 218, 88, "COOLING FAN", valBuf, subBuf, C_TEXT);

  if (toastMessage.length() > 0 && millis() < toastExpiresAt) {
    gfx->fillRect(16, 386, 448, 16, C_BG);
    gfx->setTextSize(1);
    gfx->setTextColor(C_AMBER);
    gfx->setCursor(16, 388);
    gfx->print(toastMessage.c_str());
  }

  String rstBtnTxt = String("Restart ") + ((label && label[0]) ? String(label) : String("Miner"));
  if (rstBtnTxt.length() > 26) rstBtnTxt = rstBtnTxt.substring(0, 26);
  drawButton(BTN_RESTART_MINER, rstBtnTxt.c_str(), C_RED, C_RED, C_TEXT);
}

void drawWifiScanScreen() {
  if (!gfxReady || !gfx) return;
  gfx->fillScreen(C_BG);
  drawHeader();

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(16, 72);
  gfx->print("Local Wi-Fi Networks");

  char lineBuf[96];
  snprintf(lineBuf, sizeof(lineBuf), "Configured: %s  (%s)",
           rtWifiSsid.c_str(),
           WiFi.status() == WL_CONNECTED ? "Connected" : "Disconnected");
  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(16, 96);
  gfx->print(lineBuf);

  gfx->fillRoundRect(16, 118, 448, 278, 8, C_SURFACE);
  gfx->drawRoundRect(16, 118, 448, 278, 8, C_BORDER);

  if (isScanningWifi) {
    gfx->setTextSize(2);
    gfx->setTextColor(C_AMBER);
    gfx->setCursor(116, 245);
    gfx->print("Scanning 2.4GHz...");
  } else {
    int maxRows = min(scannedCount, 7);
    if (maxRows <= 0) {
      gfx->setTextSize(2);
      gfx->setTextColor(C_MUTED);
      gfx->setCursor(124, 245);
      gfx->print("No networks found");
    } else {
      for (int i = 0; i < maxRows; i++) {
        int16_t ry = 128 + i * 38;
        if (i > 0) gfx->drawFastHLine(28, ry - 4, 424, C_BORDER);

        String displaySsid = scannedAps[i].ssid;
        if (displaySsid.length() > 22) displaySsid = displaySsid.substring(0, 21) + "~";

        gfx->setTextSize(2);
        gfx->setTextColor(scannedAps[i].isTarget ? C_AMBER : C_TEXT);
        gfx->setCursor(28, ry + 4);
        gfx->print(displaySsid.c_str());

        snprintf(lineBuf, sizeof(lineBuf), "%ld dBm  CH%ld",
                 (long)scannedAps[i].rssi, (long)scannedAps[i].channel);
        gfx->setTextSize(1);
        gfx->setTextColor(scannedAps[i].isTarget ? C_GREEN : C_MUTED);
        gfx->setCursor(320, ry + 8);
        gfx->print(lineBuf);

        if (scannedAps[i].isTarget) {
          gfx->setTextColor(C_GREEN);
          gfx->setCursor(418, ry + 8);
          gfx->print("LINK");
        }
      }
    }
  }

  drawButton(BTN_WIFI_BACK,   "Back",    C_SURFACE_ALT, C_BORDER, C_TEXT);
  drawButton(BTN_WIFI_RESCAN, "Rescan",  C_SURFACE_ALT, C_BLUE,   C_TEXT);
  drawButton(BTN_WIFI_REJOIN, "Rejoin",  C_AMBER,       C_AMBER,  C_BG);
}

void drawRestartConfirmScreen() {
  if (!gfxReady || !gfx) return;
  gfx->fillRoundRect(24, 132, 432, 244, 12, C_SURFACE);
  gfx->drawRoundRect(24, 132, 432, 244, 12, C_RED);

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(44, 156);
  if (lastDashboardTab == SCREEN_COMBINED && rtNerdqaxeEnabled) {
    String bRst = getBitaxeRestartUrl();
    String nRst = getNerdqaxeRestartUrl();
    gfx->print("Select Miner to Restart");
    gfx->setTextSize(1);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(44, 196);
    gfx->print("Slot 1: ");
    gfx->setTextColor(C_AMBER);
    gfx->print(bRst.c_str());

    gfx->setTextColor(C_MUTED);
    gfx->setCursor(44, 222);
    gfx->print("Slot 2: ");
    gfx->setTextColor(C_AMBER);
    gfx->print(nRst.c_str());

    gfx->setTextColor(C_MUTED);
    gfx->setCursor(44, 254);
    gfx->print("Sends HTTP POST /api/system/restart to chosen miner.");

    drawButton(BTN_CONFIRM_NO,   "Cancel", C_SURFACE_ALT, C_BORDER, C_TEXT);
    drawButton(BTN_CONFIRM_BIT,  "Slot 1", C_RED,         C_RED,    C_TEXT);
    drawButton(BTN_CONFIRM_NERD, "Slot 2", C_RED,         C_RED,    C_TEXT);
  } else {
    String label = (pendingRestartTarget == RESTART_NERDQAXE) ? rtNerdqaxeLabel : rtBitaxeLabel;
    String url   = (pendingRestartTarget == RESTART_NERDQAXE) ? getNerdqaxeRestartUrl() : getBitaxeRestartUrl();
    char titleBuf[64];
    snprintf(titleBuf, sizeof(titleBuf), "Restart %s?", label.c_str());
    gfx->print(titleBuf);

    gfx->setTextSize(1);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(44, 198);
    gfx->print("This will send an HTTP POST request to:");

    gfx->setTextColor(C_AMBER);
    gfx->setCursor(44, 224);
    gfx->print(url.c_str());

    gfx->setTextColor(C_MUTED);
    gfx->setCursor(44, 252);
    gfx->print("Mining will pause briefly while the device reboots.");

    drawButton(BTN_CONFIRM_NO,  "Cancel",  C_SURFACE_ALT, C_BORDER, C_TEXT);
    drawButton(BTN_CONFIRM_YES, "Confirm", C_RED,         C_RED,    C_TEXT);
  }
}

static void drawSetupModeScreen() {
  if (!gfxReady || !gfx) return;
  gfx->fillScreen(C_BG);

  // Header bar
  gfx->fillRect(0, 0, 480, 56, C_SURFACE);
  gfx->drawFastHLine(0, 56, 480, C_BORDER);
  gfx->setTextSize(2);
  gfx->setTextColor(C_AMBER);
  gfx->setCursor(18, 18);
  gfx->print("FIRST-TIME WI-FI SETUP");

  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(410, 22);
  gfx->print("v");
  gfx->print(FIRMWARE_VERSION);

  // Main Setup Card
  gfx->fillRoundRect(20, 78, 440, 316, 14, C_SURFACE);
  gfx->drawRoundRect(20, 78, 440, 316, 14, C_AMBER);

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(38, 102);
  gfx->print("1. Join Wi-Fi Hotspot:");

  gfx->fillRoundRect(38, 132, 404, 50, 10, C_BG);
  gfx->drawRoundRect(38, 132, 404, 50, 10, C_BORDER);
  gfx->setTextSize(3);
  gfx->setTextColor(C_GREEN);
  gfx->setCursor(54, 146);
  gfx->print(SETUP_AP_SSID);

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(38, 204);
  gfx->print("2. Open In Browser:");

  gfx->fillRoundRect(38, 234, 404, 50, 10, C_BG);
  gfx->drawRoundRect(38, 234, 404, 50, 10, C_BORDER);
  String setupUrl = "http://" + rtSetupApIp + "/setup";
  gfx->setTextSize(2);
  gfx->setTextColor(C_AMBER);
  gfx->setCursor(54, 251);
  gfx->print(setupUrl.c_str());

  gfx->setTextSize(2);
  gfx->setTextColor(C_TEXT);
  gfx->setCursor(38, 306);
  gfx->print("3. Scan & Save Your Wi-Fi");

  gfx->setTextSize(1);
  gfx->setTextColor(C_MUTED);
  gfx->setCursor(38, 340);
  gfx->print("Open hotspot (no password). Enter 2.4 GHz Wi-Fi details;");
  gfx->setCursor(38, 358);
  gfx->print("stays in Setup until a Wi-Fi connection is confirmed.");

  // Bottom Live Wi-Fi Verification Status Box (y=404..466)
  if (wifiTestState == WIFI_TEST_CONNECTING) {
    gfx->fillRoundRect(20, 404, 440, 62, 10, C_SURFACE);
    gfx->drawRoundRect(20, 404, 440, 62, 10, C_AMBER);
    gfx->setTextSize(2);
    gfx->setTextColor(C_AMBER);
    gfx->setCursor(36, 414);
    gfx->print("TESTING WI-FI CONNECTION...");
    String ssidLine = "Trying: " + wifiTestSsid;
    if (ssidLine.length() > 54) ssidLine = ssidLine.substring(0, 51) + "...";
    gfx->setTextSize(1);
    gfx->setTextColor(C_TEXT);
    gfx->setCursor(36, 444);
    gfx->print(ssidLine.c_str());
  } else if (wifiTestState == WIFI_TEST_CONNECTED && wifiTestIp.length() > 0) {
    gfx->fillRoundRect(20, 404, 440, 62, 10, C_SURFACE);
    gfx->drawRoundRect(20, 404, 440, 62, 10, C_GREEN);
    gfx->setTextSize(2);
    gfx->setTextColor(C_GREEN);
    gfx->setCursor(36, 414);
    gfx->print("WI-FI CONFIRMED!");
    String ipLine = "IP: http://" + wifiTestIp + "/  (opening dashboard...)";
    if (ipLine.length() > 58) ipLine = ipLine.substring(0, 55) + "...";
    gfx->setTextSize(1);
    gfx->setTextColor(C_TEXT);
    gfx->setCursor(36, 444);
    gfx->print(ipLine.c_str());
  } else if (wifiTestState == WIFI_TEST_FAILED) {
    gfx->fillRoundRect(20, 404, 440, 62, 10, C_SURFACE);
    gfx->drawRoundRect(20, 404, 440, 62, 10, C_RED);
    gfx->setTextSize(2);
    gfx->setTextColor(C_RED);
    gfx->setCursor(36, 414);
    gfx->print("WI-FI FAILED - RETRY ON /SETUP");
    String errLine = wifiTestError.length() > 0 ? wifiTestError : String("Check Wi-Fi SSID/password and try again.");
    if (errLine.length() > 64) errLine = errLine.substring(0, 61) + "...";
    gfx->setTextSize(1);
    gfx->setTextColor(C_TEXT);
    gfx->setCursor(36, 444);
    gfx->print(errLine.c_str());
  } else {
    gfx->setTextSize(1);
    gfx->setTextColor(C_MUTED);
    gfx->setCursor(62, 428);
    gfx->print("Setup Mode active - stays here until Wi-Fi connects");
  }
}

void drawCurrentScreen() {
  if (!gfxReady || !gfx || screenBlanked) return;
  if (rtSetupMode || pendingSetupExit) {
    drawSetupModeScreen();
    presentDisplay();
    return;
  }
  if (currentScreen == SCREEN_COMBINED) {
    drawCombinedScreen();
  } else if (currentScreen == SCREEN_BITAXE) {
    drawSingleMinerScreen(SCREEN_BITAXE, rtBitaxeLabel.c_str(), rtBitaxeHost.c_str(), miner);
  } else if (currentScreen == SCREEN_NERDQAXE) {
    drawSingleMinerScreen(SCREEN_NERDQAXE, rtNerdqaxeLabel.c_str(), rtNerdqaxeHost.c_str(), nerdqaxe);
  } else if (currentScreen == SCREEN_WIFI_SCAN) {
    drawWifiScanScreen();
  } else if (currentScreen == SCREEN_CONFIRM_RESTART) {
    if (lastDashboardTab == SCREEN_BITAXE) {
      drawSingleMinerScreen(SCREEN_BITAXE, rtBitaxeLabel.c_str(), rtBitaxeHost.c_str(), miner);
    } else if (lastDashboardTab == SCREEN_NERDQAXE) {
      drawSingleMinerScreen(SCREEN_NERDQAXE, rtNerdqaxeLabel.c_str(), rtNerdqaxeHost.c_str(), nerdqaxe);
    } else {
      drawCombinedScreen();
    }
    drawRestartConfirmScreen();
  }
  presentDisplay();
}

static void blankScreen() {
  if (screenBlanked || rtSetupMode) return;
  screenBlanked = true;
  screenBlankedAtMs = millis();
  setDisplayBacklight(0);
  if (gfxReady && gfx) {
    gfx->fillScreen(0x0000);
    presentDisplay();
  }
  delay(25);
  gt911WriteReg(0x814E, 0x00);
  Serial.printf("[LCD] Screen blanked after %u min inactivity (touch to wake)\\n",
                (unsigned)rtScreenTimeoutMin);
}

static void wakeScreen(bool force = false) {
  uint32_t now = millis();
  lastActivityMs = now;
  if (!screenBlanked && !force) return;
  screenBlanked = false;
  if (!force) {
    lastTouchMs = now + 220; // Absorb finger lift so waking never triggers an underlying button
  }
  drawCurrentScreen();
  delay(45); // Allow one full 480x480 RGB VSYNC frame to latch on LCD glass before lighting backlight
  setDisplayBacklight(BACKLIGHT_PWM_DEFAULT);
  lastActivityMs = millis();
  Serial.printf("[LCD] Display woken%s (PWM=%u)\\n", force ? " (web)" : " (touch)",
                (unsigned)BACKLIGHT_PWM_DEFAULT);
}

// --- Touch Input Dispatch ---
void handleTouch(int16_t tx, int16_t ty) {
  Serial.printf("[TOUCH] x=%d y=%d (screen=%d)\\n", tx, ty, (int)currentScreen);

  if (currentScreen == SCREEN_COMBINED || currentScreen == SCREEN_BITAXE || currentScreen == SCREEN_NERDQAXE) {
    if (BTN_TAB_COMBINED.contains(tx, ty)) {
      currentScreen = SCREEN_COMBINED;
      lastDashboardTab = SCREEN_COMBINED;
      drawCurrentScreen();
      return;
    }
    if (BTN_TAB_BITAXE.contains(tx, ty)) {
      if (!isBitaxeActive()) {
        showToast("Slot 1 empty - add devices on /setup");
        drawCurrentScreen();
        return;
      }
      currentScreen = SCREEN_BITAXE;
      lastDashboardTab = SCREEN_BITAXE;
      drawCurrentScreen();
      return;
    }
    if (BTN_TAB_NERDQAXE.contains(tx, ty)) {
      if (!isNerdqaxeActive()) {
        showToast("Slot 2 empty - add devices on /setup");
        drawCurrentScreen();
        return;
      }
      currentScreen = SCREEN_NERDQAXE;
      lastDashboardTab = SCREEN_NERDQAXE;
      drawCurrentScreen();
      return;
    }
    if (currentScreen == SCREEN_COMBINED) {
      if (CARD_BITAXE_TAP.contains(tx, ty)) {
        if (!isBitaxeActive()) {
          showToast("Slot 1 empty - add devices on /setup");
          drawCurrentScreen();
          return;
        }
        currentScreen = SCREEN_BITAXE;
        lastDashboardTab = SCREEN_BITAXE;
        drawCurrentScreen();
        return;
      }
      if (CARD_NERDQAXE_TAP.contains(tx, ty)) {
        if (!isNerdqaxeActive()) {
          showToast("Slot 2 empty - add devices on /setup");
          drawCurrentScreen();
          return;
        }
        currentScreen = SCREEN_NERDQAXE;
        lastDashboardTab = SCREEN_NERDQAXE;
        drawCurrentScreen();
        return;
      }
      // Restart button is only shown on individual miner tabs
      return;
    }
    if (BTN_RESTART_MINER.contains(tx, ty)) {
      lastDashboardTab = currentScreen;
      pendingRestartTarget = (currentScreen == SCREEN_NERDQAXE) ? RESTART_NERDQAXE : RESTART_BITAXE;
      if (REQUIRE_RESTART_CONFIRM) {
        currentScreen = SCREEN_CONFIRM_RESTART;
        drawCurrentScreen();
      } else {
        sendMinerRestart(pendingRestartTarget);
        drawCurrentScreen();
      }
      return;
    }
  } else if (currentScreen == SCREEN_WIFI_SCAN) {
    if (BTN_WIFI_BACK.contains(tx, ty)) {
      currentScreen = lastDashboardTab;
      drawCurrentScreen();
      return;
    }
    if (BTN_WIFI_RESCAN.contains(tx, ty)) {
      runWifiScan();
      drawCurrentScreen();
      return;
    }
    if (BTN_WIFI_REJOIN.contains(tx, ty)) {
      connectConfiguredWifi();
      currentScreen = lastDashboardTab;
      pollAllMiners();
      drawCurrentScreen();
      return;
    }
  } else if (currentScreen == SCREEN_CONFIRM_RESTART) {
    if (BTN_CONFIRM_NO.contains(tx, ty)) {
      currentScreen = lastDashboardTab;
      drawCurrentScreen();
      return;
    }
    if (lastDashboardTab == SCREEN_COMBINED && rtNerdqaxeEnabled) {
      if (BTN_CONFIRM_BIT.contains(tx, ty)) {
        currentScreen = lastDashboardTab;
        sendMinerRestart(RESTART_BITAXE);
        drawCurrentScreen();
        return;
      }
      if (BTN_CONFIRM_NERD.contains(tx, ty)) {
        currentScreen = lastDashboardTab;
        sendMinerRestart(RESTART_NERDQAXE);
        drawCurrentScreen();
        return;
      }
    } else if (BTN_CONFIRM_YES.contains(tx, ty)) {
      currentScreen = lastDashboardTab;
      sendMinerRestart(pendingRestartTarget);
      drawCurrentScreen();
      return;
    }
  }
}

// --- USB Serial Command Handler (Works with Studio Serial Monitor) ---
void handleSerialCommands() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\\n');
  cmd.trim();
  cmd.toLowerCase();

  if (cmd == "scan") {
    currentScreen = SCREEN_WIFI_SCAN;
    runWifiScan();
    drawCurrentScreen();
  } else if (cmd == "info") {
    pollAllMiners();
    drawCurrentScreen();
  } else if (cmd == "restart" || cmd == "restart bitaxe") {
    sendMinerRestart(RESTART_BITAXE);
    drawCurrentScreen();
  } else if (cmd == "restart nerdqaxe") {
    sendMinerRestart(RESTART_NERDQAXE);
    drawCurrentScreen();
  } else if (cmd == "wifi") {
    connectConfiguredWifi();
    drawCurrentScreen();
  } else if (cmd == "home") {
    currentScreen = SCREEN_COMBINED;
    lastDashboardTab = SCREEN_COMBINED;
    drawCurrentScreen();
  } else if (cmd.length() > 0) {
    Serial.println("[CMD] Available: info | scan | restart | restart nerdqaxe | wifi | home");
  }
}

// --- Safe JSON Serializer (Zero ArduinoJson Writer<String> Overhead) ---
static void appendJsonEscaped(String &out, const char *s) {
  out += '"';
  if (s) {
    for (const char *p = s; *p != '\\0'; ++p) {
      unsigned char c = (unsigned char)*p;
      if (c == '"')       out += "\\\\\\"";
      else if (c == '\\\\') out += "\\\\\\\\";
      else if (c >= 0x20) out += (char)c;
    }
  }
  out += '"';
}

static float safeJsonFloat(float v) {
  return isfinite(v) ? v : 0.0f;
}

static void appendMinerJsonObject(String &out, const MinerTelemetry &m) {
  char numBuf[512];
  out += "{";
  snprintf(numBuf, sizeof(numBuf),
           "\\"online\\":%s,\\"hashRate\\":%.2f,\\"asicTemp\\":%.1f,\\"vrTemp\\":%.1f,"
           "\\"powerWatts\\":%.2f,\\"coreVoltageMv\\":%d,\\"frequencyMhz\\":%d,"
           "\\"fanPercent\\":%d,\\"fanRpm\\":%d,"
           "\\"sharesAccepted\\":%ld,\\"sharesRejected\\":%ld,\\"uptimeSeconds\\":%lu",
           m.online ? "true" : "false",
           safeJsonFloat(m.hashRate),
           safeJsonFloat(m.asicTemp),
           safeJsonFloat(m.vrTemp),
           safeJsonFloat(m.powerWatts),
           m.coreVoltageMv,
           m.frequencyMhz,
           m.fanPercent,
           m.fanRpm,
           m.sharesAccepted,
           m.sharesRejected,
           (unsigned long)m.uptimeSeconds);
  out += numBuf;
  out += ",\\"bestDiff\\":";        appendJsonEscaped(out, m.bestDiff.c_str());
  out += ",\\"bestSessionDiff\\":"; appendJsonEscaped(out, m.bestSessionDiff.c_str());
  out += ",\\"poolDifficulty\\":";  appendJsonEscaped(out, m.poolDifficulty.c_str());
  out += ",\\"stratumUrl\\":";      appendJsonEscaped(out, m.stratumUrl.c_str());
  out += ",\\"firmwareVersion\\":"; appendJsonEscaped(out, m.firmwareVersion.c_str());
  out += ",\\"lastError\\":";       appendJsonEscaped(out, m.lastError.c_str());
  out += "}";
}

static void appendDeviceEntryJson(String &out, const char *id, const char *name, const char *host,
                                  const char *type, bool primary, bool enabled, const MinerTelemetry &m) {
  out += "{\\"id\\":";       appendJsonEscaped(out, id);
  out += ",\\"name\\":";     appendJsonEscaped(out, name);
  out += ",\\"host\\":";     appendJsonEscaped(out, host);
  out += ",\\"type\\":";     appendJsonEscaped(out, type);
  out += ",\\"primary\\":";  out += primary ? "true" : "false";
  out += ",\\"enabled\\":";  out += enabled ? "true" : "false";
  out += ",\\"stats\\":";    appendMinerJsonObject(out, m);
  out += "}";
}

static String buildWifiStatusJson() {
  String out;
  out.reserve(512);
  bool connected = (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0);
  String ipStr = connected ? WiFi.localIP().toString() : wifiTestIp;
  int rssiVal = connected ? (int)WiFi.RSSI() : wifiTestRssi;
  char numBuf[128];

  out += "{\\"state\\":";         appendJsonEscaped(out, wifiTestStateStr());
  snprintf(numBuf, sizeof(numBuf),
           ",\\"wifiConnected\\":%s,\\"setupMode\\":%s,\\"rssi\\":%d",
           connected ? "true" : "false",
           (rtSetupMode && !pendingSetupExit) ? "true" : "false",
           rssiVal);
  out += numBuf;
  out += ",\\"ssid\\":";          appendJsonEscaped(out, (wifiTestSsid.length() > 0 ? wifiTestSsid : rtWifiSsid).c_str());
  out += ",\\"activeSsid\\":";    appendJsonEscaped(out, connected ? WiFi.SSID().c_str() : "");
  out += ",\\"ip\\":";            appendJsonEscaped(out, ipStr.c_str());
  out += ",\\"error\\":";         appendJsonEscaped(out, wifiTestError.c_str());
  out += ",\\"setupApIp\\":";     appendJsonEscaped(out, rtSetupApIp.c_str());
  out += "}";
  return out;
}

static String buildSetupJson() {
  String out;
  out.reserve(2560);
  bool wifiOk = (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0);
  String ipStr = wifiOk
    ? WiFi.localIP().toString()
    : (setupApActive ? WiFi.softAPIP().toString() : String("--"));
  char numBuf[256];

  out += "{\\"wifiSsid\\":";       appendJsonEscaped(out, rtWifiSsid.c_str());
  out += ",\\"espIp\\":";          appendJsonEscaped(out, ipStr.c_str());
  out += ",\\"dashboardTitle\\":"; appendJsonEscaped(out, rtDashboardTitle.c_str());
  out += ",\\"setupApIp\\":";      appendJsonEscaped(out, rtSetupApIp.c_str());
  out += ",\\"setupApSsid\\":";    appendJsonEscaped(out, SETUP_AP_SSID);
  out += ",\\"wifiTestState\\":";  appendJsonEscaped(out, wifiTestStateStr());
  out += ",\\"wifiTestSsid\\":";   appendJsonEscaped(out, wifiTestSsid.c_str());
  out += ",\\"wifiTestIp\\":";     appendJsonEscaped(out, wifiOk ? WiFi.localIP().toString().c_str() : wifiTestIp.c_str());
  out += ",\\"wifiTestError\\":";  appendJsonEscaped(out, wifiTestError.c_str());
  snprintf(numBuf, sizeof(numBuf),
           ",\\"wifiConnected\\":%s,\\"wifiRssi\\":%d,\\"maxExtraDevices\\":%d,\\"screenTimeoutMinutes\\":%u,"
           "\\"displayRotation\\":%u,\\"screenBlanked\\":%s,\\"setupMode\\":%s,\\"firmwareVersion\\":",
           wifiOk ? "true" : "false",
           wifiOk ? (int)WiFi.RSSI() : 0, MAX_EXTRA_DEVICES, (unsigned)rtScreenTimeoutMin,
           (unsigned)rtRotationDeg,
           screenBlanked ? "true" : "false", (rtSetupMode && !pendingSetupExit) ? "true" : "false");
  out += numBuf;
  appendJsonEscaped(out, FIRMWARE_VERSION);

  out += ",\\"devices\\":[";
  bool firstSetupDev = true;
  if (rtBitaxeHost.length() > 0) {
    appendDeviceEntryJson(out, "bitaxe", rtBitaxeLabel.c_str(), rtBitaxeHost.c_str(),
                          rtBitaxeType.c_str(), true, rtBitaxeEnabled, miner);
    firstSetupDev = false;
  }
  if (rtNerdqaxeHost.length() > 0) {
    if (!firstSetupDev) out += ",";
    appendDeviceEntryJson(out, "nerdqaxe", rtNerdqaxeLabel.c_str(), rtNerdqaxeHost.c_str(),
                          rtNerdqaxeType.c_str(), true, rtNerdqaxeEnabled, nerdqaxe);
    firstSetupDev = false;
  }
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used) continue;
    char idBuf[16];
    snprintf(idBuf, sizeof(idBuf), "extra%d", i);
    if (!firstSetupDev) out += ",";
    appendDeviceEntryJson(out, idBuf, extraDevices[i].name.c_str(), extraDevices[i].host.c_str(),
                          extraDevices[i].type.c_str(), false, extraDevices[i].enabled, extraDevices[i].data);
    firstSetupDev = false;
  }
  out += "]}";
  return out;
}

static String buildStatsJson(bool includeHistory) {
  String out;
  out.reserve(includeHistory ? 8192 : 3584);
  char numBuf[512];

  String ipStr = (WiFi.status() == WL_CONNECTED)
    ? WiFi.localIP().toString()
    : (setupApActive ? WiFi.softAPIP().toString() : String("--"));
  String nUrl  = isNerdqaxeActive() ? getNerdqaxeInfoUrl() : String("");

  bool bAct = isBitaxeActive();
  bool nAct = isNerdqaxeActive();
  bool bOn  = bAct && miner.online;
  bool nOn  = nAct && nerdqaxe.online;

  int totalDevices = (bAct ? 1 : 0) + (nAct ? 1 : 0);
  int onlineCount  = (bOn ? 1 : 0) + (nOn ? 1 : 0);
  float totalHr    = (bOn ? miner.hashRate : 0.0f) + (nOn ? nerdqaxe.hashRate : 0.0f);
  float totalPwr   = (bOn ? miner.powerWatts : 0.0f) + (nOn ? nerdqaxe.powerWatts : 0.0f);
  float maxAsic    = max(bOn ? miner.asicTemp : 0.0f, nOn ? nerdqaxe.asicTemp : 0.0f);
  float maxVr      = max(bOn ? miner.vrTemp : 0.0f, nOn ? nerdqaxe.vrTemp : 0.0f);
  long totalAcc    = (bAct ? miner.sharesAccepted : 0L) + (nAct ? nerdqaxe.sharesAccepted : 0L);
  long totalRej    = (bAct ? miner.sharesRejected : 0L) + (nAct ? nerdqaxe.sharesRejected : 0L);

  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    totalDevices++;
    if (extraDevices[i].data.online) {
      onlineCount++;
      totalHr  += extraDevices[i].data.hashRate;
      totalPwr += extraDevices[i].data.powerWatts;
      if (extraDevices[i].data.asicTemp > maxAsic) maxAsic = extraDevices[i].data.asicTemp;
      if (extraDevices[i].data.vrTemp > maxVr)     maxVr   = extraDevices[i].data.vrTemp;
    }
    totalAcc += extraDevices[i].data.sharesAccepted;
    totalRej += extraDevices[i].data.sharesRejected;
  }
  float combEff = (totalHr > 1.0f) ? (totalPwr / (totalHr / 1000.0f)) : 0.0f;

  out += "{\\"device\\":{";
  out += "\\"firmwareVersion\\":"; appendJsonEscaped(out, FIRMWARE_VERSION);
  out += ",\\"dashboardTitle\\":"; appendJsonEscaped(out, rtDashboardTitle.c_str());
  out += ",\\"deviceLabel\\":";    appendJsonEscaped(out, rtBitaxeLabel.c_str());
  out += ",\\"nerdqaxeLabel\\":";  appendJsonEscaped(out, rtNerdqaxeLabel.c_str());
  out += ",\\"espIp\\":";          appendJsonEscaped(out, ipStr.c_str());
  out += ",\\"wifiSsid\\":";       appendJsonEscaped(out, rtWifiSsid.c_str());
  out += ",\\"bitaxeHost\\":";     appendJsonEscaped(out, rtBitaxeHost.c_str());
  out += ",\\"nerdqaxeHost\\":";   appendJsonEscaped(out, rtNerdqaxeHost.c_str());
  out += ",\\"nerdqaxeUrl\\":";    appendJsonEscaped(out, nUrl.c_str());
  snprintf(numBuf, sizeof(numBuf),
           ",\\"wifiRssi\\":%d,\\"freeHeap\\":%u,\\"freePsram\\":%u,\\"webServerPort\\":%u,\\"screenTimeoutMinutes\\":%u,\\"displayRotation\\":%u,\\"screenBlanked\\":%s}",
           (int)WiFi.RSSI(),
           (unsigned)ESP.getFreeHeap(),
           (unsigned)ESP.getFreePsram(),
           (unsigned)WEB_SERVER_PORT,
           (unsigned)rtScreenTimeoutMin,
           (unsigned)rtRotationDeg,
           screenBlanked ? "true" : "false");
  out += numBuf;

  out += ",\\"combined\\":{";
  snprintf(numBuf, sizeof(numBuf),
           "\\"onlineCount\\":%d,\\"totalDevices\\":%d,\\"totalHashRate\\":%.2f,"
           "\\"totalPowerWatts\\":%.2f,\\"combinedEfficiency\\":%.2f,\\"maxAsicTemp\\":%.1f,"
           "\\"maxVrTemp\\":%.1f,\\"totalSharesAccepted\\":%ld,\\"totalSharesRejected\\":%ld}",
           onlineCount,
           totalDevices,
           safeJsonFloat(totalHr),
           safeJsonFloat(totalPwr),
           safeJsonFloat(combEff),
           safeJsonFloat(maxAsic),
           safeJsonFloat(maxVr),
           totalAcc,
           totalRej);
  out += numBuf;

  out += ",\\"miner\\":";
  appendMinerJsonObject(out, miner);

  out += ",\\"nerdqaxe\\":";
  appendMinerJsonObject(out, nerdqaxe);

  out += ",\\"devices\\":[";
  bool firstStatsDev = true;
  if (bAct) {
    appendDeviceEntryJson(out, "bitaxe", rtBitaxeLabel.c_str(), rtBitaxeHost.c_str(),
                          rtBitaxeType.c_str(), true, true, miner);
    firstStatsDev = false;
  }
  if (nAct) {
    if (!firstStatsDev) out += ",";
    appendDeviceEntryJson(out, "nerdqaxe", rtNerdqaxeLabel.c_str(), rtNerdqaxeHost.c_str(),
                          rtNerdqaxeType.c_str(), true, true, nerdqaxe);
    firstStatsDev = false;
  }
  for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
    if (!extraDevices[i].used || !extraDevices[i].enabled) continue;
    char idBuf[16];
    snprintf(idBuf, sizeof(idBuf), "extra%d", i);
    if (!firstStatsDev) out += ",";
    appendDeviceEntryJson(out, idBuf, extraDevices[i].name.c_str(), extraDevices[i].host.c_str(),
                          extraDevices[i].type.c_str(), false, true, extraDevices[i].data);
    firstStatsDev = false;
  }
  out += "]";

  out += ",\\"wifiNetworks\\":[";
  for (int i = 0; i < scannedCount; i++) {
    if (i > 0) out += ',';
    out += "{\\"ssid\\":";
    appendJsonEscaped(out, scannedAps[i].ssid.c_str());
    snprintf(numBuf, sizeof(numBuf),
             ",\\"rssi\\":%ld,\\"channel\\":%ld,\\"encrypted\\":%s,\\"isTarget\\":%s}",
             (long)scannedAps[i].rssi,
             (long)scannedAps[i].channel,
             scannedAps[i].encrypted ? "true" : "false",
             scannedAps[i].isTarget ? "true" : "false");
    out += numBuf;
  }
  out += "]";

  if (includeHistory) {
    out += ",\\"history\\":[";
    int startIdx = (historyHead - historyCount + MAX_HISTORY_SAMPLES) % MAX_HISTORY_SAMPLES;
    for (int i = 0; i < historyCount; i++) {
      int idx = (startIdx + i) % MAX_HISTORY_SAMPLES;
      if (i > 0) out += ',';
      snprintf(numBuf, sizeof(numBuf),
               "{\\"h\\":%.2f,\\"b\\":%.2f,\\"n\\":%.2f,\\"t\\":%.1f,\\"v\\":%.1f,\\"p\\":%.2f,\\"o\\":%s}",
               safeJsonFloat(telemetryHistory[idx].totalHashRate),
               safeJsonFloat(telemetryHistory[idx].bitaxeHashRate),
               safeJsonFloat(telemetryHistory[idx].nerdqaxeHashRate),
               safeJsonFloat(telemetryHistory[idx].maxAsicTemp),
               safeJsonFloat(telemetryHistory[idx].maxVrTemp),
               safeJsonFloat(telemetryHistory[idx].totalPowerWatts),
               telemetryHistory[idx].online ? "true" : "false");
      out += numBuf;
    }
    out += "]";
  }

  out += "}";
  return out;
}

// --- Built-In LAN Web Backend (Port 80: http://<esp32-ip>/ & /setup) ---
static const char WEB_INDEX_HTML[] PROGMEM = R"rawliteral(<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>My Dashboard</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0B0E14;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;line-height:1.45;padding:20px}
.wrap{max-width:1120px;margin:0 auto}
header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;padding-bottom:16px;border-bottom:1px solid #1E2636;margin-bottom:20px}
h1{font-size:20px;font-weight:600;letter-spacing:-0.01em}
h2{font-size:15px;font-weight:600}
nav{display:flex;align-items:center;gap:16px}
nav a{color:#94A3B8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 2px;border-bottom:2px solid transparent}
nav a:hover{color:#F1F5F9}
nav a.active{color:#F59E0B;border-bottom-color:#F59E0B}
.meta{font-family:ui-monospace,monospace;font-size:12px;color:#94A3B8}
.hero{background:#12161F;border:1px solid #232B3A;border-radius:12px;padding:20px;margin-bottom:16px}
.lbl{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#94A3B8;font-weight:600}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
.hr{font-family:ui-monospace,monospace;font-size:40px;font-weight:700;color:#F59E0B;margin:6px 0;font-variant-numeric:tabular-nums}
.hr-sm{font-family:ui-monospace,monospace;font-size:28px;font-weight:700;color:#F59E0B;margin:4px 0 10px;font-variant-numeric:tabular-nums}
.status{font-family:ui-monospace,monospace;font-size:12px;font-weight:600}
.ok{color:#22C55E}.warn{color:#F59E0B}.err{color:#EF4444}
.fleet-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:14px;padding-top:14px;border-top:1px solid #1E2636}
.miners{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px}
.panel{background:#12161F;border:1px solid #232B3A;border-radius:10px;padding:16px;margin-bottom:16px}
.miner-card{background:#12161F;border:1px solid #232B3A;border-radius:12px;padding:18px;display:flex;flex-direction:column;justify-content:space-between}
.mgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:10px 0 14px}
.tile{background:#0B0E14;border:1px solid #1E2636;border-radius:8px;padding:10px 12px}
.val{font-family:ui-monospace,monospace;font-size:17px;font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums}
.sub{font-family:ui-monospace,monospace;font-size:11px;color:#94A3B8;margin-top:2px;font-variant-numeric:tabular-nums}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px}
button{font:600 12px system-ui,sans-serif;padding:9px 14px;border-radius:8px;border:1px solid #2B3548;background:#1A202C;color:#F1F5F9;cursor:pointer}
button:hover{background:#232B3B}
button.danger{background:#DC2626;border-color:#DC2626;color:#FFF}
button.danger:hover{background:#B91C1C}
button.primary{background:#F59E0B;border-color:#F59E0B;color:#0B0E14}
svg{width:100%;height:110px;display:block;margin-top:10px}
#msg{font-family:ui-monospace,monospace;font-size:12px;color:#F59E0B;min-height:18px;margin-bottom:12px}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1 id="dashTitle">My Dashboard</h1>
      <div class="meta" id="subtitle">Connecting to ESP32 backend...</div>
    </div>
    <nav>
      <a href="/" class="active">Dashboard</a>
      <a href="/setup">Setup</a>
    </nav>
    <div class="meta" id="espInfo">ESP32-4848S040C_I</div>
  </header>

  <div id="msg"></div>

  <div class="hero">
    <div class="row">
      <span class="lbl">Combined Fleet Hashrate</span>
      <span class="status" id="fleetStatus">--</span>
    </div>
    <div class="hr" id="combHr">-- TH/s</div>
    <div class="fleet-grid">
      <div><div class="lbl">Total Power</div><div class="val" id="combPower">-- W</div></div>
      <div><div class="lbl">Combined Efficiency</div><div class="val" id="combEff">-- J/TH</div></div>
      <div><div class="lbl">Peak ASIC / VRM</div><div class="val" id="combTemp">-- C</div></div>
      <div><div class="lbl">Combined Shares</div><div class="val" id="combShares">-- / --</div><div class="sub" id="combRej">Rejected: 0.00%</div></div>
    </div>
  </div>

  <div class="miners" id="minerCards"></div>

  <div class="panel">
    <div class="row"><span class="lbl">Combined Hashrate History (Last 48 Polls)</span><span class="meta" id="histRange">--</span></div>
    <svg id="chart" viewBox="0 0 600 110" preserveAspectRatio="none"></svg>
  </div>

  <div class="actions">
    <button class="primary" onclick="refreshStats()">Refresh Now</button>
    <button onclick="location.href='/setup'">Open Setup</button>
  </div>
</div>
<script>
function $(id){return document.getElementById(id);}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function fmtUp(s){var d=Math.floor(s/86400),h=Math.floor((s%86400)/3600),m=Math.floor((s%3600)/60);return(d>0?d+'d ':'')+h+'h '+m+'m';}
function fmtHr(gh){return gh>=1000?(gh/1000).toFixed(2)+' TH/s':gh.toFixed(1)+' GH/s';}
function fmtRejPct(acc,rej){var t=(acc||0)+(rej||0);return t>0?(((rej||0)/t)*100).toFixed(2)+'%':'0.00%';}
function mkTile(lbl,val,sub,valColor){
  var t=el('div','tile');
  t.appendChild(el('div','lbl',lbl));
  var v=el('div','val',val);
  if(valColor)v.style.color=valColor;
  t.appendChild(v);
  t.appendChild(el('div','sub',sub));
  return t;
}
function renderDeviceCards(devices){
  var wrap=$('minerCards');
  while(wrap.firstChild)wrap.removeChild(wrap.firstChild);
  if(!devices||devices.length===0){
    var empty=el('div','miner-card');
    empty.appendChild(el('h2','','No Miners Connected'));
    var p=el('div','sub','Open the Setup page to add your Bitaxe or NerdOs mining devices.');
    p.style.marginTop='8px';
    empty.appendChild(p);
    wrap.appendChild(empty);
    return;
  }
  devices.forEach(function(item){
    var m=item.stats||{};
    var hr=m.hashRate||0;
    var acc=m.sharesAccepted||0,rej=m.sharesRejected||0;
    var rejPct=fmtRejPct(acc,rej);
    var eff=(m.online&&hr>1)?(m.powerWatts/(hr/1000)).toFixed(1):'--';
    var offTxt=(m.lastError==='Rebooting...'||m.lastError==='Wi-Fi offline')?m.lastError:'OFFLINE';

    var card=el('div','miner-card');
    var top=el('div');

    var hdr=el('div','row');
    var left=el('div');
    left.appendChild(el('h2','',item.name||'Miner'));
    left.appendChild(el('div','meta',item.host||'--'));
    hdr.appendChild(left);
    hdr.appendChild(el('span','status '+(m.online?'ok':'err'),m.online?'ONLINE':offTxt));
    top.appendChild(hdr);

    var hrEl=el('div','hr-sm',m.online?fmtHr(hr):'-- GH/s');
    if(item.type==='nerdqaxe')hrEl.style.color='#60A5FA';
    top.appendChild(hrEl);

    top.appendChild(el('div','sub','Eff: '+eff+' J/TH | Shares: '+acc+' / '+rej+' ('+rejPct+' rej) | Up: '+fmtUp(m.uptimeSeconds||0)));
    var fwEl=el('div','sub','Firmware: '+(m.online?(m.firmwareVersion||'--'):'--'));
    fwEl.style.color='#CBD5E1';fwEl.style.marginTop='4px';
    top.appendChild(fwEl);
    var stEl=el('div','sub','Stratum: '+(m.online?(m.stratumUrl||'--'):'--'));
    stEl.style.color='#E2E8F0';stEl.style.marginTop='2px';stEl.style.wordBreak='break-all';
    top.appendChild(stEl);
    var pdEl=el('div','sub','Pool Diff: '+(m.online?(m.poolDifficulty||'--'):'--'));
    pdEl.style.color='#60A5FA';pdEl.style.marginTop='2px';pdEl.style.fontWeight='600';
    top.appendChild(pdEl);

    var g=el('div','mgrid');
    g.appendChild(mkTile('ASIC / VRM',m.online?(m.asicTemp||0).toFixed(1)+' C':'--',m.online?'VRM: '+(m.vrTemp||0).toFixed(1)+' C':'Sensor waiting'));
    g.appendChild(mkTile('Power',m.online?(m.powerWatts||0).toFixed(1)+' W':'--',m.online?'Eff: '+eff+' J/TH':'Power telemetry'));
    g.appendChild(mkTile('Freq / Voltage',m.online&&m.frequencyMhz?m.frequencyMhz+' MHz':'--',m.online&&m.coreVoltageMv?m.coreVoltageMv+' mV':'-- mV'));
    g.appendChild(mkTile('Cooling Fan',m.online?(m.fanPercent||0)+' %':'--',m.online?(m.fanRpm||0)+' RPM':'Fan telemetry'));
    g.appendChild(mkTile('All-Time Best',m.online?(m.bestDiff||'--'):'--','Best share ever','#F59E0B'));
    g.appendChild(mkTile('Session Best',m.online?(m.bestSessionDiff||'--'):'--','Current session'));
    g.appendChild(mkTile('Shares Accepted',String(acc),'Rejected: '+rej));
    g.appendChild(mkTile('Rejected %',rejPct,'Share reject rate'));
    top.appendChild(g);
    card.appendChild(top);

    var foot=el('div','row');
    foot.appendChild(el('span','meta',item.type==='nerdqaxe'?'/api/v2/dashboard':'/api/system/info'));
    var btn=el('button','danger','Restart '+(item.name||'Miner'));
    btn.onclick=function(){restartMiner(item.id,item.name||'Miner');};
    foot.appendChild(btn);
    card.appendChild(foot);
    wrap.appendChild(card);
  });
}
function renderChart(hist){
  var svg=$('chart');
  while(svg.firstChild)svg.removeChild(svg.firstChild);
  if(!hist||hist.length<2){$('histRange').textContent='Collecting samples...';return;}
  var vals=hist.map(function(x){return x.h||0;});
  var mn=Math.min.apply(null,vals),mx=Math.max.apply(null,vals);
  if(mx-mn<1){mn=Math.max(0,mn-10);mx=mx+10;}
  $('histRange').textContent='Min '+fmtHr(mn)+' / Max '+fmtHr(mx);
  var pts=[];
  for(var i=0;i<vals.length;i++){
    var x=(i/(vals.length-1))*600;
    var y=100-((vals[i]-mn)/(mx-mn))*88;
    pts.push(x.toFixed(1)+','+y.toFixed(1));
  }
  var poly=document.createElementNS('http://www.w3.org/2000/svg','polyline');
  poly.setAttribute('fill','none');
  poly.setAttribute('stroke','#F59E0B');
  poly.setAttribute('stroke-width','2.5');
  poly.setAttribute('points',pts.join(' '));
  svg.appendChild(poly);
}
function refreshStats(){
  fetch('/api/stats').then(function(r){return r.json();}).then(function(d){
    var dev=d.device||{},c=d.combined||{};
    if(dev.dashboardTitle){$('dashTitle').textContent=dev.dashboardTitle;document.title=dev.dashboardTitle;}
    $('subtitle').textContent='ESP32 http://'+dev.espIp+'/ | Wi-Fi '+dev.wifiSsid+' ('+dev.wifiRssi+' dBm)';
    $('espInfo').textContent='v'+dev.firmwareVersion+' | Heap '+Math.round((dev.freeHeap||0)/1024)+' KB';
    var fs=$('fleetStatus');
    var td=c.totalDevices||0,oc=c.onlineCount||0;
    fs.textContent=td===0?'0 DEVICES':(oc+' / '+td+' ONLINE');
    fs.className='status '+(td===0?'warn':(oc===td?'ok':(oc>0?'warn':'err')));
    $('combHr').textContent=(c.onlineCount||0)>0?fmtHr(c.totalHashRate||0):'-- TH/s';
    $('combPower').textContent=(c.onlineCount||0)>0?(c.totalPowerWatts||0).toFixed(1)+' W':'-- W';
    $('combEff').textContent=(c.onlineCount||0)>0&&(c.combinedEfficiency||0)>0?(c.combinedEfficiency).toFixed(1)+' J/TH':'-- J/TH';
    $('combTemp').textContent=(c.onlineCount||0)>0?(c.maxAsicTemp||0).toFixed(1)+' / '+(c.maxVrTemp||0).toFixed(1)+' C':'-- C';
    var cAcc=c.totalSharesAccepted||0,cRej=c.totalSharesRejected||0;
    $('combShares').textContent=cAcc+' / '+cRej;
    $('combRej').textContent='Rejected: '+fmtRejPct(cAcc,cRej);
    renderDeviceCards(d.devices||[]);
    renderChart(d.history||[]);
    $('msg').textContent='';
  }).catch(function(e){$('msg').textContent='Poll error: '+e;});
}
function restartMiner(target,name){
  if(!confirm('Send POST /api/system/restart to '+name+'?'))return;
  $('msg').textContent='Sending restart command to '+name+'...';
  fetch('/api/restart?target='+encodeURIComponent(target),{method:'POST'}).then(function(r){return r.json();}).then(function(d){
    $('msg').textContent=d.ok?'Restart sent to '+name+'!':'Restart failed for '+name+'.';
    setTimeout(refreshStats,1500);
  }).catch(function(e){$('msg').textContent='Restart error: '+e;});
}
refreshStats();
setInterval(refreshStats,3000);
</script>
</body>
</html>)rawliteral";

static const char WEB_SETUP_HTML[] PROGMEM = R"rawliteral(<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Setup — My Dashboard</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0B0E14;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;line-height:1.45;padding:20px}
.wrap{max-width:960px;margin:0 auto}
header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;padding-bottom:16px;border-bottom:1px solid #1E2636;margin-bottom:20px}
h1{font-size:20px;font-weight:600;letter-spacing:-0.01em}
h2{font-size:15px;font-weight:600;margin-bottom:4px}
nav{display:flex;align-items:center;gap:16px}
nav a{color:#94A3B8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 2px;border-bottom:2px solid transparent}
nav a:hover{color:#F1F5F9}
nav a.active{color:#F59E0B;border-bottom-color:#F59E0B}
nav a.disabled{opacity:.45;cursor:not-allowed}
.wifi-status{font-family:ui-monospace,monospace;font-size:12px;padding:10px 12px;border-radius:8px;border:1px solid #252E3E;background:#0B0E14;margin-bottom:14px;line-height:1.5}
.wifi-status.ok{border-color:#166534;background:#052E16;color:#86EFAC}
.wifi-status.warn{border-color:#92400E;background:#1C1406;color:#FDE68A}
.wifi-status.err{border-color:#991B1B;background:#2A0A0A;color:#FCA5A5}
.wifi-status a{color:#F59E0B;font-weight:700;text-decoration:underline}
.meta{font-family:ui-monospace,monospace;font-size:12px;color:#94A3B8}
.panel{background:#12161F;border:1px solid #232B3A;border-radius:12px;padding:20px;margin-bottom:16px}
.panel.danger-box{border-color:#7F1D1D}
.desc{font-size:12px;color:#94A3B8;margin-bottom:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
label{display:block;font-size:11px;font-weight:600;color:#CBD5E1;margin-bottom:5px;text-transform:uppercase;letter-spacing:.05em}
input,select{width:100%;height:38px;padding:0 10px;border-radius:8px;border:1px solid #252E3E;background:#0B0E14;color:#F1F5F9;font-family:ui-monospace,monospace;font-size:13px}
input:focus,select:focus{outline:none;border-color:#F59E0B}
.row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
.dev-item{background:#0B0E14;border:1px solid #1E2636;border-radius:10px;padding:14px;margin-bottom:10px}
.dev-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
.dev-tag{font-family:ui-monospace,monospace;font-size:11px;color:#94A3B8}
.ok{color:#22C55E}.err{color:#EF4444}
.btn-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}
button{font:600 12px system-ui,sans-serif;padding:9px 14px;border-radius:8px;border:1px solid #2B3548;background:#1A202C;color:#F1F5F9;cursor:pointer}
button:hover{background:#232B3B}
button.primary{background:#F59E0B;border-color:#F59E0B;color:#0B0E14}
button.primary:hover{background:#FBBF24}
button.danger{background:#DC2626;border-color:#DC2626;color:#FFF}
button.danger:hover{background:#B91C1C}
.chk{display:flex;align-items:center;gap:8px;font-size:12px;color:#CBD5E1;cursor:pointer;user-select:none}
.chk input{width:16px;height:16px;margin:0}
.scan-list{margin-top:14px;display:flex;flex-direction:column;gap:6px}
.ap-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;background:#0B0E14;border:1px solid #1E2636;border-radius:8px;padding:9px 12px;cursor:pointer;transition:border-color .15s}
.ap-row:hover{border-color:#F59E0B}
.ap-row.current{border-color:#22C55E}
.ap-name{font-family:ui-monospace,monospace;font-size:13px;font-weight:600;color:#F1F5F9}
.ap-meta{font-family:ui-monospace,monospace;font-size:11px;color:#94A3B8}
.warn{color:#F59E0B}
button:disabled{opacity:.55;cursor:not-allowed}
#msg{font-family:ui-monospace,monospace;font-size:12px;min-height:20px;margin-bottom:14px;color:#22C55E}
#msg.err{color:#EF4444}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1 id="setupTitle">My Dashboard — Setup</h1>
      <div class="meta" id="subtitle">Loading device configuration...</div>
    </div>
    <nav>
      <a href="/" id="dashLink" onclick="return guardDashboardNav(event)">Dashboard</a>
      <a href="/setup" class="active">Setup</a>
    </nav>
    <div class="meta" id="espInfo">ESP32-4848S040C_I</div>
  </header>

  <div id="msg"></div>

  <!-- 1. Display & Panel Settings -->
  <section class="panel">
    <h2>Display &amp; Panel Settings</h2>
    <p class="desc">Customize the main dashboard name shown on the 480x480 screen and web header, and set how many minutes of inactivity before the screen blanks (enter 0 to keep the screen always on).</p>
    <form id="displayForm" onsubmit="saveDisplay(event)">
      <div class="grid">
        <div>
          <label for="dashNameInput">Main Dashboard Name</label>
          <input id="dashNameInput" type="text" required maxlength="36" placeholder="e.g. My Dashboard"/>
        </div>
        <div>
          <label for="timeoutInput">Screen Blank Timeout (Minutes)</label>
          <input id="timeoutInput" type="number" required min="0" max="1440" step="1" placeholder="5 (0 = never blank)"/>
        </div>
      </div>
      <div class="btn-row">
        <button type="submit" class="primary">Save Display Settings</button>
        <button type="button" onclick="wakeDisplay()">Wake Screen Now</button>
      </div>
    </form>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid #1E2636">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
        <label style="margin:0">Screen Orientation</label>
        <span class="meta" id="rotLabel">--</span>
      </div>
      <div class="btn-row" style="margin-top:0">
        <button type="button" id="rotCcwBtn" onclick="rotateDisplay('ccw')">&#8634; Rotate 90&deg; Anti-Clockwise</button>
        <button type="button" id="rotCwBtn" onclick="rotateDisplay('cw')">&#8635; Rotate 90&deg; Clockwise</button>
      </div>
      <div class="meta" style="margin-top:8px">Rotates both the 480x480 display and touch coordinates immediately and saves to flash.</div>
    </div>
  </section>

  <!-- 2. Wi-Fi Network Settings -->
  <section class="panel">
    <h2>Wi-Fi Network</h2>
    <p class="desc">Enter your 2.4 GHz Wi-Fi credentials below. The ESP32 will test and verify the Wi-Fi connection before saving — if it fails to connect, you will stay right on this Setup page until a connection is confirmed.</p>
    <div id="wifiStatusBox" class="wifi-status warn">Checking Wi-Fi connection status...</div>
    <form id="wifiForm" onsubmit="saveWifi(event)">
      <div class="grid">
        <div>
          <label for="wifiSsid">Wi-Fi SSID (2.4 GHz)</label>
          <input id="wifiSsid" type="text" required maxlength="32" placeholder="Network name"/>
        </div>
        <div>
          <label for="wifiPass">Wi-Fi Password</label>
          <input id="wifiPass" type="password" maxlength="64" placeholder="Enter Wi-Fi password (blank for open network)"/>
        </div>
      </div>
      <div class="btn-row">
        <button type="submit" id="wifiSubmitBtn" class="primary">Connect &amp; Save Wi-Fi</button>
        <button type="button" id="scanBtn" onclick="scanWifi()">Scan for Wi-Fi Networks</button>
      </div>
    </form>
    <div id="wifiScanResults" class="scan-list"></div>
  </section>

  <!-- 2. Change Existing Device IP Addresses -->
  <section class="panel">
    <h2>Configured Devices</h2>
    <p class="desc">Update any device's IP address or display name. Changes save to ESP32 flash and take effect immediately.</p>
    <div id="deviceList"></div>
  </section>

  <!-- 3. Add a New Device -->
  <section class="panel">
    <h2>Add a New Device</h2>
    <p class="desc" id="addDesc">Add a Bitaxe or NerdOs miner to your dashboard and combined fleet stats.</p>
    <form id="addForm" onsubmit="addDevice(event)">
      <div class="grid">
        <div>
          <label for="newName">Device Name</label>
          <input id="newName" type="text" required maxlength="40" placeholder="e.g. Bitaxe Supra #2"/>
        </div>
        <div>
          <label for="newHost">IP Address</label>
          <input id="newHost" type="text" required maxlength="64" placeholder="Enter miner IP address"/>
        </div>
        <div>
          <label for="newType">Miner Type</label>
          <select id="newType">
            <option value="bitaxe">Bitaxe / AxeOS / Warpaxe (/api/system/info)</option>
            <option value="nerdqaxe">NerdOs (/api/v2/dashboard)</option>
          </select>
        </div>
      </div>
      <div class="btn-row">
        <button type="submit" class="primary">Add Device</button>
      </div>
    </form>
  </section>

  <!-- 5. Restart All Devices -->
  <section class="panel danger-box">
    <div class="row">
      <div>
        <h2>Restart All Devices</h2>
        <p class="desc" style="margin-bottom:0">Sends <code style="color:#E2E8F0">POST /api/system/restart</code> to every enabled miner in your fleet at once.</p>
      </div>
      <button type="button" class="danger" onclick="resetAllDevices()">Restart All Devices</button>
    </div>
  </section>

  <!-- 6. Factory Reset Display & Initial Wi-Fi Setup Hotspot -->
  <section class="panel danger-box">
    <h2>Factory Reset Display (Start From Scratch)</h2>
    <p class="desc">Set the default IP address this ESP32 display uses when booting into First-Time Setup Wi-Fi Hotspot mode (<code style="color:#E2E8F0" id="apSsidLbl">MinerDash-Setup</code>). Clicking <strong>Factory Reset Display</strong> erases all saved Wi-Fi credentials, deletes all connected devices, resets the Main Dashboard Name to <strong style="color:#E2E8F0">My Dashboard</strong>, and reboots into Setup mode at that IP.</p>
    <div class="grid">
      <div>
        <label for="setupApIpInput">Setup Hotspot Default IP Address</label>
        <input id="setupApIpInput" type="text" maxlength="15" placeholder="192.168.4.1"/>
      </div>
    </div>
    <div class="btn-row">
      <button type="button" onclick="saveSetupApIp()">Save Setup IP</button>
      <button type="button" class="danger" onclick="factoryResetDevice()">Factory Reset Display</button>
    </div>
  </section>
</div>
<script>
function $(id){return document.getElementById(id);}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function setMsg(txt,isErr){var m=$('msg');m.textContent=txt;m.className=isErr?'err':'';}

function renderDevices(devices){
  var box=$('deviceList');
  while(box.firstChild)box.removeChild(box.firstChild);
  if(!devices||devices.length===0){
    var empty=el('div','dev-item');
    empty.appendChild(el('div','meta','No devices connected yet. Use Add New Device below to add your miners.'));
    box.appendChild(empty);
    return;
  }
  devices.forEach(function(d){
    var item=el('div','dev-item');
    var head=el('div','dev-head');
    head.appendChild(el('strong','',d.name||d.id));
    var st=d.stats&&d.stats.online?'ONLINE':'OFFLINE';
    head.appendChild(el('span','dev-tag '+(d.stats&&d.stats.online?'ok':'err'),st+' · '+(d.primary?'Display Slot':'Extra Slot')));
    item.appendChild(head);

    var g=el('div','grid');
    var w1=el('div');
    w1.appendChild(el('label','','Device Name'));
    var nameIn=el('input');nameIn.type='text';nameIn.maxLength=40;nameIn.value=d.name||'';
    w1.appendChild(nameIn);
    g.appendChild(w1);

    var w2=el('div');
    w2.appendChild(el('label','','IP Address'));
    var hostIn=el('input');hostIn.type='text';hostIn.maxLength=64;hostIn.value=d.host||'';
    w2.appendChild(hostIn);
    g.appendChild(w2);

    var w3=el('div');
    w3.appendChild(el('label','','Miner Type'));
    var typeSel=el('select');
    var o1=el('option','','Bitaxe / AxeOS / Warpaxe');o1.value='bitaxe';
    var o2=el('option','','NerdOs');o2.value='nerdqaxe';
    typeSel.appendChild(o1);typeSel.appendChild(o2);
    typeSel.value=d.type||'bitaxe';
    w3.appendChild(typeSel);
    g.appendChild(w3);
    item.appendChild(g);

    var btns=el('div','btn-row');
    var lbl=el('label','chk');
    var enChk=el('input');enChk.type='checkbox';enChk.checked=d.enabled!==false;
    lbl.appendChild(enChk);
    lbl.appendChild(document.createTextNode('Enabled'));
    btns.appendChild(lbl);

    var saveBtn=el('button','primary','Save Changes');
    saveBtn.type='button';
    saveBtn.onclick=function(){
      var payload={
        id:d.id,
        name:nameIn.value.trim(),
        host:hostIn.value.trim(),
        type:typeSel.value,
        enabled:enChk.checked
      };
      setMsg('Saving '+payload.name+'...',false);
      fetch('/api/setup/device',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload)
      }).then(function(r){return r.json();}).then(function(res){
        if(!res.ok){setMsg(res.error||'Failed to save device.',true);return;}
        setMsg('Saved '+payload.name+' ('+res.host+'). Polling updated IP...',false);
        loadSetup();
      }).catch(function(e){setMsg('Error: '+e,true);});
    };
    btns.appendChild(saveBtn);

    var delBtn=el('button','danger','Remove');
    delBtn.type='button';
    delBtn.onclick=function(){
      if(!confirm('Remove '+(d.name||d.host)+' from dashboard?'))return;
      fetch('/api/setup/device/delete',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:d.id})
      }).then(function(r){return r.json();}).then(function(res){
        if(!res.ok){setMsg(res.error||'Failed to remove device.',true);return;}
        setMsg('Removed '+(d.name||d.host)+'.',false);
        loadSetup();
      }).catch(function(e){setMsg('Error: '+e,true);});
    };
    btns.appendChild(delBtn);

    item.appendChild(btns);
    box.appendChild(item);
  });
}

var wifiConfirmed=false;
var wifiPollTimer=null;
var wifiPollStartedAt=0;

function guardDashboardNav(ev){
  if(!wifiConfirmed){
    ev.preventDefault();
    setMsg('Wi-Fi is not connected yet. Connect and confirm your Wi-Fi network below before opening the Dashboard.',true);
    return false;
  }
  return true;
}

function updateWifiStatusBanner(state,ssid,ip,rssi,errTxt,connected){
  var box=$('wifiStatusBox');
  var dashLink=$('dashLink');
  wifiConfirmed=!!connected;
  if(dashLink){
    if(wifiConfirmed){dashLink.className='';dashLink.removeAttribute('aria-disabled');}
    else{dashLink.className='disabled';dashLink.setAttribute('aria-disabled','true');}
  }
  while(box.firstChild)box.removeChild(box.firstChild);
  if(state==='connecting'){
    box.className='wifi-status warn';
    box.appendChild(document.createTextNode('Testing connection to "'+(ssid||'Wi-Fi')+'"... Verifying up to 15s. Stay on this page.'));
    return;
  }
  if(state==='connected'||connected){
    box.className='wifi-status ok';
    var msg='Wi-Fi Confirmed: "'+(ssid||'Wi-Fi')+'"';
    if(rssi&&rssi<0)msg+=' ('+rssi+' dBm)';
    if(ip&&ip!=='--'){
      box.appendChild(document.createTextNode(msg+' — Open Dashboard at '));
      var a=document.createElement('a');
      a.href='http://'+ip+'/';
      a.textContent='http://'+ip+'/';
      box.appendChild(a);
    }else{
      box.appendChild(document.createTextNode(msg));
    }
    return;
  }
  if(state==='failed'){
    box.className='wifi-status err';
    box.appendChild(document.createTextNode('Wi-Fi Failed: '+(errTxt||'Could not connect. Check SSID/password and try again.')+' Staying on Setup until connected.'));
    return;
  }
  box.className='wifi-status warn';
  box.appendChild(document.createTextNode('Not connected to Wi-Fi yet. Scan or enter your 2.4 GHz network below and wait for a confirmed connection.'));
}

function loadSetup(){
  fetch('/api/setup',{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
    var title=d.dashboardTitle||'My Dashboard';
    $('setupTitle').textContent=title+' — Setup';
    document.title='Setup — '+title;
    $('dashNameInput').value=title;
    $('timeoutInput').value=(d.screenTimeoutMinutes!==undefined)?String(d.screenTimeoutMinutes):'5';
    if($('rotLabel'))$('rotLabel').textContent=formatRotLabel(d.displayRotation);
    $('setupApIpInput').value=d.setupApIp||'192.168.4.1';
    if(d.setupApSsid)$('apSsidLbl').textContent=d.setupApSsid;
    var connected=!!d.wifiConnected;
    var modeTxt=(!connected||d.setupMode)
      ?('Setup Hotspot '+(d.setupApSsid||'MinerDash-Setup')+' @ http://'+d.espIp+'/')
      :('ESP32 http://'+d.espIp+'/ | Wi-Fi '+d.wifiSsid+' ('+d.wifiRssi+' dBm)');
    $('subtitle').textContent=modeTxt;
    $('espInfo').textContent='v'+d.firmwareVersion+((!connected||d.setupMode)?' | SETUP MODE':(d.screenBlanked?' | Screen Blanked':''));
    var prefillSsid=d.wifiTestSsid||d.wifiSsid||'';
    if(!$('wifiSsid').value)$('wifiSsid').value=prefillSsid;
    updateWifiStatusBanner(d.wifiTestState||'idle',prefillSsid,d.wifiTestIp||d.espIp,d.wifiRssi,d.wifiTestError||'',connected);
    if(d.wifiTestState==='connecting'){
      startWifiStatusPoll(prefillSsid);
    }
    var totalCount=(d.devices||[]).length;
    var maxTotal=2+(d.maxExtraDevices||4);
    $('addDesc').textContent='Add a Bitaxe or NerdOs miner to your dashboard ('+totalCount+' / '+maxTotal+' device slots used).';
    renderDevices(d.devices||[]);
  }).catch(function(e){setMsg('Failed to load setup: '+e,true);});
}

function saveSetupApIp(){
  var ip=$('setupApIpInput').value.trim();
  if(!/^(\\d{1,3}\\.){3}\\d{1,3}$/.test(ip)){setMsg('Please enter a valid IPv4 address (e.g. 192.168.4.1).',true);return;}
  setMsg('Saving default Setup IP...',false);
  fetch('/api/setup/ap-ip',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({setupApIp:ip})
  }).then(function(r){return r.json();}).then(function(res){
    if(!res.ok){setMsg(res.error||'Failed to save Setup IP.',true);return;}
    $('setupApIpInput').value=res.setupApIp;
    setMsg('Saved Setup Hotspot default IP: '+res.setupApIp+'.',false);
  }).catch(function(e){setMsg('Save Setup IP error: '+e,true);});
}

function factoryResetDevice(){
  var ip=$('setupApIpInput').value.trim()||'192.168.4.1';
  if(!/^(\\d{1,3}\\.){3}\\d{1,3}$/.test(ip)){setMsg('Please enter a valid IPv4 address before resetting (e.g. 192.168.4.1).',true);return;}
  if(!confirm('FACTORY RESET THIS DISPLAY?\\n\\nAll saved Wi-Fi credentials, connected devices, custom timeout, and settings will be deleted, and the Main Dashboard Name will reset to "My Dashboard".\\n\\nThe display will reboot into Wi-Fi Hotspot "MinerDash-Setup" at http://'+ip+'/setup so you can set up Wi-Fi from scratch.'))return;
  setMsg('Factory resetting display...',false);
  fetch('/api/setup/factory-reset',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({setupApIp:ip})
  }).then(function(r){return r.json();}).then(function(res){
    if(!res.ok){setMsg(res.error||'Factory reset failed.',true);return;}
    $('dashNameInput').value='My Dashboard';
    $('setupTitle').textContent='My Dashboard — Setup';
    document.title='Setup — My Dashboard';
    $('wifiSsid').value='';
    renderDevices([]);
    setMsg('Factory reset complete! All devices & Wi-Fi cleared. Display is rebooting into Wi-Fi "'+(res.apSsid||'MinerDash-Setup')+'" — connect to it and open http://'+(res.apIp||ip)+'/setup',false);
  }).catch(function(e){setMsg('Factory reset error: '+e,true);});
}

function saveDisplay(ev){
  ev.preventDefault();
  var title=$('dashNameInput').value.trim();
  var mins=parseInt($('timeoutInput').value,10);
  if(!title){setMsg('Please enter a dashboard name.',true);return;}
  if(isNaN(mins)||mins<0||mins>1440){setMsg('Timeout must be between 0 and 1440 minutes.',true);return;}
  setMsg('Saving display settings...',false);
  fetch('/api/setup/display',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({dashboardTitle:title,screenTimeoutMinutes:mins})
  }).then(function(r){return r.json();}).then(function(res){
    if(!res.ok){setMsg(res.error||'Failed to save display settings.',true);return;}
    var note=res.screenTimeoutMinutes===0?'Always on (never blanks)':(res.screenTimeoutMinutes+' min timeout');
    setMsg('Saved display settings: "'+res.dashboardTitle+'" ('+note+').',false);
    loadSetup();
  }).catch(function(e){setMsg('Display save error: '+e,true);});
}

function formatRotLabel(deg){
  var d=Number(deg)||0;
  if(d===0)return '0 deg (Standard)';
  if(d===90)return '90 deg (90 deg Clockwise)';
  if(d===180)return '180 deg (Upside Down)';
  if(d===270)return '270 deg (90 deg Anti-Clockwise)';
  if(d===45)return '45 deg (Diamond)';
  return d+' deg';
}

function rotateDisplay(dir){
  var ccw=$('rotCcwBtn'),cw=$('rotCwBtn');
  if(ccw)ccw.disabled=true;
  if(cw)cw.disabled=true;
  setMsg('Rotating screen 90 deg '+(dir==='cw'?'clockwise':'anti-clockwise')+'...',false);
  fetch('/api/setup/rotate',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({direction:dir}),
    cache:'no-store'
  }).then(function(r){return r.json();}).then(function(res){
    if(ccw)ccw.disabled=false;
    if(cw)cw.disabled=false;
    if(!res.ok){setMsg(res.error||'Failed to rotate display.',true);return;}
    if($('rotLabel'))$('rotLabel').textContent=formatRotLabel(res.displayRotation);
    setMsg('Screen rotated to '+formatRotLabel(res.displayRotation)+' (saved to flash).',false);
  }).catch(function(e){
    if(ccw)ccw.disabled=false;
    if(cw)cw.disabled=false;
    setMsg('Rotate error: '+e,true);
  });
}

function wakeDisplay(){
  setMsg('Waking display...',false);
  fetch('/api/wake',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:'{}',
    cache:'no-store'
  }).then(function(r){
    if(!r.ok)throw new Error('HTTP '+r.status);
    return r.json();
  }).then(function(){
    setMsg('Display woken and inactivity timer reset.',false);
    setTimeout(loadSetup,300);
  }).catch(function(e){setMsg('Wake error: '+e,true);});
}

function renderWifiScan(networks){
  var box=$('wifiScanResults');
  while(box.firstChild)box.removeChild(box.firstChild);
  if(!networks||!networks.length){
    box.appendChild(el('div','meta','No 2.4 GHz Wi-Fi networks found.'));
    return;
  }
  networks.forEach(function(ap){
    var row=el('div','ap-row'+(ap.isTarget?' current':''));
    var left=el('div');
    left.appendChild(el('div','ap-name',(ap.ssid||'(hidden)')+(ap.isTarget?' (Connected)':'')));
    var sigCls=ap.rssi>=-65?'ok':(ap.rssi>=-78?'warn':'err');
    var meta=el('div','ap-meta');
    var sigSpan=el('span',sigCls,ap.rssi+' dBm');
    meta.appendChild(sigSpan);
    meta.appendChild(document.createTextNode(' · CH '+ap.channel+' · '+(ap.encrypted?'WPA/WPA2':'OPEN')));
    left.appendChild(meta);
    row.appendChild(left);

    var useBtn=el('button','','Select');
    useBtn.type='button';
    var pick=function(){
      $('wifiSsid').value=ap.ssid||'';
      $('wifiPass').focus();
      setMsg('Selected Wi-Fi "'+ap.ssid+'". Enter password (if needed) and click Connect & Save Wi-Fi.',false);
    };
    useBtn.onclick=function(ev){ev.stopPropagation();pick();};
    row.onclick=pick;
    row.appendChild(useBtn);
    box.appendChild(row);
  });
}

function scanWifi(){
  var btn=$('scanBtn');
  btn.disabled=true;
  btn.textContent='Scanning 2.4 GHz...';
  setMsg('Scanning nearby 2.4 GHz Wi-Fi networks...',false);
  fetch('/api/scan',{method:'POST'}).then(function(r){return r.json();}).then(function(d){
    var nets=d.wifiNetworks||[];
    renderWifiScan(nets);
    setMsg('Scan complete: found '+nets.length+' Wi-Fi network'+(nets.length===1?'':'s')+'. Click any network to select it.',false);
  }).catch(function(e){
    setMsg('Wi-Fi scan error: '+e,true);
  }).finally(function(){
    btn.disabled=false;
    btn.textContent='Scan for Wi-Fi Networks';
  });
}

function stopWifiStatusPoll(){
  if(wifiPollTimer){clearInterval(wifiPollTimer);wifiPollTimer=null;}
}

function setWifiBusy(busy){
  var btn=$('wifiSubmitBtn');
  if(!btn)return;
  btn.disabled=busy;
  btn.textContent=busy?'Connecting & Verifying...':'Connect & Save Wi-Fi';
}

function startWifiStatusPoll(targetSsid){
  stopWifiStatusPoll();
  wifiPollStartedAt=Date.now();
  setWifiBusy(true);
  var checkOnce=function(){
    fetch('/api/setup/wifi/status',{cache:'no-store'}).then(function(r){return r.json();}).then(function(s){
      if(s.state==='connecting'){
        updateWifiStatusBanner('connecting',s.ssid||targetSsid,'',0,'',false);
        return;
      }
      stopWifiStatusPoll();
      setWifiBusy(false);
      if(s.state==='connected'&&s.wifiConnected){
        $('wifiPass').value='';
        updateWifiStatusBanner('connected',s.activeSsid||s.ssid||targetSsid,s.ip,s.rssi,'',true);
        setMsg('Wi-Fi connected to "'+(s.activeSsid||s.ssid||targetSsid)+'"! Assigned IP: http://'+s.ip+'/ — Switching display to Dashboard.',false);
        $('subtitle').textContent='ESP32 http://'+s.ip+'/ | Wi-Fi '+(s.activeSsid||s.ssid||targetSsid)+' ('+s.rssi+' dBm)';
        $('espInfo').textContent=$('espInfo').textContent.replace(' | SETUP MODE','');
        return;
      }
      var errTxt=s.error||('Could not connect to "'+(s.ssid||targetSsid)+'". Check password and try again.');
      updateWifiStatusBanner('failed',s.ssid||targetSsid,s.ip,s.rssi,errTxt,!!s.wifiConnected);
      setMsg(errTxt,true);
      $('wifiPass').focus();
    }).catch(function(){
      if(Date.now()-wifiPollStartedAt>26000){
        stopWifiStatusPoll();
        setWifiBusy(false);
        updateWifiStatusBanner('failed',targetSsid,'',0,'Lost contact with Setup Hotspot while verifying. Check the 480x480 screen for either the new LAN IP or Setup retry prompt.',false);
        setMsg('Could not confirm Wi-Fi status from this browser. Check the ESP32 screen — if it failed, stay on MinerDash-Setup and retry.',true);
      }else{
        updateWifiStatusBanner('connecting',targetSsid,'',0,'',false);
      }
    });
  };
  wifiPollTimer=setInterval(checkOnce,1200);
  setTimeout(checkOnce,900);
}

function saveWifi(ev){
  ev.preventDefault();
  var ssid=$('wifiSsid').value.trim();
  var pass=$('wifiPass').value;
  if(!ssid){setMsg('Please enter a Wi-Fi SSID.',true);return;}
  setWifiBusy(true);
  updateWifiStatusBanner('connecting',ssid,'',0,'',false);
  setMsg('Testing Wi-Fi connection to "'+ssid+'"... Staying on Setup until confirmed.',false);
  fetch('/api/setup/wifi',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ssid:ssid,password:pass})
  }).then(function(r){return r.json();}).then(function(res){
    if(!res.ok){
      setWifiBusy(false);
      updateWifiStatusBanner('failed',ssid,'',0,res.error||'Failed to start Wi-Fi check.',wifiConfirmed);
      setMsg(res.error||'Failed to start Wi-Fi check.',true);
      return;
    }
    startWifiStatusPoll(ssid);
  }).catch(function(e){
    setWifiBusy(false);
    updateWifiStatusBanner('failed',ssid,'',0,'Request failed: '+e,wifiConfirmed);
    setMsg('Wi-Fi save error: '+e,true);
  });
}

function addDevice(ev){
  ev.preventDefault();
  var name=$('newName').value.trim();
  var host=$('newHost').value.trim();
  var type=$('newType').value;
  if(!name||!host){setMsg('Please enter both a device name and IP address.',true);return;}
  setMsg('Adding '+name+'...',false);
  fetch('/api/setup/device/add',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:name,host:host,type:type})
  }).then(function(r){return r.json();}).then(function(res){
    if(!res.ok){setMsg(res.error||'Could not add device.',true);return;}
    $('newName').value='';
    $('newHost').value='';
    setMsg('Added '+name+' ('+res.host+').',false);
    loadSetup();
  }).catch(function(e){setMsg('Add error: '+e,true);});
}

function resetAllDevices(){
  if(!confirm('Send POST /api/system/restart to ALL enabled mining devices right now?'))return;
  setMsg('Sending restart command to all devices...',false);
  fetch('/api/restart?target=all',{method:'POST'}).then(function(r){return r.json();}).then(function(res){
    if(res.ok){
      setMsg('Restart command sent to '+(res.restarted||0)+' / '+(res.total||0)+' devices.',false);
    }else{
      setMsg('Restarted '+(res.restarted||0)+' / '+(res.total||0)+' devices (some may be offline).',true);
    }
    setTimeout(loadSetup,1500);
  }).catch(function(e){setMsg('Reset all error: '+e,true);});
}

loadSetup();
</script>
</body>
</html>)rawliteral";

static void initWebServer() {
  if (!ENABLE_WEB_SERVER || webServerStarted) return;

  webServer.on("/", HTTP_GET, []() {
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    if (rtSetupMode || pendingSetupExit || WiFi.status() != WL_CONNECTED) {
      webServer.send_P(200, "text/html; charset=utf-8", WEB_SETUP_HTML);
      return;
    }
    webServer.send_P(200, "text/html; charset=utf-8", WEB_INDEX_HTML);
  });

  webServer.on("/setup", HTTP_GET, []() {
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    webServer.send_P(200, "text/html; charset=utf-8", WEB_SETUP_HTML);
  });

  webServer.on("/api/stats", HTTP_GET, []() {
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    String json = buildStatsJson(true);
    webServer.send(200, "application/json", json);
  });

  webServer.on("/api/setup", HTTP_GET, []() {
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    String json = buildSetupJson();
    webServer.send(200, "application/json", json);
  });

  webServer.on("/api/setup/display", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String newTitle = sanitizeLabelInput(readJsonText(doc["dashboardTitle"], ""),
                                         rtFactoryClean ? "My Dashboard" : DASHBOARD_TITLE_DEFAULT);
    int newTimeout = (int)rtScreenTimeoutMin;
    if (!doc["screenTimeoutMinutes"].isNull()) {
      newTimeout = (int)lroundf(readJsonFloat(doc["screenTimeoutMinutes"], (float)rtScreenTimeoutMin));
    }
    if (newTimeout < 0) newTimeout = 0;
    if (newTimeout > 1440) newTimeout = 1440;

    rtDashboardTitle = newTitle;
    rtScreenTimeoutMin = (uint16_t)newTimeout;
    if (!doc["displayRotation"].isNull()) {
      uint16_t newRot = normalizeRotDeg((int)lroundf(readJsonFloat(doc["displayRotation"], (float)rtRotationDeg)));
      if (newRot != rtRotationDeg) {
        rtRotationDeg = newRot;
        pendingApplyRotation = true;
      }
    }
    saveRuntimeConfig();
    pendingWakeScreen = true;

    String resp = "{\\"ok\\":true,\\"dashboardTitle\\":";
    appendJsonEscaped(resp, rtDashboardTitle.c_str());
    char tBuf[80];
    snprintf(tBuf, sizeof(tBuf), ",\\"screenTimeoutMinutes\\":%u,\\"displayRotation\\":%u}",
             (unsigned)rtScreenTimeoutMin, (unsigned)rtRotationDeg);
    resp += tBuf;
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/rotate", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String dir = readJsonText(doc["direction"], "");
    dir.toLowerCase();
    uint16_t nextRot = rtRotationDeg;
    if (dir == "cw" || dir == "clockwise") {
      nextRot = stepRotation90(rtRotationDeg, true);
    } else if (dir == "ccw" || dir == "anticlockwise" || dir == "anti-clockwise" || dir == "counterclockwise") {
      nextRot = stepRotation90(rtRotationDeg, false);
    } else if (!doc["rotation"].isNull()) {
      nextRot = normalizeRotDeg((int)lroundf(readJsonFloat(doc["rotation"], (float)rtRotationDeg)));
    } else {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Specify direction ('cw' or 'ccw') or rotation\\"}");
      return;
    }
    rtRotationDeg = nextRot;
    saveRuntimeConfig();
    pendingApplyRotation = true;
    pendingWakeScreen = true;

    char resp[96];
    snprintf(resp, sizeof(resp), "{\\"ok\\":true,\\"displayRotation\\":%u}", (unsigned)rtRotationDeg);
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/ap-ip", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String rawIp = readJsonText(doc["setupApIp"], "");
    IPAddress checkIp;
    if (!checkIp.fromString(sanitizeHostInput(rawIp)) || checkIp[3] == 0 || checkIp[3] == 255) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Enter a valid host IPv4 address (e.g. 192.168.4.1)\\"}");
      return;
    }
    rtSetupApIp = checkIp.toString();
    saveRuntimeConfig();
    String resp = "{\\"ok\\":true,\\"setupApIp\\":";
    appendJsonEscaped(resp, rtSetupApIp.c_str());
    resp += "}";
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/factory-reset", HTTP_POST, []() {
    String requestedIp = rtSetupApIp;
    if (webServer.hasArg("plain")) {
      JsonDocument doc;
      if (!deserializeJson(doc, webServer.arg("plain"))) {
        String rawIp = readJsonText(doc["setupApIp"], "");
        if (rawIp.length() > 0) {
          IPAddress checkIp;
          if (!checkIp.fromString(sanitizeHostInput(rawIp)) || checkIp[3] == 0 || checkIp[3] == 255) {
            webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Enter a valid host IPv4 address (e.g. 192.168.4.1)\\"}");
            return;
          }
          requestedIp = checkIp.toString();
        }
      }
    }
    factoryResetToSetupMode(requestedIp);
    pendingEspReboot = true;
    pendingEspRebootAt = millis() + 900;
    String resp = "{\\"ok\\":true,\\"apSsid\\":";
    appendJsonEscaped(resp, SETUP_AP_SSID);
    resp += ",\\"apIp\\":";
    appendJsonEscaped(resp, rtSetupApIp.c_str());
    resp += "}";
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/wake", HTTP_ANY, []() {
    pendingWakeScreen = true;
    lastActivityMs = millis();
    webServer.send(200, "application/json", "{\\"ok\\":true,\\"screenBlanked\\":false}");
  });

  webServer.on("/api/setup/wifi/status", HTTP_GET, []() {
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    webServer.send(200, "application/json", buildWifiStatusJson());
  });

  webServer.on("/api/setup/wifi", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String newSsid = readJsonText(doc["ssid"], "");
    newSsid.trim();
    if (newSsid.length() == 0 || newSsid.length() > 32) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"SSID must be 1-32 characters\\"}");
      return;
    }
    String newPass = readJsonText(doc["password"], "");
    String candidatePass = newPass;
    if (candidatePass.length() == 0 && !rtSetupMode && newSsid == rtWifiSsid) {
      candidatePass = rtWifiPass;
    }

    // Snapshot previous working connection (if any) so we can verify before committing
    wifiTestHadPrevConn    = (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0 && !rtSetupMode);
    wifiTestPrevSsid       = rtWifiSsid;
    wifiTestPrevPass       = rtWifiPass;
    wifiTestSsid           = newSsid;
    wifiTestPass           = candidatePass;
    wifiTestState          = WIFI_TEST_CONNECTING;
    wifiTestIp             = "";
    wifiTestRssi           = 0;
    wifiTestError          = "";
    pendingSetupExit       = false;
    pendingWifiTestStart   = true;
    pendingWifiTestStartAt = millis() + 250; // Flush HTTP 200 before WiFi.begin() switches radio channel

    String resp = "{\\"ok\\":true,\\"state\\":\\"connecting\\",\\"ssid\\":";
    appendJsonEscaped(resp, wifiTestSsid.c_str());
    resp += "}";
    webServer.sendHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/device", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String id   = readJsonText(doc["id"], "");
    String host = sanitizeHostInput(readJsonText(doc["host"], ""));
    String name = sanitizeLabelInput(readJsonText(doc["name"], ""), "Miner");
    String type = readJsonText(doc["type"], "bitaxe");
    bool enabled = true;
    if (!doc["enabled"].isNull() && doc["enabled"].is<bool>()) {
      enabled = doc["enabled"].as<bool>();
    }

    if (host.length() == 0) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid IP address or host\\"}");
      return;
    }

    if (id == "bitaxe") {
      rtBitaxeHost = host;
      rtBitaxeLabel = name;
      rtBitaxeType = (type == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
      rtBitaxeEnabled = enabled;
      miner.preferSystemInfo = false;
      saveRuntimeConfig();
      if (isBitaxeActive()) fetchBitaxeInfo();
      drawCurrentScreen();
    } else if (id == "nerdqaxe") {
      rtNerdqaxeHost = host;
      rtNerdqaxeLabel = name;
      rtNerdqaxeType = (type == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
      rtNerdqaxeEnabled = enabled;
      nerdqaxe.preferSystemInfo = false;
      saveRuntimeConfig();
      if (isNerdqaxeActive()) fetchNerdQaxeInfo();
      drawCurrentScreen();
    } else if (id.startsWith("extra")) {
      int idx = id.substring(5).toInt();
      if (idx < 0 || idx >= MAX_EXTRA_DEVICES || !extraDevices[idx].used) {
        webServer.send(404, "application/json", "{\\"ok\\":false,\\"error\\":\\"Device not found\\"}");
        return;
      }
      extraDevices[idx].name    = name;
      extraDevices[idx].host    = host;
      extraDevices[idx].type    = (type == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
      extraDevices[idx].enabled = enabled;
      extraDevices[idx].data.preferSystemInfo = false;
      saveRuntimeConfig();
      if (extraDevices[idx].enabled) {
        if (extraDevices[idx].type == "nerdqaxe") {
          fetchNerdQaxeFromHost(extraDevices[idx].host.c_str(), extraDevices[idx].data, false);
        } else {
          fetchBitaxeFromHost(extraDevices[idx].host.c_str(), extraDevices[idx].data);
        }
      }
      drawCurrentScreen();
    } else {
      webServer.send(404, "application/json", "{\\"ok\\":false,\\"error\\":\\"Unknown device id\\"}");
      return;
    }

    String resp = "{\\"ok\\":true,\\"host\\":";
    appendJsonEscaped(resp, host.c_str());
    resp += "}";
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/device/add", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String host = sanitizeHostInput(readJsonText(doc["host"], ""));
    String name = sanitizeLabelInput(readJsonText(doc["name"], ""), "New Miner");
    String type = readJsonText(doc["type"], "bitaxe");
    String cleanType = (type == "nerdqaxe") ? "nerdqaxe" : "bitaxe";
    if (host.length() == 0) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Please enter a valid IP address\\"}");
      return;
    }

    // Fill primary touchscreen display slots first if empty (e.g. after a Factory Reset)
    if (rtBitaxeHost.length() == 0) {
      rtBitaxeHost    = host;
      rtBitaxeLabel   = name;
      rtBitaxeType    = cleanType;
      rtBitaxeEnabled = true;
      miner           = MinerTelemetry();
      saveRuntimeConfig();
      if (!rtSetupMode) fetchBitaxeInfo();
      drawCurrentScreen();
    } else if (rtNerdqaxeHost.length() == 0) {
      rtNerdqaxeHost    = host;
      rtNerdqaxeLabel   = name;
      rtNerdqaxeType    = cleanType;
      rtNerdqaxeEnabled = true;
      nerdqaxe          = MinerTelemetry();
      saveRuntimeConfig();
      if (!rtSetupMode) fetchNerdQaxeInfo();
      drawCurrentScreen();
    } else {
      int slot = -1;
      for (int i = 0; i < MAX_EXTRA_DEVICES; i++) {
        if (!extraDevices[i].used) { slot = i; break; }
      }
      if (slot < 0) {
        webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Maximum of 6 devices reached\\"}");
        return;
      }
      extraDevices[slot] = ExtraMinerDevice();
      extraDevices[slot].used    = true;
      extraDevices[slot].enabled = true;
      extraDevices[slot].name    = name;
      extraDevices[slot].host    = host;
      extraDevices[slot].type    = cleanType;
      saveRuntimeConfig();

      if (!rtSetupMode) {
        if (extraDevices[slot].type == "nerdqaxe") {
          fetchNerdQaxeFromHost(extraDevices[slot].host.c_str(), extraDevices[slot].data, false);
        } else {
          fetchBitaxeFromHost(extraDevices[slot].host.c_str(), extraDevices[slot].data);
        }
      }
      drawCurrentScreen();
    }

    String resp = "{\\"ok\\":true,\\"host\\":";
    appendJsonEscaped(resp, host.c_str());
    resp += "}";
    webServer.send(200, "application/json", resp);
  });

  webServer.on("/api/setup/device/delete", HTTP_POST, []() {
    if (!webServer.hasArg("plain")) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Missing JSON body\\"}");
      return;
    }
    JsonDocument doc;
    if (deserializeJson(doc, webServer.arg("plain"))) {
      webServer.send(400, "application/json", "{\\"ok\\":false,\\"error\\":\\"Invalid JSON\\"}");
      return;
    }
    String id = readJsonText(doc["id"], "");
    if (id == "bitaxe") {
      rtBitaxeHost    = "";
      rtBitaxeLabel   = "";
      rtBitaxeEnabled = false;
      miner           = MinerTelemetry();
      if (currentScreen == SCREEN_BITAXE) {
        currentScreen = SCREEN_COMBINED;
        lastDashboardTab = SCREEN_COMBINED;
      }
      saveRuntimeConfig();
      drawCurrentScreen();
      webServer.send(200, "application/json", "{\\"ok\\":true}");
      return;
    }
    if (id == "nerdqaxe") {
      rtNerdqaxeHost    = "";
      rtNerdqaxeLabel   = "";
      rtNerdqaxeEnabled = false;
      nerdqaxe          = MinerTelemetry();
      if (currentScreen == SCREEN_NERDQAXE) {
        currentScreen = SCREEN_COMBINED;
        lastDashboardTab = SCREEN_COMBINED;
      }
      saveRuntimeConfig();
      drawCurrentScreen();
      webServer.send(200, "application/json", "{\\"ok\\":true}");
      return;
    }
    if (!id.startsWith("extra")) {
      webServer.send(404, "application/json", "{\\"ok\\":false,\\"error\\":\\"Unknown device id\\"}");
      return;
    }
    int idx = id.substring(5).toInt();
    if (idx < 0 || idx >= MAX_EXTRA_DEVICES || !extraDevices[idx].used) {
      webServer.send(404, "application/json", "{\\"ok\\":false,\\"error\\":\\"Device not found\\"}");
      return;
    }
    for (int i = idx; i < MAX_EXTRA_DEVICES - 1; i++) {
      extraDevices[i] = extraDevices[i + 1];
    }
    extraDevices[MAX_EXTRA_DEVICES - 1] = ExtraMinerDevice();
    saveRuntimeConfig();
    drawCurrentScreen();
    webServer.send(200, "application/json", "{\\"ok\\":true}");
  });

  webServer.on("/api/restart", HTTP_POST, []() {
    String target = webServer.hasArg("target") ? webServer.arg("target") : String("bitaxe");
    if (target == "all") {
      int total = 0;
      int okCount = restartAllMiners(total);
      drawCurrentScreen();
      char buf[96];
      snprintf(buf, sizeof(buf), "{\\"ok\\":%s,\\"restarted\\":%d,\\"total\\":%d}",
               (okCount > 0 && okCount == total) ? "true" : "false", okCount, total);
      webServer.send(okCount > 0 ? 200 : 502, "application/json", buf);
      return;
    }

    bool ok = false;
    if (target == "nerdqaxe") {
      ok = sendMinerRestart(RESTART_NERDQAXE);
    } else if (target.startsWith("extra")) {
      int idx = target.substring(5).toInt();
      if (idx >= 0 && idx < MAX_EXTRA_DEVICES && extraDevices[idx].used) {
        ok = sendRestartToHost(extraDevices[idx].host.c_str(), extraDevices[idx].name.c_str(), extraDevices[idx].data);
      }
    } else {
      ok = sendMinerRestart(RESTART_BITAXE);
    }
    drawCurrentScreen();
    webServer.send(ok ? 200 : 502, "application/json", ok ? "{\\"ok\\":true}" : "{\\"ok\\":false}");
  });

  webServer.on("/api/scan", HTTP_POST, []() {
    runWifiScan();
    String json = buildStatsJson(false);
    webServer.send(200, "application/json", json);
  });

  webServer.on("/api/debug/nerdqaxe", HTTP_GET, []() {
    String dbg;
    dbg.reserve(640);
    char numBuf[128];
    String cfgUrl = getNerdqaxeInfoUrl();
    dbg += "{\\"configuredUrl\\":"; appendJsonEscaped(dbg, cfgUrl.c_str());
    dbg += ",\\"lastUrl\\":";        appendJsonEscaped(dbg, nerdqaxeLastUrl.c_str());
    snprintf(numBuf, sizeof(numBuf), ",\\"httpCode\\":%d,\\"bytes\\":%u,\\"online\\":%s",
             nerdqaxeLastHttpCode, (unsigned)nerdqaxeLastBytes, nerdqaxe.online ? "true" : "false");
    dbg += numBuf;
    dbg += ",\\"lastError\\":";      appendJsonEscaped(dbg, nerdqaxe.lastError.c_str());
    dbg += ",\\"preview\\":";        appendJsonEscaped(dbg, nerdqaxeRawPreview.c_str());
    dbg += "}";
    webServer.send(200, "application/json", dbg);
  });

  webServer.begin();
  webServerStarted = true;
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[WEB] Built-in fleet stats dashboard live at: http://%s/\\n",
                  WiFi.localIP().toString().c_str());
    Serial.printf("[WEB] Setup page live at: http://%s/setup\\n",
                  WiFi.localIP().toString().c_str());
    Serial.printf("[WEB] JSON API endpoint: http://%s/api/stats\\n",
                  WiFi.localIP().toString().c_str());
  } else {
    Serial.printf("[WEB] Web server started on port %u (waiting for Wi-Fi)\\n",
                  (unsigned)WEB_SERVER_PORT);
  }
  Serial.flush();
}

// --- Optional Cloud Backend Telemetry Push ---
static void pushTelemetryToBackend() {
  if (TELEMETRY_BACKEND_URL[0] == '\\0') return;
  if (WiFi.status() != WL_CONNECTED) return;

  String payload = buildStatsJson(false);
  HTTPClient http;
  http.useHTTP10(true);
  http.setConnectTimeout(3000);
  http.setTimeout(4000);

  bool began = false;
  if (strncmp(TELEMETRY_BACKEND_URL, "https://", 8) == 0) {
    WiFiClientSecure secClient;
    secClient.setInsecure();
    began = http.begin(secClient, TELEMETRY_BACKEND_URL);
    if (began) {
      http.addHeader("Content-Type", "application/json");
      if (TELEMETRY_INGEST_TOKEN[0] != '\\0') {
        http.addHeader("X-Ingest-Token", TELEMETRY_INGEST_TOKEN);
      }
      int code = http.POST(payload);
      Serial.printf("[SYNC] Cloud push HTTPS -> HTTP %d\\n", code);
      http.end();
    }
  } else {
    WiFiClient plainClient;
    began = http.begin(plainClient, TELEMETRY_BACKEND_URL);
    if (began) {
      http.addHeader("Content-Type", "application/json");
      if (TELEMETRY_INGEST_TOKEN[0] != '\\0') {
        http.addHeader("X-Ingest-Token", TELEMETRY_INGEST_TOKEN);
      }
      int code = http.POST(payload);
      Serial.printf("[SYNC] Cloud push HTTP -> HTTP %d\\n", code);
      http.end();
    }
  }
  if (!began) {
    Serial.println("[SYNC] Cloud push http.begin() failed");
  }
}

static void serviceWifiConnectionTest(uint32_t now) {
  // 1. Deferred start (~250ms after POST /api/setup/wifi) so HTTP 200 flushes before radio switches channel
  if (pendingWifiTestStart && (int32_t)(now - pendingWifiTestStartAt) >= 0) {
    pendingWifiTestStart = false;
    pendingSetupExit     = false;
    if (!setupApActive) {
      startSetupAccessPoint();
    }
    WiFi.persistent(false);
    WiFi.mode(WIFI_AP_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false, false);
    delay(60);
    Serial.printf("[WIFI-SETUP] Verifying Wi-Fi connection to '%s'...\\n", wifiTestSsid.c_str());
    WiFi.begin(wifiTestSsid.c_str(), wifiTestPass.c_str());
    wifiTestStartedAt   = millis();
    lastWifiTestCheckMs = wifiTestStartedAt;
    drawCurrentScreen();
    return;
  }

  // 2. Active non-blocking verification polling (keeps SoftAP & WebServer responsive)
  if (wifiTestState == WIFI_TEST_CONNECTING && !pendingWifiTestStart) {
    if ((int32_t)(now - lastWifiTestCheckMs) < 200) return;
    lastWifiTestCheckMs = now;

    wl_status_t st = WiFi.status();
    uint32_t elapsed = now - wifiTestStartedAt;

    if (st == WL_CONNECTED && WiFi.localIP()[0] != 0) {
      wifiTestState     = WIFI_TEST_CONNECTED;
      wifiTestIp        = WiFi.localIP().toString();
      wifiTestRssi      = WiFi.RSSI();
      wifiTestError     = "";
      rtWifiSsid        = wifiTestSsid;
      rtWifiPass        = wifiTestPass;
      rtSetupMode       = false;
      wifiEverConnected = true;
      WiFi.setAutoReconnect(true);
      saveRuntimeConfig();

      Serial.printf("[WIFI-SETUP] CONFIRMED connected to '%s' — IP: %s (RSSI: %d dBm)\\n",
                    rtWifiSsid.c_str(), wifiTestIp.c_str(), wifiTestRssi);
      // Keep Setup AP alive briefly (7s) so /setup receives the confirmed IP JSON before handoff
      pendingSetupExit   = true;
      pendingSetupExitAt = millis() + 7000;
      drawSetupModeScreen();
      presentDisplay();
      return;
    }

    bool hardFail = (elapsed >= 3000 && st == WL_NO_SSID_AVAIL) ||
                    (elapsed >= 2500 && st == WL_CONNECT_FAILED);
    bool timedOut = (elapsed >= WIFI_TEST_TIMEOUT_MS);

    if (hardFail || timedOut) {
      WiFi.disconnect(false, false);
      wifiTestState = WIFI_TEST_FAILED;
      wifiTestIp    = "";
      if (st == WL_NO_SSID_AVAIL) {
        wifiTestError = "Network '" + wifiTestSsid + "' not found. Make sure it is a 2.4 GHz Wi-Fi network.";
      } else if (st == WL_CONNECT_FAILED) {
        wifiTestError = "Authentication failed for '" + wifiTestSsid + "'. Check the Wi-Fi password and try again.";
      } else {
        wifiTestError = "Could not connect to '" + wifiTestSsid + "' within 15s. Check password and 2.4 GHz signal.";
      }

      Serial.printf("[WIFI-SETUP] FAILED (%d): %s — staying on Setup page\\n", (int)st, wifiTestError.c_str());

      // If switching from a previously working LAN Wi-Fi, try restoring it so browser stays reachable on /setup
      bool restoredPrev = false;
      if (wifiTestHadPrevConn && wifiTestPrevSsid.length() > 0 && wifiTestPrevSsid != wifiTestSsid) {
        Serial.printf("[WIFI-SETUP] Restoring previous Wi-Fi '%s'...\\n", wifiTestPrevSsid.c_str());
        WiFi.setAutoReconnect(true);
        WiFi.begin(wifiTestPrevSsid.c_str(), wifiTestPrevPass.c_str());
        uint32_t rStart = millis();
        while (WiFi.status() != WL_CONNECTED && millis() - rStart < 6000) {
          webServer.handleClient();
          delay(100);
        }
        if (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0) {
          restoredPrev = true;
          wifiTestError += " Restored previous Wi-Fi '" + wifiTestPrevSsid + "'.";
        } else {
          WiFi.disconnect(false, false);
        }
      }

      if (!restoredPrev) {
        rtSetupMode = true;
        if (!setupApActive) {
          startSetupAccessPoint();
        }
      }
      drawCurrentScreen();
      return;
    }
  }

  // 3. Finalize transition out of Setup Mode once the 7s confirmation window completes
  if (pendingSetupExit && (int32_t)(now - pendingSetupExitAt) >= 0) {
    pendingSetupExit = false;
    if (WiFi.status() == WL_CONNECTED && WiFi.localIP()[0] != 0) {
      if (setupApActive) {
        WiFi.softAPdisconnect(true);
        WiFi.mode(WIFI_STA);
        setupApActive = false;
        Serial.println("[SETUP AP] Shut down Setup Hotspot — now running on confirmed Wi-Fi");
      }
      rtSetupMode      = false;
      currentScreen    = SCREEN_COMBINED;
      lastDashboardTab = SCREEN_COMBINED;
      lastActivityMs   = millis();
      drawCurrentScreen();
      pollAllMiners();
      drawCurrentScreen();
      pushTelemetryToBackend();
    } else {
      // Safety net: if Wi-Fi dropped before handoff, stay on Setup Mode
      rtSetupMode   = true;
      wifiTestState = WIFI_TEST_FAILED;
      wifiTestError = "Wi-Fi dropped before handoff — please reconnect on Setup.";
      if (!setupApActive) startSetupAccessPoint();
      drawCurrentScreen();
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(250);
  Serial.println("\\n========================================");
  Serial.printf("ESP32-4848S040C_I Miner Dashboard v%s\\n", FIRMWARE_VERSION);
  Serial.printf("[SYS] Free Heap: %u B | Free PSRAM: %u B\\n",
                (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getFreePsram());
  Serial.println("========================================");
  Serial.flush();

  // 0. Load NVS runtime Wi-Fi & device overrides BEFORE Wi-Fi/Display init
  loadRuntimeConfig();

  // 1. Connect Wi-Fi BEFORE starting RGB LCD DMA (stays in Setup Mode if connection fails)
  connectConfiguredWifi(true);

  // 2. Initialize ST7701S 480x480 RGB Panel & Backlight (GPIO 38)
  initDisplay();

  // 3. Initialize GT911 Capacitive Touch (SDA=19, SCL=45) AFTER display/backlight power-up
  gt911Init();

  // 4. Start Built-In LAN Web Stats Dashboard (Port 80)
  initWebServer();

  // 5. Initial Screen Render (Setup Mode AP instructions OR Live Fleet Dashboard)
  if (rtSetupMode) {
    Serial.println("[UI] Drawing First-Time Setup Mode screen...");
    Serial.flush();
    drawCurrentScreen();
  } else {
    Serial.println("[UI] Drawing initial combined dashboard...");
    Serial.flush();
    drawCurrentScreen();
    pollAllMiners();
    drawCurrentScreen();
    pushTelemetryToBackend();
  }
  lastPollMs = millis();
  lastBackendPushMs = millis();
  lastActivityMs = millis();

  Serial.println("[SYS] Setup complete — entering main loop");
  Serial.flush();
}

static void serviceTouch(uint32_t now) {
  if (rtSetupMode || pendingSetupExit) return;
  int16_t tx = 0, ty = 0;
  if (screenBlanked) {
    // During first 400ms after blanking, drain any lingering release frame without waking
    if (now - screenBlankedAtMs <= 400) {
      gt911ReadTouch(tx, ty, true);
      return;
    }
    if (gt911ReadTouch(tx, ty, true)) {
      Serial.printf("[TOUCH] Wake tap detected at x=%d y=%d\\n", tx, ty);
      wakeScreen(false);
    }
    return;
  }

  if ((int32_t)(now - lastTouchMs) > 320 && gt911ReadTouch(tx, ty, false)) {
    lastTouchMs = now;
    lastActivityMs = now;
    handleTouch(tx, ty);
  }
}

void loop() {
  uint32_t now = millis();

  // 0. Service Built-In LAN Web Backend (http://<esp32-ip>/ & /setup)
  if (webServerStarted) {
    webServer.handleClient();
  }

  // 0a. Execute deferred runtime display rotation & web wake/redraw cleanly on main loop
  if (pendingApplyRotation) {
    pendingApplyRotation = false;
    applyDisplayRotation(rtRotationDeg);
    pendingWakeScreen = true;
  }
  if (pendingWakeScreen) {
    pendingWakeScreen = false;
    wakeScreen(true);
    now = millis(); // Refresh now after wakeScreen() so unsigned subtraction never underflows!
  }

  // 0b. Deferred ESP32 reboot after Factory Reset via /setup
  if (pendingEspReboot && now >= pendingEspRebootAt) {
    Serial.println("[SYS] Rebooting ESP32...");
    Serial.flush();
    delay(100);
    ESP.restart();
  }

  // 0c. Service non-blocking Wi-Fi verification & Setup Mode handoff
  serviceWifiConnectionTest(now);

  // While in First-Time Setup Hotspot mode or completing verified handoff, keep screen awake & web server responsive
  if (rtSetupMode || pendingSetupExit) {
    handleSerialCommands();
    delay(5);
    return;
  }

  // 1. Poll GT911 Capacitive Touch (first tap wakes blanked display without triggering buttons)
  now = millis();
  serviceTouch(now);

  // 1b. Blank display after configured inactivity minutes (0 = never blank; signed delta prevents underflow!)
  uint32_t blankTimeoutMs = (uint32_t)rtScreenTimeoutMin * 60000UL;
  if (!screenBlanked && blankTimeoutMs > 0) {
    now = millis();
    if ((int32_t)(now - lastActivityMs) >= (int32_t)blankTimeoutMs) {
      blankScreen();
    }
  }

  // 2. Auto-Reconnect Wi-Fi every 15s if disconnected
  if (WiFi.status() != WL_CONNECTED && (now - lastWifiRetryMs > 15000)) {
    lastWifiRetryMs = now;
    connectConfiguredWifi();
    drawCurrentScreen();
  }

  // 3. Staggered Fleet Telemetry Polling (1 miner per tick so quick taps & /setup respond immediately)
  bool onDashTab = (currentScreen == SCREEN_COMBINED ||
                    currentScreen == SCREEN_BITAXE ||
                    currentScreen == SCREEN_NERDQAXE);
  int enabledCount = getEnabledMinerCount();
  uint32_t stepIntervalMs = max((uint32_t)800, POLL_INTERVAL_MS / (uint32_t)max(1, enabledCount));
  if (onDashTab && (now - lastPollMs >= stepIntervalMs)) {
    lastPollMs = now;
    pollNextMinerStep();
    drawCurrentScreen();
    serviceTouch(millis());
  }

  // 4. Optional Remote Cloud Backend Telemetry Push
  if (TELEMETRY_BACKEND_URL[0] != '\\0' && (now - lastBackendPushMs >= TELEMETRY_PUSH_INTERVAL_MS)) {
    lastBackendPushMs = now;
    pushTelemetryToBackend();
  }

  // 5. Handle USB Serial Console Commands
  handleSerialCommands();
  delay(5);
}
`;
}

export function generatePlatformioIni(): string {
  return `; PlatformIO Project Configuration for ESP32-4848S040C_I
; Board: Guition / Sunton 4.0" 480x480 IPS RGB (ESP32-S3-WROOM-1-N16R8)
; Uses pioarduino 53.03.12 (Arduino-ESP32 Core 3.1.x / ESP-IDF 5.3) required by Arduino_GFX v1.5.5+

[env:esp32-4848s040c]
platform = https://github.com/pioarduino/platform-espressif32/releases/download/53.03.12/platform-espressif32.zip
board = esp32-s3-devkitc-1
framework = arduino

; 16MB Flash + 8MB OPI PSRAM (Required for 480x480 RGB framebuffer)
board_build.arduino.memory_type = qio_opi
board_build.flash_mode = qio
board_build.psram_type = opi
board_upload.flash_size = 16MB
board_upload.maximum_size = 16777216
board_build.partitions = default_16MB.csv

monitor_speed = 115200
monitor_filters = esp32_exception_decoder
upload_speed = 460800

build_flags =
  -DBOARD_HAS_PSRAM
  -DARDUINO_USB_CDC_ON_BOOT=0
  -DCORE_DEBUG_LEVEL=1

lib_deps =
  moononournation/GFX Library for Arduino @ ^1.5.5
  bblanchon/ArduinoJson @ ^7.3.0
`;
}

export function generateFlashSh(config: FirmwareConfig): string {
  const ver = normalizeVersion(config.firmwareVersion);
  return `#!/usr/bin/env bash
set -e

echo "============================================================"
echo " Compiling & Flashing ESP32-4848S040C_I v${ver} (PlatformIO)"
echo "============================================================"

if command -v git >/dev/null 2>&1 && [ ! -d ".git" ]; then
  echo "Initializing local Git repository and tagging v${ver}..."
  git init -b main >/dev/null 2>&1 || git init >/dev/null 2>&1
  git add .
  git -c user.name="Firmware Studio" -c user.email="firmware@local" commit -m "Release v${ver}" >/dev/null 2>&1 || true
  git tag -f "v${ver}" >/dev/null 2>&1 || true
fi

if ! command -v pio >/dev/null 2>&1; then
  echo "PlatformIO CLI ('pio') not found. Installing via pip..."
  python3 -m pip install --upgrade platformio
fi

pio run -e esp32-4848s040c -t upload
echo ""
echo "Flash complete! Opening 115200 baud USB Serial Monitor..."
pio device monitor -b 115200 -e esp32-4848s040c -f esp32_exception_decoder
`;
}

export function generateFlashBat(config: FirmwareConfig): string {
  const ver = normalizeVersion(config.firmwareVersion);
  return `@echo off
setlocal EnableDelayedExpansion
echo ============================================================
echo  Compiling ^& Flashing ESP32-4848S040C_I v${ver} (PlatformIO)
echo ============================================================
echo.

set "PIO_MODE="
set "PIO_EXE="
set "PY_EXE="

REM 1. Check if pio is already on PATH
where pio >nul 2>nul
if !errorlevel! equ 0 (
  set "PIO_MODE=PATH"
  goto :RUN_FLASH
)

REM 2. Check standard PlatformIO / VS Code extension install location
if exist "%USERPROFILE%\\.platformio\\penv\\Scripts\\pio.exe" (
  set "PIO_MODE=EXE"
  set "PIO_EXE=%USERPROFILE%\\.platformio\\penv\\Scripts\\pio.exe"
  goto :RUN_FLASH
)

REM 3. Find a real Python 3 installation (skipping Microsoft Store stub)
call :FIND_PYTHON
if defined PY_EXE goto :INSTALL_PIO

echo Python 3 was not found on this PC.
echo Attempting automatic install via Windows Package Manager ^(winget^)...
where winget >nul 2>nul
if !errorlevel! equ 0 (
  winget install --id Python.Python.3.12 -e --source winget --accept-package-agreements --accept-source-agreements
  call :FIND_PYTHON
)

if not defined PY_EXE (
  echo.
  echo ============================================================
  echo  Python 3 is required for flash.bat
  echo ============================================================
  echo  Option A: Install Python 3.12 from https://www.python.org/downloads/
  echo            ^(check "Add python.exe to PATH" during setup^), then re-run flash.bat.
  echo  Option B: No Python needed - open arduino\\bitaxe_4848s040c\\bitaxe_4848s040c.ino
  echo            in Arduino IDE 2.x and click Upload.
  echo.
  pause
  exit /b 1
)

:INSTALL_PIO
echo Found Python: !PY_EXE!
echo Checking / installing PlatformIO Core...
"!PY_EXE!" -m platformio --version >nul 2>nul
if !errorlevel! neq 0 (
  "!PY_EXE!" -m pip install --user --upgrade pip platformio
  if !errorlevel! neq 0 (
    echo Failed to install PlatformIO via pip.
    pause
    exit /b 1
  )
)
set "PIO_MODE=PY"

:RUN_FLASH
REM 4. Use a short PlatformIO core path (C:\pio) to prevent Windows 260-char MAX_PATH errors
if not defined PLATFORMIO_CORE_DIR (
  if not exist "C:\\pio" mkdir "C:\\pio" >nul 2>nul
  if exist "C:\\pio" (
    set "PLATFORMIO_CORE_DIR=C:\\pio"
    echo Using short PlatformIO cache path: C:\\pio ^(avoids Windows long-path errors^)
  )
)

REM 5. Ensure Git is on PATH (required by pioarduino Core 3.x platform & repo versioning)
call :ENSURE_GIT
if !errorlevel! neq 0 (
  echo.
  echo Git is required by the ESP32 Core 3.x PlatformIO platform.
  echo Install Git from https://git-scm.com/download/win and re-run flash.bat.
  pause
  exit /b 1
)

REM 6. Initialize local Git version control & tag v${ver} if not yet a repo
if not exist ".git" (
  echo Initializing local Git repository and tagging v${ver}...
  git init -b main >nul 2>nul || git init >nul 2>nul
  git add . >nul 2>nul
  git -c user.name="Firmware Studio" -c user.email="firmware@local" commit -m "Release v${ver}" >nul 2>nul
  git tag -f "v${ver}" >nul 2>nul
)

echo.
echo Building firmware v${ver} and flashing ESP32-4848S040C_I over USB...
if "!PIO_MODE!"=="PATH" (
  pio run -e esp32-4848s040c -t upload
) else if "!PIO_MODE!"=="EXE" (
  "!PIO_EXE!" run -e esp32-4848s040c -t upload
) else (
  "!PY_EXE!" -m platformio run -e esp32-4848s040c -t upload
)

if !errorlevel! neq 0 (
  echo.
  echo Upload failed. Check:
  echo  1. USB cable supports data ^(not charge-only^) and CH340 driver is installed.
  echo  2. Close any other Serial Monitor using the COM port.
  echo  3. Hold the BOOT button while tapping RESET on the ESP32-4848S040C_I, then retry.
  pause
  exit /b 1
)

echo.
echo Flash complete! Starting 115200 baud USB Serial Monitor...
if "!PIO_MODE!"=="PATH" (
  pio device monitor -b 115200 -e esp32-4848s040c -f esp32_exception_decoder
) else if "!PIO_MODE!"=="EXE" (
  "!PIO_EXE!" device monitor -b 115200 -e esp32-4848s040c -f esp32_exception_decoder
) else (
  "!PY_EXE!" -m platformio device monitor -b 115200 -e esp32-4848s040c -f esp32_exception_decoder
)
pause
exit /b 0

:FIND_PYTHON
for %%P in (
  "%LOCALAPPDATA%\\Programs\\Python\\Python313\\python.exe"
  "%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe"
  "%LOCALAPPDATA%\\Programs\\Python\\Python311\\python.exe"
  "%LOCALAPPDATA%\\Programs\\Python\\Python310\\python.exe"
  "C:\\Python313\\python.exe"
  "C:\\Python312\\python.exe"
  "C:\\Python311\\python.exe"
  "C:\\Program Files\\Python312\\python.exe"
  "C:\\Program Files\\Python311\\python.exe"
) do (
  if exist %%~P (
    set "PY_EXE=%%~P"
    exit /b 0
  )
)
for /f "delims=" %%I in ('py -3 -c "import sys; print(sys.executable)" 2^>nul') do (
  if exist "%%I" (
    set "PY_EXE=%%I"
    exit /b 0
  )
)
for /f "delims=" %%I in ('python -c "import sys; print(sys.executable)" 2^>nul') do (
  echo %%I | findstr /I "WindowsApps" >nul
  if !errorlevel! neq 0 if exist "%%I" (
    set "PY_EXE=%%I"
    exit /b 0
  )
)
exit /b 0

:ENSURE_GIT
where git >nul 2>nul
if !errorlevel! equ 0 exit /b 0

for %%D in (
  "C:\\Program Files\\Git\\cmd"
  "C:\\Program Files (x86)\\Git\\cmd"
  "%LOCALAPPDATA%\\Programs\\Git\\cmd"
) do (
  if exist "%%~D\\git.exe" (
    set "PATH=%%~D;!PATH!"
    exit /b 0
  )
)

echo Git was not found in PATH ^(required by pioarduino ESP32 Core 3.x^).
echo Installing Git automatically via Windows Package Manager ^(winget^)...
where winget >nul 2>nul
if !errorlevel! equ 0 (
  winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
  for %%D in (
    "C:\\Program Files\\Git\\cmd"
    "C:\\Program Files (x86)\\Git\\cmd"
    "%LOCALAPPDATA%\\Programs\\Git\\cmd"
  ) do (
    if exist "%%~D\\git.exe" (
      set "PATH=%%~D;!PATH!"
      exit /b 0
    )
  )
)
where git >nul 2>nul
if !errorlevel! equ 0 exit /b 0
exit /b 1
`;
}

export function generateGitignore(): string {
  return `# PlatformIO build artifacts & local dependencies
.pio/
.vscode/.browse.c_cpp.db*
.vscode/c_cpp_properties.json
.vscode/launch.json
.vscode/ipch

# Compiled firmware binaries
*.bin
*.elf
*.map
*.o
*.d

# OS / editor clutter
.DS_Store
Thumbs.db

# Note: src/config.h contains your local Wi-Fi password.
# Uncomment the line below before pushing to a public Git remote:
# src/config.h
`;
}

export function generateChangelog(config: FirmwareConfig, history: ReleaseRecord[] = []): string {
  const ver = normalizeVersion(config.firmwareVersion);
  const host = normalizeHost(config.bitaxeHost);
  const today = new Date().toISOString().slice(0, 10);

  const lines: string[] = [
    '# Changelog',
    '',
    'All downloadable releases for the **ESP32-4848S040C_I Miner Dashboard** firmware are tracked below.',
    '',
    `## [v${ver}] — ${today}`,
    `- ${config.releaseNotes.trim() || 'Configured release build'}`,
    `- Configured Miners: ${host ? `\`http://${host}/api/system/info\`` : 'Configured via `/setup` web page'} (poll every ${config.pollIntervalSec}s)`,
    `- Configured Wi-Fi SSID: \`${config.wifiSsid || 'Configured via MinerDash-Setup hotspot'}\``,
    `- Display: ST7701S 480×480 RGB565 (rotation ${normalizeRotationDeg(config.rotation)}° CW, backlight ${config.brightness}%) + native I2C GT911 touch`,
    '',
  ];

  const prior = history.filter((item) => normalizeVersion(item.version) !== ver);
  for (const item of prior.slice(0, 10)) {
    lines.push(`## [v${normalizeVersion(item.version)}] — ${item.downloadedAt.slice(0, 10)}`);
    lines.push(`- ${item.notes || 'Archived bundle release'}`);
    lines.push(`- Bundle: \`${item.filename}\``);
    lines.push('');
  }

  lines.push('## Baseline Hardware Releases');
  lines.push('- **v2.0.6**: Added live **Rotate 90° Anti-Clockwise** and **Rotate 90° Clockwise** screen rotation controls on the ESP32 `/setup` page (`POST /api/setup/rotate`, immediately rotating both ST7701S display output and GT911 touch coordinates and persisting `disp_rot` in NVS) as well as in the Studio Config panel and Touchscreen Simulator.');
  lines.push('- **v2.0.5**: Added the firmware version number directly on the 480×480 display Combined dashboard page (top header sub-line and bottom-right footer bar) and matching touchscreen simulator.');
  lines.push('- **v2.0.4**: Added live **Pool Difficulty** (`poolDifficulty` / `stratumDifficulty` / `difficulty`) across all configured devices (Bitaxe/AxeOS/Warpaxe, NerdOs, and extra devices) on the 480×480 touchscreen (Combined & single-miner views), built-in ESP32 port-80 web dashboard cards, and Studio Live Stats backend.');
  lines.push('- **v2.0.3**: Added verified Wi-Fi connection check on Setup (non-blocking 15s test via `/api/setup/wifi/status`; stays in Setup Mode and on `/setup` with live failure feedback on both the 480×480 display and web UI until a Wi-Fi connection and valid IP address are confirmed), added Wi-Fi QR Code provisioning generator in Config, and removed all hardcoded Wi-Fi and miner IP/endpoint presets.');
  lines.push('- **v2.0.2**: Hardened **Factory Reset Display** with a persistent `clean_cfg` NVS flag and atomic single-session NVS reset + read-back verification so compile-time defaults (devices & old dashboard name) can NEVER return after a factory reset (including when flashing over an earlier v2.0.0 reset), resets Main Dashboard Name to `My Dashboard`, and adds `Cache-Control: no-store` headers on `/`, `/setup`, `/api/setup`, and `/api/stats`.');
  lines.push('- **v2.0.1**: Fixed **Factory Reset Display** so it deletes ALL connected devices (including both primary display slots) instead of restoring compile-time defaults on reboot, resets the **Main Dashboard Name** to `My Dashboard`, allows removing any device on `/setup`, and automatically assigns newly added miners to empty touchscreen display slots.');
  lines.push('- **v2.0.0**: Fixed **Wake Screen Now** flash-then-reblank bug (eliminated unsigned `now - lastActivityMs` underflow in `loop()` after web wake and upgraded backlight to clean 20 kHz LEDC PWM with VSYNC settle), renamed miner type dropdown to `NerdOs (/api/v2/dashboard)`, and added **Factory Reset Display (Start From Scratch)** with configurable Setup Wi-Fi Hotspot (`MinerDash-Setup`) default IP address (`192.168.4.1` or custom IPv4) and dedicated touchscreen Setup Mode screen.');
  lines.push('- **v1.2.5**: Fixed short-tap touch-to-wake (GT911 latched `bufferReady` wake + staggered 1-miner-per-tick polling + 5ms loop cadence so quick taps wake instantly without needing a long press), fixed **Wake Screen Now** (`HTTP_ANY /api/wake` with deferred forced backlight wake pulse & redraw), and renamed **Reset All Devices** to **Restart All Devices**.');
  lines.push('- **v1.2.4**: Fixed touch-to-wake on ESP32-4848S040C_I (switched backlight to 1 kHz Core 3.1 LEDC PWM with boost-IC wake kick, moved GT911 init after display power-up at 100 kHz with automatic I2C recovery, and added immediate post-poll touch checks), and added **Display & Panel Settings** on `/setup` to customize the **Main Dashboard Name** and **Screen Blank Timeout (Minutes)** (`0` = always on) persisted in NVS plus a **Wake Screen Now** button.');
  lines.push('- **v1.2.3**: Added 5-minute automatic display blanking (`SCREEN_BLANK_TIMEOUT_MS = 300000`, backlight PWM off + black screen) with touch-to-wake (first tap wakes the screen cleanly without accidentally triggering underlying buttons; miner polling and port-80 web dashboard remain active while blanked).');
  lines.push('- **v1.2.2**: Hardened `/api/system/info` polling for **Warpaxe 0.1.50** (confirmed zero `/api/system/scoreboard` calls, added automatic HTTP/1.1 retry on `400 Bad Request`, skipped redundant `404` retries, and cached `/api/system/info` preference on devices without `/api/v2/dashboard`).');
  lines.push('- **v1.2.1**: Added **Scan for Wi-Fi Networks** button (`POST /api/scan`) inside the web backend `/setup` page with signal strength, channel, security badges, mesh SSID deduplication, and one-click SSID selection.');
  lines.push('- **v1.2.0**: Added dedicated **Setup** page (`http://<esp32-ip>/setup`) on the ESP32 port-80 web backend with NVS-persisted settings to change the Wi-Fi network, edit any device\'s IP address/name, add additional Bitaxe or NerdOs devices (dynamically displayed on the web dashboard and aggregated in combined fleet stats), and a **Restart All Devices** button (`POST /api/restart?target=all`).');
  lines.push('- **v1.1.9**: Displayed just the IP address for each miner across the ESP32 port-80 web dashboard, 480×480 touchscreen, and Studio Live Stats while still polling `/api/v2/dashboard` under the hood for NerdOs devices.');
  lines.push('- **v1.1.8**: Replaced raw `HTTP -1` connection error labels with clean `OFFLINE` status indicators across the 480×480 touchscreen, ESP32 port-80 web dashboard, and Studio Live Stats when a miner goes offline (full HTTP error codes remain logged over Serial Monitor).');
  lines.push('- **v1.1.7**: Swapped **Freq / Voltage** tiles so ASIC frequency (`MHz`) is displayed as the larger bold primary value and core voltage (`mV`) is shown smaller underneath across the ESP32 web dashboard, Live Stats, and touchscreen.');
  lines.push('- **v1.1.6**: Added live device firmware version (`version` / `firmwareVersion` / `axeOSVersion`) for configured miners on their touchscreen status screens, built-in ESP32 port-80 web dashboard cards, and Studio Live Stats backend.');
  lines.push('- **v1.1.5**: Rotated display 90° anti-clockwise (`270° CW` native hardware rotation with matching GT911 touch transform), removed Scan Local Wi-Fi UI from all touchscreen and web pages, and added rejected share percentage (`0.00%`, 2 decimal places) across combined and per-miner views.');
  lines.push('- **v1.1.4**: Added 45° clockwise PSRAM diamond display rotation (with antialiased 4-tap RGB565 transform & inverse GT911 touch mapping) and added All-Time Best, Session Best, Core Voltage (mV), and ASIC Frequency (MHz) across the display and web dashboard.');
  lines.push('- **v1.1.3**: Fixed missing fan percentage when AxeOS returns float `"fanspeed"` (float-safe parsing + rounding) and added active Stratum URL (`stratumURL:stratumPort` with fallback stratum detection) across the 480×480 touchscreen, built-in ESP32 web dashboard, and Studio backend.');
  lines.push('- **v1.1.2**: Fixed C++ compile errors on ESP32 Core 3.1 (`PsramBufferPrint` now inherits from `Stream` for `HTTPClient::writeToStream(Stream*)`, and explicit `JsonVariant` assignment for ArduinoJson v7 `ElementProxy`).');
  lines.push('- **v1.1.1**: Fixed NerdOs blank stats on `/api/v2/dashboard` by streaming HTTP/1.1 + HTTP/1.0 responses into 8MB PSRAM (`PsramBufferPrint` + `SpiRamAllocator`) and adding recursive case-insensitive JSON extraction.');
  lines.push('- **v1.1.0**: Added multi-miner **Combined Fleet Stats** to the 480×480 touchscreen, built-in ESP32 port-80 Web Dashboard, and cloud telemetry sync.');
  lines.push('- **v1.0.9**: Fixed `/api/stats` JSON truncation at `uptimeSeconds` by expanding `buildStatsJson()` formatting buffer to 384 bytes and guarding float outputs with `isfinite()`.');
  lines.push('- **v1.0.8**: Added built-in ESP32 port-80 Web Stats Dashboard (`http://<esp32-ip>/`, `/api/stats`, `/api/restart`, `/api/scan`) with 48-sample hashrate sparkline, plus optional HTTPS/HTTP cloud telemetry sync to the Studio Express backend.');
  lines.push('- **v1.0.7**: Fixed `ArduinoJson` v7.4.3 `as<String>()` `LoadProhibited` crash in `readJsonText()` when parsing numeric AxeOS `bestDiff` / `bestSessionDiff` fields, adding direct string/numeric formatting (`K`/`M`/`G`/`T`).');
  lines.push('- **v1.0.6**: Fixed Core 1 `LoadProhibited` (`strlen(NULL)`) boot crash by moving `Arduino_GFX` driver allocation into `setup()`, replacing `gfx->printf()` and temporary `String` ternaries with stack-safe `snprintf`, hardening `HTTPClient` with explicit `WiFiClient` + HTTP/1.0, and enabling `esp32_exception_decoder` with boot checkpoints.');
  lines.push('- **v1.0.5**: Fixed ESP32-S3 RGB DMA + Wi-Fi Core 1 cache-disabled panic by setting `WiFi.persistent(false)` and initializing Wi-Fi before starting the ST7701S RGB panel.');
  lines.push('- **v1.0.4**: Pinned `pioarduino` `53.03.12` (Arduino-ESP32 Core 3.1.x) and configured short `PLATFORMIO_CORE_DIR=C:\\pio` to eliminate Windows `MAX_PATH` extraction errors.');
  lines.push('- **v1.0.3**: Auto-install Git via Windows `winget`, initialize local Git repo + version tag, versioned `.zip` filenames.');
  lines.push('- **v1.0.2**: Switched PlatformIO to `pioarduino` Arduino-ESP32 Core 3.x and replaced `TAMC_GT911` with zero-dependency native I2C GT911 driver.');
  lines.push('- **v1.0.1**: Hardened Windows `flash.bat` with automatic Python 3.12 `winget` installation and `python -m platformio` execution.');
  lines.push('- **v1.0.0**: Initial ESP32-4848S040C_I 480×480 touchscreen UI, local Wi-Fi scanner, and miner telemetry & POST restart.');
  lines.push('');

  return lines.join('\n');
}

export function generateReadme(config: FirmwareConfig): string {
  const ver = normalizeVersion(config.firmwareVersion);
  const host = normalizeHost(config.bitaxeHost);
  const nerdHost = config.enableNerdqaxe ? normalizeHost(config.nerdqaxeUrl) : '';
  const minerLines: string[] = [];
  if (host) {
    minerLines.push(
      `- **Miner 1 (${config.deviceLabel || 'Bitaxe'}):** \`GET http://${host}/api/system/info\` · \`POST http://${host}/api/system/restart\``
    );
  }
  if (nerdHost) {
    minerLines.push(
      `- **Miner 2 (${config.nerdqaxeLabel || 'NerdOs'}):** \`GET ${config.nerdqaxeUrl.trim()}\``
    );
  }
  if (minerLines.length === 0) {
    minerLines.push(
      '- **Miners:** Configured dynamically via `http://<esp32-ip>/setup` (supports Bitaxe/AxeOS/Warpaxe and NerdOs)'
    );
  }
  return `# ESP32-4848S040C_I — Miner Dashboard Touchscreen Firmware (v${ver})

Ready-to-flash, Git-versioned firmware for the **Guition / Sunton ESP32-4848S040C_I** (4.0" 480x480 IPS ST7701S + GT911 Capacitive Touch, ESP32-S3-WROOM-1-N16R8).

## Release & Version Control
- **Firmware Version:** \`v${ver}\` (tracked in \`VERSION\`, \`CHANGELOG.md\`, and \`src/config.h\`)
- **Git Ready:** Running \`flash.bat\` or \`flash.sh\` automatically initializes a local Git repository, commits all files, and creates the \`v${ver}\` Git tag if \`.git\` is not present.
- **Secrets Safety:** A redacted \`src/config.example.h\` template is included. Uncomment \`src/config.h\` in \`.gitignore\` before pushing to a public GitHub repository.

## Configured Endpoints & Network
- **Wi-Fi SSID:** \`${config.wifiSsid || 'First-Time Setup Hotspot (MinerDash-Setup @ http://192.168.4.1/setup)'}\`
${minerLines.join('\n')}
- **Built-In ESP32 Web Dashboard:** \`http://<esp32-ip>/\`, \`http://<esp32-ip>/setup\`, & \`GET http://<esp32-ip>/api/stats\` (port 80 on your local Wi-Fi)
- **Cloud Telemetry Sync:** \`${config.telemetryBackendUrl.trim() || 'Disabled (LAN-only mode)'}\`
- **Poll Interval:** \`${config.pollIntervalSec}s\`

## Option 1: Fastest USB Flash (PlatformIO CLI)
With your ESP32-4848S040C_I already plugged into USB:
- **Windows:** Double-click \`flash.bat\` (auto-detects/installs Python 3.12 & Git via \`winget\`, initializes Git tag \`v${ver}\`, compiles, and uploads).
- **macOS / Linux:** \`chmod +x flash.sh && ./flash.sh\`

## Option 2: Arduino IDE (Zero Python Required)
1. Download Arduino IDE 2.x from https://www.arduino.cc/en/software and install the **esp32** board package v3.x (by Espressif Systems) in Boards Manager.
2. Open \`arduino/bitaxe_4848s040c/bitaxe_4848s040c.ino\`.
3. Install only 2 libraries from Library Manager (GT911 touch is built-in natively over Wire.h):
   - **GFX Library for Arduino** (by Moon On Our Nation, v1.5.5+)
   - **ArduinoJson** (by Benoit Blanchon, v7.x)
4. Configure **Tools** menu for ESP32-4848S040C_I:
   - **Board:** \`ESP32S3 Dev Module\`
   - **Flash Size:** \`16MB (128Mb)\`
   - **Flash Mode:** \`QIO 80MHz\`
   - **PSRAM:** \`OPI PSRAM\`
   - **Partition Scheme:** \`16M Flash (3MB APP/9.9MB FATFS)\`
   - **USB CDC On Boot:** \`Disabled\` (Board uses onboard CH340 USB-UART)
5. Select your USB COM/tty port and click **Upload** (or export compiled binary and flash directly in the Web Serial USB Flasher tab).
`;
}

export function generateFirmwareFiles(
  config: FirmwareConfig,
  history: ReleaseRecord[] = []
): FirmwareFile[] {
  const ver = normalizeVersion(config.firmwareVersion);
  return [
    {
      path: 'src/main.cpp',
      name: 'main.cpp',
      language: 'cpp',
      description: `ST7701S 480x480 UI, native GT911 touch, Wi-Fi scanner & Bitaxe REST client (v${ver})`,
      content: generateMainCpp(config, false),
    },
    {
      path: 'src/config.h',
      name: 'config.h',
      language: 'cpp',
      description: 'Active Wi-Fi credentials, Bitaxe IP, firmware version & verified GPIO pinout',
      content: generateConfigHeader(config, false),
    },
    {
      path: 'src/config.example.h',
      name: 'config.example.h',
      language: 'cpp',
      description: 'Redacted config template safe for public Git repositories',
      content: generateConfigHeader(config, true),
    },
    {
      path: 'platformio.ini',
      name: 'platformio.ini',
      language: 'ini',
      description: 'PlatformIO pioarduino Core 3.x profile for ESP32-S3 16MB Flash + 8MB OPI PSRAM',
      content: generatePlatformioIni(),
    },
    {
      path: 'arduino/bitaxe_4848s040c/bitaxe_4848s040c.ino',
      name: 'bitaxe_4848s040c.ino',
      language: 'cpp',
      description: 'Self-contained single-file sketch for Arduino IDE 2.x',
      content: generateMainCpp(config, true),
    },
    {
      path: 'flash.bat',
      name: 'flash.bat',
      language: 'batch',
      description: `Windows one-click Git init (v${ver}), winget setup, compile & USB upload`,
      content: generateFlashBat(config),
    },
    {
      path: 'flash.sh',
      name: 'flash.sh',
      language: 'bash',
      description: `macOS/Linux Git init (v${ver}), compile & USB upload script`,
      content: generateFlashSh(config),
    },
    {
      path: '.gitignore',
      name: '.gitignore',
      language: 'text',
      description: 'Git ignore rules for PlatformIO build artifacts and binaries',
      content: generateGitignore(),
    },
    {
      path: 'VERSION',
      name: 'VERSION',
      language: 'text',
      description: `Semantic release version marker (v${ver})`,
      content: `${ver}\n`,
    },
    {
      path: 'CHANGELOG.md',
      name: 'CHANGELOG.md',
      language: 'markdown',
      description: 'Versioned release log and configuration snapshot history',
      content: generateChangelog(config, history),
    },
    {
      path: 'README.md',
      name: 'README.md',
      language: 'markdown',
      description: 'Hardware profile, Git workflow, and flashing guide',
      content: generateReadme(config),
    },
  ];
}

export async function downloadFirmwareZip(
  config: FirmwareConfig,
  history: ReleaseRecord[] = []
): Promise<string> {
  const zip = new JSZip();
  const slug = getBundleSlug(config);
  const filename = getZipFilename(config);
  const root = zip.folder(slug);
  if (!root) return filename;

  const files = generateFirmwareFiles(config, history);
  for (const file of files) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}
