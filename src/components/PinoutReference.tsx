import React, { useState } from 'react';

interface PinEntry {
  gpio: string;
  signal: string;
  subsystem: 'ST7701S SPI' | 'RGB565 Data' | 'RGB Control' | 'GT911 Touch' | 'Power & USB';
  direction: string;
  notes: string;
}

const PINOUT_DATA: PinEntry[] = [
  { gpio: 'GPIO 39', signal: 'LCD_SPI_CS', subsystem: 'ST7701S SPI', direction: 'Output', notes: '3-wire software SPI chip select for panel init' },
  { gpio: 'GPIO 48', signal: 'LCD_SPI_SCK', subsystem: 'ST7701S SPI', direction: 'Output', notes: 'ST7701S SPI clock line' },
  { gpio: 'GPIO 47', signal: 'LCD_SPI_MOSI', subsystem: 'ST7701S SPI', direction: 'Output', notes: 'ST7701S SPI command/parameter SDA line' },
  { gpio: 'GPIO 18', signal: 'LCD_DE', subsystem: 'RGB Control', direction: 'Output', notes: 'Data Enable timing signal' },
  { gpio: 'GPIO 17', signal: 'LCD_VSYNC', subsystem: 'RGB Control', direction: 'Output', notes: 'Vertical sync (front 10 / pulse 8 / back 20)' },
  { gpio: 'GPIO 16', signal: 'LCD_HSYNC', subsystem: 'RGB Control', direction: 'Output', notes: 'Horizontal sync (front 10 / pulse 8 / back 50)' },
  { gpio: 'GPIO 21', signal: 'LCD_PCLK', subsystem: 'RGB Control', direction: 'Output', notes: 'RGB pixel clock signal' },
  { gpio: 'GPIO 11', signal: 'LCD_R0 (DB13)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Red channel bit 0' },
  { gpio: 'GPIO 12', signal: 'LCD_R1 (DB14)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Red channel bit 1' },
  { gpio: 'GPIO 13', signal: 'LCD_R2 (DB15)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Red channel bit 2' },
  { gpio: 'GPIO 14', signal: 'LCD_R3 (DB16)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Red channel bit 3' },
  { gpio: 'GPIO 0', signal: 'LCD_R4 (DB17)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Red bit 4 (shared with BOOT strapping pin)' },
  { gpio: 'GPIO 8', signal: 'LCD_G0 (DB6)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green channel bit 0' },
  { gpio: 'GPIO 20', signal: 'LCD_G1 (DB7)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green channel bit 1' },
  { gpio: 'GPIO 3', signal: 'LCD_G2 (DB8)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green channel bit 2' },
  { gpio: 'GPIO 46', signal: 'LCD_G3 (DB9)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green bit 3 (ESP32-S3 strapping pin)' },
  { gpio: 'GPIO 9', signal: 'LCD_G4 (DB10)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green channel bit 4' },
  { gpio: 'GPIO 10', signal: 'LCD_G5 (DB11)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Green channel bit 5' },
  { gpio: 'GPIO 4', signal: 'LCD_B0 (DB1)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Blue channel bit 0' },
  { gpio: 'GPIO 5', signal: 'LCD_B1 (DB2)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Blue channel bit 1' },
  { gpio: 'GPIO 6', signal: 'LCD_B2 (DB3)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Blue channel bit 2' },
  { gpio: 'GPIO 7', signal: 'LCD_B3 (DB4)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Blue channel bit 3' },
  { gpio: 'GPIO 15', signal: 'LCD_B4 (DB5)', subsystem: 'RGB565 Data', direction: 'Output', notes: 'Blue channel bit 4' },
  { gpio: 'GPIO 19', signal: 'TOUCH_I2C_SDA', subsystem: 'GT911 Touch', direction: 'Bidirectional', notes: 'GT911 capacitive touch I2C data (0x5D / 0x14)' },
  { gpio: 'GPIO 45', signal: 'TOUCH_I2C_SCL', subsystem: 'GT911 Touch', direction: 'Output', notes: 'GT911 capacitive touch I2C clock' },
  { gpio: 'GPIO 38', signal: 'LCD_BL_PWM', subsystem: 'Power & USB', direction: 'Output (PWM)', notes: 'Active-HIGH LED backlight dimming control' },
  { gpio: 'GPIO 43 / 44', signal: 'UART0 TX / RX', subsystem: 'Power & USB', direction: 'Bidirectional', notes: 'Connected to onboard CH340 USB-UART bridge (115200 baud)' },
];

const FILTERS: Array<'All' | PinEntry['subsystem']> = [
  'All',
  'ST7701S SPI',
  'RGB Control',
  'RGB565 Data',
  'GT911 Touch',
  'Power & USB',
];

const BOARD_SETTINGS = [
  { key: 'Module Variant', value: 'ESP32-S3-WROOM-1-N16R8 (Guition / Sunton ESP32-4848S040C_I)' },
  { key: 'Arduino Board Profile', value: 'ESP32S3 Dev Module' },
  { key: 'Flash Size & Mode', value: '16MB (128Mb) · QIO 80MHz' },
  { key: 'PSRAM Configuration', value: 'OPI PSRAM (8MB — mandatory for 480×480 RGB framebuffer)' },
  { key: 'USB CDC On Boot', value: 'Disabled (Serial uses onboard CH340 USB-UART chip)' },
  { key: 'ST7701S Init Sequence', value: 'st7701_type9_init_operations (Arduino_GFX v1.5.5+)' },
];

export const PinoutReference: React.FC = () => {
  const [filter, setFilter] = useState<'All' | PinEntry['subsystem']>('All');

  const visiblePins =
    filter === 'All' ? PINOUT_DATA : PINOUT_DATA.filter((p) => p.subsystem === filter);

  return (
    <div className="space-y-6">
      {/* Board Build Settings Grid */}
      <section className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E2636]">
          <h2 className="text-base font-semibold text-slate-100">
            ESP32-4848S040C_I Required Build Profile
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Pre-configured in <code className="text-slate-300">platformio.ini</code> and required when compiling in Arduino IDE 2.x.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[#1E2636]">
          {BOARD_SETTINGS.map((item) => (
            <div key={item.key} className="bg-[#12161F] px-6 py-4">
              <div className="text-xs text-slate-400">{item.key}</div>
              <div className="text-sm font-mono text-slate-100 mt-1">{item.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Complete Verified GPIO Pinout Table */}
      <section className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E2636] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Verified GPIO Pin Mapping
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Zero pin conflicts across ST7701S RGB bus, 3-wire SPI init, GT911 touch I2C, and backlight PWM.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#232B3A]">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  filter === f
                    ? 'bg-[#1E2534] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2636] text-xs font-medium text-slate-400 bg-[#0F131B]">
                <th className="py-3 px-6">GPIO</th>
                <th className="py-3 px-4">Signal Name</th>
                <th className="py-3 px-4">Subsystem</th>
                <th className="py-3 px-4">Direction</th>
                <th className="py-3 px-6">Hardware Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2230] text-sm">
              {visiblePins.map((pin) => (
                <tr key={pin.gpio + pin.signal} className="hover:bg-[#171C28] transition-colors">
                  <td className="py-2.5 px-6 font-mono text-amber-400 font-medium whitespace-nowrap tabular-nums">
                    {pin.gpio}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-100 whitespace-nowrap">
                    {pin.signal}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                    {pin.subsystem}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-mono text-slate-400 whitespace-nowrap">
                    {pin.direction}
                  </td>
                  <td className="py-2.5 px-6 text-xs text-slate-400">{pin.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
